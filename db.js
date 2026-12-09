const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'zuno-store-data')
  : path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'zuno_store.db'));
try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  // Ignore WAL pragma error on ephemeral filesystems
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    discord_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    avatar TEXT,
    role TEXT NOT NULL DEFAULT 'customer',
    created_at INTEGER NOT NULL,
    last_login INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price_month TEXT NOT NULL,
    price_year TEXT NOT NULL,
    price_lifetime TEXT NOT NULL,
    features TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS license_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_code TEXT UNIQUE NOT NULL,
    product_slug TEXT NOT NULL,
    plan TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    owner_discord_id TEXT,
    owner_name TEXT,
    bound_ip TEXT,
    server_name TEXT,
    max_ip_resets INTEGER NOT NULL DEFAULT 3,
    ip_resets_used INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    created_by TEXT,
    created_at INTEGER NOT NULL,
    activated_at INTEGER,
    expires_at INTEGER NOT NULL DEFAULT 0,
    last_check_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS global_bans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ban_code TEXT UNIQUE NOT NULL,
    player_name TEXT NOT NULL,
    license_id TEXT,
    discord_id TEXT,
    steam_id TEXT,
    reason TEXT NOT NULL,
    expires_at INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    banned_by TEXT NOT NULL,
    source_server TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT,
    created_at INTEGER NOT NULL
  );
`);

// Seed default ZUNO STORE products if empty
const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
if (productCount === 0) {
  const ins = db.prepare(`
    INSERT INTO products (slug, name, description, price_month, price_year, price_lifetime, features, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  ins.run(
    'zn-playpass',
    'ZN PlayPass & Global Ban',
    'Hệ thống Allowlist, xác minh Avatar Steam/Discord, đồng bộ Discord Role, hàng chờ Queue và đồng bộ Ban tổng toàn hệ thống.',
    '199.000đ',
    '1.890.000đ',
    '3.500.000đ',
    JSON.stringify(['Xác minh Avatar Steam & Discord', 'Đồng bộ Role Discord tự động', 'Đồng bộ Global Ban Website', 'Hàng chờ ưu tiên & Grace Slot'])
  );
  ins.run(
    'zn-anticheat',
    'ZN Anticheat V4 + Web Console',
    'Hệ thống Anticheat đa lớp (Event, Entity, Weapon, Movement, Client Guard) kèm Web Console quản trị không cần vào game.',
    '299.000đ',
    '2.890.000đ',
    '5.500.000đ',
    JSON.stringify(['Web Console đăng nhập Discord', 'Đồng bộ Ban 2 chiều PlayPass', 'Chặn Exploit & Entity Spam', 'Cập nhật chữ ký liên tục'])
  );
  ins.run(
    'zn-fullpack',
    'ZUNO Full Security Suite',
    'Trọn bộ ZN PlayPass + ZN Anticheat V4 + ZN Protect + ZN AntiDump mở khóa toàn bộ API bảo mật ZUNO STUDIO.',
    '399.000đ',
    '3.990.000đ',
    '7.900.000đ',
    JSON.stringify(['Mở khóa toàn bộ sản phẩm ZUNO', 'Hỗ trợ kỹ thuật ưu tiên 1-1', 'Global Ban Network dùng chung', 'Miễn phí mọi bản cập nhật'])
  );
}

const PLAN_DAYS = {
  monthly: 30,
  yearly: 365,
  lifetime: 0,
};

function nowUnix() {
  return Math.floor(Date.now() / 1000);
}

function generateKeyCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  const parts = [];
  for (let g = 0; g < 4; g++) {
    let seg = '';
    for (let i = 0; i < 4; i++) {
      seg += alphabet[bytes[g * 4 + i] % alphabet.length];
    }
    parts.push(seg);
  }
  return `ZN-${parts.join('-')}`;
}

function computeExpiresAt(plan, fromTs = nowUnix()) {
  if (plan === 'lifetime') return 0;
  const days = PLAN_DAYS[plan] || 30;
  return fromTs + days * 86400;
}

function addAudit(actor, action, details = {}) {
  db.prepare('INSERT INTO audit_logs (actor, action, details, created_at) VALUES (?, ?, ?, ?)')
    .run(String(actor || 'system'), String(action), JSON.stringify(details), nowUnix());
}

function upsertUser(user) {
  const ts = nowUnix();
  const existing = db.prepare('SELECT discord_id FROM users WHERE discord_id = ?').get(user.id);
  if (existing) {
    db.prepare('UPDATE users SET username = ?, avatar = ?, role = ?, last_login = ? WHERE discord_id = ?')
      .run(user.username, user.avatar, user.role, ts, user.id);
  } else {
    db.prepare('INSERT INTO users (discord_id, username, avatar, role, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)')
      .run(user.id, user.username, user.avatar, user.role, ts, ts);
  }
}

function listProducts() {
  return db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY id ASC').all().map((p) => ({
    ...p,
    features: (() => { try { return JSON.parse(p.features); } catch { return []; } })(),
  }));
}

function createLicenseKeys({ productSlug, plan, count = 1, ownerDiscordId = null, ownerName = null, note = '', createdBy = 'admin' }) {
  if (!['monthly', 'yearly', 'lifetime'].includes(plan)) {
    throw new Error('Gói không hợp lệ (chọn monthly, yearly hoặc lifetime).');
  }
  const qty = Math.max(1, Math.min(50, Number(count) || 1));
  const ts = nowUnix();
  const expiresAt = computeExpiresAt(plan, ts);
  const ins = db.prepare(`
    INSERT INTO license_keys (key_code, product_slug, plan, status, owner_discord_id, owner_name, note, created_by, created_at, activated_at, expires_at)
    VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `);
  const created = [];
  for (let i = 0; i < qty; i++) {
    const code = generateKeyCode();
    const actAt = ownerDiscordId ? ts : null;
    ins.run(code, productSlug || 'zn-playpass', plan, ownerDiscordId || null, ownerName || null, note || '', createdBy, ts, actAt, expiresAt);
    created.push({ key_code: code, product_slug: productSlug || 'zn-playpass', plan, expires_at: expiresAt });
  }
  addAudit(createdBy, 'keys.create', { productSlug, plan, count: qty, ownerDiscordId });
  return created;
}

function refreshExpiredKeys() {
  const ts = nowUnix();
  db.prepare("UPDATE license_keys SET status = 'expired' WHERE status = 'active' AND expires_at > 0 AND expires_at <= ?").run(ts);
}

function listKeys({ search = '', plan = '', status = '' } = {}) {
  refreshExpiredKeys();
  const conds = [];
  const params = [];
  if (search) {
    conds.push('(key_code LIKE ? OR owner_discord_id LIKE ? OR owner_name LIKE ? OR bound_ip LIKE ? OR note LIKE ?)');
    const q = `%${search}%`;
    params.push(q, q, q, q, q);
  }
  if (plan) { conds.push('plan = ?'); params.push(plan); }
  if (status) { conds.push('status = ?'); params.push(status); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM license_keys ${where} ORDER BY id DESC LIMIT 200`).all(...params);
}

function listUserKeys(discordId) {
  refreshExpiredKeys();
  return db.prepare('SELECT * FROM license_keys WHERE owner_discord_id = ? ORDER BY id DESC').all(String(discordId));
}

function redeemKeyForUser(keyCode, user) {
  refreshExpiredKeys();
  const code = String(keyCode || '').trim().toUpperCase();
  const row = db.prepare('SELECT * FROM license_keys WHERE key_code = ?').get(code);
  if (!row) return { ok: false, error: 'Key không tồn tại trong hệ thống.' };
  if (row.status === 'revoked') return { ok: false, error: 'Key này đã bị thu hồi.' };
  if (row.status === 'expired') return { ok: false, error: 'Key này đã hết hạn.' };
  if (row.owner_discord_id && row.owner_discord_id !== user.id) {
    return { ok: false, error: 'Key này đã thuộc về tài khoản Discord khác.' };
  }
  const ts = nowUnix();
  const newExp = row.activated_at ? row.expires_at : computeExpiresAt(row.plan, ts);
  db.prepare('UPDATE license_keys SET owner_discord_id = ?, owner_name = ?, activated_at = COALESCE(activated_at, ?), expires_at = ? WHERE id = ?')
    .run(user.id, user.username, ts, newExp, row.id);
  addAudit(`${user.username} (${user.id})`, 'keys.redeem', { key_code: code });
  return { ok: true, key: db.prepare('SELECT * FROM license_keys WHERE id = ?').get(row.id) };
}

function resetKeyIpByCustomer(keyId, user) {
  const row = db.prepare('SELECT * FROM license_keys WHERE id = ? AND owner_discord_id = ?').get(Number(keyId), user.id);
  if (!row) return { ok: false, error: 'Không tìm thấy key thuộc tài khoản của bạn.' };
  if ((row.ip_resets_used || 0) >= (row.max_ip_resets || 3)) {
    return { ok: false, error: 'Bạn đã hết lượt tự Reset IP. Liên hệ Admin ZUNO STORE.' };
  }
  db.prepare('UPDATE license_keys SET bound_ip = NULL, ip_resets_used = ip_resets_used + 1 WHERE id = ?').run(row.id);
  addAudit(`${user.username} (${user.id})`, 'keys.customer_reset_ip', { key_code: row.key_code });
  return { ok: true };
}

function adminKeyAction(action, payload, actor) {
  const id = Number(payload.id);
  const row = db.prepare('SELECT * FROM license_keys WHERE id = ?').get(id);
  if (!row) return { ok: false, error: 'Không tìm thấy key.' };

  if (action === 'revoke') {
    db.prepare("UPDATE license_keys SET status = 'revoked' WHERE id = ?").run(id);
    addAudit(actor, 'keys.revoke', { key_code: row.key_code });
    return { ok: true, message: `Đã thu hồi key ${row.key_code}` };
  }
  if (action === 'activate') {
    const exp = (row.plan === 'lifetime') ? 0 : Math.max(row.expires_at || 0, computeExpiresAt(row.plan, nowUnix()));
    db.prepare("UPDATE license_keys SET status = 'active', expires_at = ? WHERE id = ?").run(exp, id);
    addAudit(actor, 'keys.activate', { key_code: row.key_code });
    return { ok: true, message: `Đã kích hoạt lại key ${row.key_code}` };
  }
  if (action === 'reset_ip') {
    db.prepare('UPDATE license_keys SET bound_ip = NULL, ip_resets_used = 0 WHERE id = ?').run(id);
    addAudit(actor, 'keys.reset_ip', { key_code: row.key_code });
    return { ok: true, message: `Đã reset IP cho key ${row.key_code}` };
  }
  if (action === 'extend') {
    const mode = String(payload.mode || 'monthly');
    if (mode === 'lifetime') {
      db.prepare("UPDATE license_keys SET plan = 'lifetime', status = 'active', expires_at = 0 WHERE id = ?").run(id);
      addAudit(actor, 'keys.upgrade_lifetime', { key_code: row.key_code });
      return { ok: true, message: `Đã nâng cấp ${row.key_code} lên LIFETIME!` };
    }
    const addDays = mode === 'yearly' ? 365 : 30;
    const base = Math.max(nowUnix(), row.expires_at || 0);
    const nextExp = base + addDays * 86400;
    db.prepare("UPDATE license_keys SET status = 'active', expires_at = ? WHERE id = ?").run(nextExp, id);
    addAudit(actor, 'keys.extend', { key_code: row.key_code, addDays });
    return { ok: true, message: `Đã gia hạn +${addDays} ngày cho ${row.key_code}` };
  }
  if (action === 'delete') {
    db.prepare('DELETE FROM license_keys WHERE id = ?').run(id);
    addAudit(actor, 'keys.delete', { key_code: row.key_code });
    return { ok: true, message: `Đã xóa key ${row.key_code}` };
  }
  return { ok: false, error: 'Hành động không hợp lệ.' };
}

function verifyLicenseKey({ keyCode, productSlug, serverIp, serverName }) {
  refreshExpiredKeys();
  const code = String(keyCode || '').trim().toUpperCase();
  if (!code) return { valid: false, reason: 'Thiếu License Key.' };

  const row = db.prepare('SELECT * FROM license_keys WHERE key_code = ?').get(code);
  if (!row) return { valid: false, reason: 'License Key không tồn tại.' };
  if (row.status === 'revoked') return { valid: false, reason: 'License Key đã bị thu hồi.' };
  if (row.status === 'expired' || (row.expires_at > 0 && row.expires_at <= nowUnix())) {
    db.prepare("UPDATE license_keys SET status = 'expired' WHERE id = ?").run(row.id);
    return { valid: false, reason: 'License Key đã hết hạn.' };
  }
  if (productSlug && row.product_slug !== 'zn-fullpack' && row.product_slug !== productSlug) {
    return { valid: false, reason: `Key này chỉ dành cho sản phẩm ${row.product_slug}.` };
  }

  const cleanIp = String(serverIp || '').replace(/^::ffff:/, '').trim();
  if (row.bound_ip && cleanIp && row.bound_ip !== cleanIp) {
    return { valid: false, reason: `IP máy chủ (${cleanIp}) không khớp IP đã kích hoạt (${row.bound_ip}).` };
  }

  const ts = nowUnix();
  db.prepare('UPDATE license_keys SET bound_ip = COALESCE(bound_ip, ?), server_name = ?, activated_at = COALESCE(activated_at, ?), last_check_at = ? WHERE id = ?')
    .run(cleanIp || null, serverName || row.server_name || null, ts, ts, row.id);

  return {
    valid: true,
    plan: row.plan,
    product: row.product_slug,
    expiresAt: row.expires_at,
    ownerDiscordId: row.owner_discord_id,
    boundIp: row.bound_ip || cleanIp,
  };
}

function listGlobalBans(search = '') {
  const ts = nowUnix();
  db.prepare('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?').run(ts);
  if (search) {
    const q = `%${search}%`;
    return db.prepare(`
      SELECT * FROM global_bans
      WHERE player_name LIKE ? OR ban_code LIKE ? OR license_id LIKE ? OR discord_id LIKE ? OR steam_id LIKE ? OR reason LIKE ?
      ORDER BY active DESC, id DESC LIMIT 200
    `).all(q, q, q, q, q, q);
  }
  return db.prepare('SELECT * FROM global_bans ORDER BY active DESC, id DESC LIMIT 200').all();
}

function createGlobalBan({ playerName, licenseId, discordId, steamId, reason, durationMinutes = 0, bannedBy = 'Admin', sourceServer = 'ZUNO STORE' }) {
  const lic = String(licenseId || '').trim() || null;
  const dis = String(discordId || '').trim() || null;
  const stm = String(steamId || '').trim() || null;
  if (!lic && !dis && !stm) {
    throw new Error('Cần nhập ít nhất 1 định danh (License, Discord ID hoặc Steam).');
  }
  const ts = nowUnix();
  const mins = Number(durationMinutes) || 0;
  const expiresAt = mins > 0 ? ts + Math.floor(mins * 60) : 0;
  const banCode = `ZNBAN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  db.prepare(`
    INSERT INTO global_bans (ban_code, player_name, license_id, discord_id, steam_id, reason, expires_at, active, banned_by, source_server, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(banCode, String(playerName || 'Unknown'), lic, dis, stm, String(reason || 'Global Ban ZUNO STUDIO'), expiresAt, String(bannedBy), String(sourceServer), ts);

  addAudit(bannedBy, 'global_ban.create', { banCode, playerName, licenseId: lic, discordId: dis, reason });
  return db.prepare('SELECT * FROM global_bans WHERE ban_code = ?').get(banCode);
}

function unbanGlobal(id, actor) {
  const row = db.prepare('SELECT * FROM global_bans WHERE id = ?').get(Number(id));
  if (!row) return { ok: false, error: 'Không tìm thấy bản ghi ban.' };
  db.prepare('UPDATE global_bans SET active = 0 WHERE id = ?').run(row.id);
  addAudit(actor, 'global_ban.remove', { ban_code: row.ban_code, player_name: row.player_name });
  return { ok: true, message: `Đã gỡ Global Ban ${row.ban_code}` };
}

function checkGlobalBan({ license, discord, steam }) {
  const ts = nowUnix();
  db.prepare('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?').run(ts);
  const conds = [];
  const params = [];
  if (license) { conds.push('license_id = ?'); params.push(String(license).trim()); }
  if (discord) {
    const cleanDis = String(discord).replace(/^discord:/, '').trim();
    conds.push('(discord_id = ? OR discord_id = ?)');
    params.push(cleanDis, `discord:${cleanDis}`);
  }
  if (steam) { conds.push('steam_id = ?'); params.push(String(steam).trim()); }
  if (conds.length === 0) return { banned: false };

  const row = db.prepare(`SELECT * FROM global_bans WHERE active = 1 AND (${conds.join(' OR ')}) ORDER BY id DESC LIMIT 1`).get(...params);
  if (!row) return { banned: false };
  return {
    banned: true,
    banCode: row.ban_code,
    reason: row.reason,
    expiresAt: row.expires_at,
    bannedBy: row.banned_by,
  };
}

function getOverview() {
  refreshExpiredKeys();
  const totalKeys = db.prepare('SELECT COUNT(*) AS c FROM license_keys').get().c;
  const activeKeys = db.prepare("SELECT COUNT(*) AS c FROM license_keys WHERE status = 'active'").get().c;
  const monthlyKeys = db.prepare("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'monthly'").get().c;
  const yearlyKeys = db.prepare("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'yearly'").get().c;
  const lifetimeKeys = db.prepare("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'lifetime'").get().c;
  const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const activeBans = db.prepare('SELECT COUNT(*) AS c FROM global_bans WHERE active = 1').get().c;
  const audits = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 40').all();
  return {
    stats: { totalKeys, activeKeys, monthlyKeys, yearlyKeys, lifetimeKeys, totalUsers, activeBans },
    audits,
  };
}

module.exports = {
  db,
  upsertUser,
  listProducts,
  createLicenseKeys,
  listKeys,
  listUserKeys,
  redeemKeyForUser,
  resetKeyIpByCustomer,
  adminKeyAction,
  verifyLicenseKey,
  listGlobalBans,
  createGlobalBan,
  unbanGlobal,
  checkGlobalBan,
  getOverview,
  addAudit,
};
