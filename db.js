const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function resolvePgUrl() {
  const direct = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.NEON_DATABASE_URL,
  ];
  for (const v of direct) {
    const s = String(v || '').trim();
    if (/^postgres(ql)?:\/\//i.test(s)) return s;
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (/(DATABASE_URL|POSTGRES_URL|NEON.*URL)/i.test(k)) {
      const s = String(v || '').trim();
      if (/^postgres(ql)?:\/\//i.test(s)) return s;
    }
  }
  return '';
}

const PG_URL = resolvePgUrl();
const USE_PG = Boolean(PG_URL);

let pool = null;
let sqliteDb = null;

if (USE_PG) {
  const { Pool, types } = require('pg');
  // Parse PostgreSQL BIGINT / COUNT(*) (OID 20) as JS integers
  types.setTypeParser(20, (val) => parseInt(val, 10));
  pool = new Pool({
    connectionString: PG_URL,
    ssl: PG_URL.includes('localhost') || PG_URL.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 10000,
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dataDir = process.env.VERCEL
    ? path.join('/tmp', 'zuno-store-data')
    : path.join(__dirname, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  sqliteDb = new DatabaseSync(path.join(dataDir, 'zuno_store.db'));
  try {
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
  } catch {
    // Ignore WAL pragma error on ephemeral filesystems
  }
}

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

const DEFAULT_PRODUCTS = [
  {
    slug: 'zn-playpass',
    name: 'ZN PlayPass & Global Ban',
    category: 'security',
    pricing_type: 'subscription',
    description: 'Hệ thống Allowlist, xác minh Avatar Steam/Discord, đồng bộ Discord Role, hàng chờ Queue và đồng bộ Ban tổng toàn hệ thống.',
    price_month: '49.000đ',
    price_year: '450.000đ',
    price_lifetime: '790.000đ',
    features: ['Xác minh Avatar Steam & Discord', 'Đồng bộ Role Discord tự động', 'Đồng bộ Global Ban Website', 'Hàng chờ ưu tiên & Grace Slot'],
    frameworks: ['QBCore', 'QBox', 'ESX', 'Standalone'],
  },
  {
    slug: 'zn-anticheat',
    name: 'ZN Anticheat V4 + Web Console',
    category: 'security',
    pricing_type: 'subscription',
    description: 'Hệ thống Anticheat đa lớp (Event, Entity, Weapon, Movement, Client Guard) kèm Web Console quản trị không cần vào game.',
    price_month: '79.000đ',
    price_year: '750.000đ',
    price_lifetime: '1.290.000đ',
    features: ['Web Console đăng nhập Discord', 'Đồng bộ Ban 2 chiều PlayPass', 'Chặn Exploit & Entity Spam', 'Cập nhật chữ ký liên tục'],
    frameworks: ['QBCore', 'ESX', 'Web Console'],
  },
  {
    slug: 'zn-fullpack',
    name: 'ZUNO Full Security Suite',
    category: 'security',
    pricing_type: 'subscription',
    description: 'Trọn bộ ZN PlayPass + ZN Anticheat V4 + ZN Protect + ZN AntiDump mở khóa toàn bộ API bảo mật ZUNO STUDIO.',
    price_month: '99.000đ',
    price_year: '990.000đ',
    price_lifetime: '1.690.000đ',
    features: ['Mở khóa toàn bộ sản phẩm ZUNO', 'Hỗ trợ kỹ thuật ưu tiên 1-1', 'Global Ban Network dùng chung', 'Miễn phí mọi bản cập nhật'],
    frameworks: ['All Frameworks', 'Full API', 'Priority 1-1'],
  },
];

let initPromise = null;

async function ensureInit() {
  if (!initPromise) {
    initPromise = (async () => {
      if (USE_PG) {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS users (
            discord_id TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            avatar TEXT,
            role TEXT NOT NULL DEFAULT 'customer',
            created_at BIGINT NOT NULL,
            last_login BIGINT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS products (
            id SERIAL PRIMARY KEY,
            slug TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            description TEXT NOT NULL,
            price_month TEXT NOT NULL DEFAULT '',
            price_year TEXT NOT NULL DEFAULT '',
            price_lifetime TEXT NOT NULL DEFAULT '',
            features TEXT NOT NULL DEFAULT '[]',
            frameworks TEXT NOT NULL DEFAULT '[]',
            image_url TEXT NOT NULL DEFAULT '',
            video_url TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'dev-script',
            badge_label TEXT NOT NULL DEFAULT '',
            pricing_type TEXT NOT NULL DEFAULT 'resource',
            active INTEGER NOT NULL DEFAULT 1,
            created_at BIGINT NOT NULL DEFAULT 0
          );

          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT ''
          );

          CREATE TABLE IF NOT EXISTS team_members (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            role_color TEXT NOT NULL DEFAULT 'sky',
            specialty TEXT NOT NULL DEFAULT '',
            avatar_url TEXT NOT NULL DEFAULT '',
            discord_tag TEXT NOT NULL DEFAULT '',
            discord_id TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1
          );

          CREATE TABLE IF NOT EXISTS license_keys (
            id SERIAL PRIMARY KEY,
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
            created_at BIGINT NOT NULL,
            activated_at BIGINT,
            expires_at BIGINT NOT NULL DEFAULT 0,
            last_check_at BIGINT
          );

          CREATE TABLE IF NOT EXISTS global_bans (
            id SERIAL PRIMARY KEY,
            ban_code TEXT UNIQUE NOT NULL,
            player_name TEXT NOT NULL,
            license_id TEXT,
            discord_id TEXT,
            steam_id TEXT,
            ip_address TEXT,
            reason TEXT NOT NULL,
            expires_at BIGINT NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            banned_by TEXT NOT NULL,
            source_server TEXT,
            license_key TEXT,
            created_at BIGINT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS audit_logs (
            id SERIAL PRIMARY KEY,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            details TEXT,
            created_at BIGINT NOT NULL
          );
        `);

        // Safe column additions for existing Postgres databases
        await pool.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS badge_label TEXT NOT NULL DEFAULT ''");
        await pool.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS pricing_type TEXT NOT NULL DEFAULT 'resource'");
        await pool.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'dev-script'");
        await pool.query("ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS license_key TEXT");
        await pool.query("ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS ip_address TEXT");
        await pool.query("ALTER TABLE team_members ADD COLUMN IF NOT EXISTS discord_id TEXT NOT NULL DEFAULT ''");

        // Seed 3 default Security Key products ONCE if products table is completely empty
        const cntRes = await pool.query('SELECT COUNT(*) AS c FROM products');
        if (Number(cntRes.rows[0].c) === 0) {
          const ts = Math.floor(Date.now() / 1000);
          for (const item of DEFAULT_PRODUCTS) {
            await pool.query(
              `INSERT INTO products (slug, name, description, price_month, price_year, price_lifetime, features, frameworks, category, pricing_type, active, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11)
               ON CONFLICT (slug) DO NOTHING`,
              [
                item.slug,
                item.name,
                item.description,
                item.price_month,
                item.price_year,
                item.price_lifetime,
                JSON.stringify(item.features),
                JSON.stringify(item.frameworks),
                item.category,
                item.pricing_type,
                ts,
              ]
            );
          }
        }
      } else {
        sqliteDb.exec(`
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
            price_month TEXT NOT NULL DEFAULT '',
            price_year TEXT NOT NULL DEFAULT '',
            price_lifetime TEXT NOT NULL DEFAULT '',
            features TEXT NOT NULL DEFAULT '[]',
            frameworks TEXT NOT NULL DEFAULT '[]',
            image_url TEXT NOT NULL DEFAULT '',
            video_url TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'dev-script',
            badge_label TEXT NOT NULL DEFAULT '',
            pricing_type TEXT NOT NULL DEFAULT 'resource',
            active INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL DEFAULT 0
          );

          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT ''
          );

          CREATE TABLE IF NOT EXISTS team_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            role_color TEXT NOT NULL DEFAULT 'sky',
            specialty TEXT NOT NULL DEFAULT '',
            avatar_url TEXT NOT NULL DEFAULT '',
            discord_tag TEXT NOT NULL DEFAULT '',
            discord_id TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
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
            ip_address TEXT,
            reason TEXT NOT NULL,
            expires_at INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            banned_by TEXT NOT NULL,
            source_server TEXT,
            license_key TEXT,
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

        try {
          const bCols = sqliteDb.prepare('PRAGMA table_info(global_bans)').all().map((c) => c.name);
          if (!bCols.includes('license_key')) sqliteDb.exec('ALTER TABLE global_bans ADD COLUMN license_key TEXT;');
          if (!bCols.includes('ip_address')) sqliteDb.exec('ALTER TABLE global_bans ADD COLUMN ip_address TEXT;');
        } catch {}

        const pCols = sqliteDb.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
        if (!pCols.includes('frameworks')) sqliteDb.exec("ALTER TABLE products ADD COLUMN frameworks TEXT NOT NULL DEFAULT '[]'");
        if (!pCols.includes('image_url')) sqliteDb.exec("ALTER TABLE products ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
        if (!pCols.includes('video_url')) sqliteDb.exec("ALTER TABLE products ADD COLUMN video_url TEXT NOT NULL DEFAULT ''");
        if (!pCols.includes('category')) sqliteDb.exec("ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT 'dev-script'");
        if (!pCols.includes('badge_label')) sqliteDb.exec("ALTER TABLE products ADD COLUMN badge_label TEXT NOT NULL DEFAULT ''");
        if (!pCols.includes('pricing_type')) sqliteDb.exec("ALTER TABLE products ADD COLUMN pricing_type TEXT NOT NULL DEFAULT 'resource'");
        if (!pCols.includes('created_at')) sqliteDb.exec('ALTER TABLE products ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0');

        const tCols = sqliteDb.prepare('PRAGMA table_info(team_members)').all().map((c) => c.name);
        if (!tCols.includes('discord_id')) sqliteDb.exec("ALTER TABLE team_members ADD COLUMN discord_id TEXT NOT NULL DEFAULT ''");

        const cnt = sqliteDb.prepare('SELECT COUNT(*) AS c FROM products').get().c;
        if (cnt === 0) {
          const ins = sqliteDb.prepare(`
            INSERT OR IGNORE INTO products (slug, name, description, price_month, price_year, price_lifetime, features, frameworks, category, pricing_type, active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
          `);
          const ts = Math.floor(Date.now() / 1000);
          for (const item of DEFAULT_PRODUCTS) {
            ins.run(
              item.slug,
              item.name,
              item.description,
              item.price_month,
              item.price_year,
              item.price_lifetime,
              JSON.stringify(item.features),
              JSON.stringify(item.frameworks),
              item.category,
              item.pricing_type,
              ts
            );
          }
        }
        sqliteDb.prepare("DELETE FROM products WHERE slug IN ('dev-script-fivem', 'dev-launcher-fivem', 'server-launcher-fivem', 'design-map-mlo', 'pack-clothing-custom', 'decal-xe-livery', 'vu-khi-gta5-custom')").run();
        sqliteDb.prepare("DELETE FROM team_members WHERE discord_tag = 'Discord Ticket' OR (name = 'Nezron' AND discord_tag = '@nezron' AND discord_id = '')").run();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function qGet(sql, ...params) {
  await ensureInit();
  if (USE_PG) {
    const res = await pool.query(toPgSql(sql), params);
    return res.rows[0] || undefined;
  }
  return sqliteDb.prepare(sql).get(...params);
}

async function qAll(sql, ...params) {
  await ensureInit();
  if (USE_PG) {
    const res = await pool.query(toPgSql(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

async function qRun(sql, ...params) {
  await ensureInit();
  if (USE_PG) {
    const res = await pool.query(toPgSql(sql), params);
    return { changes: res.rowCount || 0 };
  }
  return sqliteDb.prepare(sql).run(...params);
}

async function qInsert(sql, ...params) {
  await ensureInit();
  if (USE_PG) {
    const pgSql = toPgSql(sql).trim().replace(/;$/, '') + ' RETURNING id';
    const res = await pool.query(pgSql, params);
    return res.rows[0] ? res.rows[0].id : null;
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return Number(res.lastInsertRowid);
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

async function addAudit(actor, action, details = {}) {
  await qRun(
    'INSERT INTO audit_logs (actor, action, details, created_at) VALUES (?, ?, ?, ?)',
    String(actor || 'system'),
    String(action),
    JSON.stringify(details),
    nowUnix()
  );
}

async function upsertUser(user) {
  const ts = nowUnix();
  const existing = await qGet('SELECT discord_id FROM users WHERE discord_id = ?', user.id);
  if (existing) {
    await qRun(
      'UPDATE users SET username = ?, avatar = ?, role = ?, last_login = ? WHERE discord_id = ?',
      user.username,
      user.avatar,
      user.role,
      ts,
      user.id
    );
  } else {
    await qRun(
      'INSERT INTO users (discord_id, username, avatar, role, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)',
      user.id,
      user.username,
      user.avatar,
      user.role,
      ts,
      ts
    );
  }
}

function parseJsonArray(raw) {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || `item-${Date.now()}`;
}

function hydrateProduct(p) {
  if (!p) return null;
  return {
    ...p,
    category: p.category || 'dev-script',
    badge_label: p.badge_label || '',
    pricing_type: p.pricing_type || (p.category === 'security' ? 'subscription' : 'resource'),
    features: parseJsonArray(p.features),
    frameworks: parseJsonArray(p.frameworks),
    image_url: p.image_url || '',
    video_url: p.video_url || '',
  };
}

async function listProducts(includeInactive = false) {
  const sql = includeInactive
    ? 'SELECT * FROM products ORDER BY id ASC'
    : 'SELECT * FROM products WHERE active = 1 ORDER BY id ASC';
  const rows = await qAll(sql);
  return rows.map(hydrateProduct);
}

async function getProductById(id) {
  const row = await qGet('SELECT * FROM products WHERE id = ?', Number(id));
  return hydrateProduct(row);
}

async function createProduct(payload, actor = 'admin') {
  const name = String(payload.name || '').trim();
  const description = String(payload.description || '').trim();
  if (!name) throw new Error('Vui lòng nhập tên sản phẩm.');
  if (!description) throw new Error('Vui lòng nhập mô tả sản phẩm.');

  let slug = slugify(payload.slug || name);
  const exists = await qGet('SELECT id FROM products WHERE slug = ?', slug);
  if (exists) slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;

  const pricingType = payload.pricing_type === 'subscription' ? 'subscription' : 'resource';
  const priceLifetime = pricingType === 'subscription'
    ? String(payload.price_lifetime || payload.priceLifetime || 'Liên hệ').trim()
    : String(payload.price_lifetime || payload.priceLifetime || '').trim();
  const priceMonth = pricingType === 'subscription'
    ? String(payload.price_month || payload.priceMonth || 'Liên hệ').trim()
    : '';
  const priceYear = pricingType === 'subscription'
    ? String(payload.price_year || payload.priceYear || 'Liên hệ').trim()
    : '';
  const features = Array.isArray(payload.features)
    ? payload.features.map((s) => String(s).trim()).filter(Boolean)
    : String(payload.features || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const frameworks = Array.isArray(payload.frameworks)
    ? payload.frameworks.map((s) => String(s).trim()).filter(Boolean)
    : String(payload.frameworks || '').split(',').map((s) => s.trim()).filter(Boolean);
  const imageUrl = String(payload.image_url || payload.imageUrl || '').trim();
  const videoUrl = String(payload.video_url || payload.videoUrl || '').trim();
  const category = String(payload.category || 'dev-script').trim() || 'dev-script';
  const badgeLabel = String(payload.badge_label || payload.badgeLabel || '').trim().toUpperCase().slice(0, 24);
  const ts = nowUnix();

  const newId = await qInsert(
    `INSERT INTO products (slug, name, description, price_month, price_year, price_lifetime, features, frameworks, image_url, video_url, category, badge_label, pricing_type, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    slug,
    name,
    description,
    priceMonth,
    priceYear,
    priceLifetime,
    JSON.stringify(features),
    JSON.stringify(frameworks),
    imageUrl,
    videoUrl,
    category,
    badgeLabel,
    pricingType,
    ts
  );

  const created = await getProductById(newId);
  await addAudit(actor, 'products.create', { id: created.id, slug: created.slug, name: created.name });
  return created;
}

async function updateProduct(id, payload, actor = 'admin') {
  const existing = await qGet('SELECT * FROM products WHERE id = ?', Number(id));
  if (!existing) throw new Error('Không tìm thấy sản phẩm.');

  const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const description = payload.description !== undefined ? String(payload.description).trim() : existing.description;
  const priceMonth = payload.price_month !== undefined ? String(payload.price_month).trim() : existing.price_month;
  const priceYear = payload.price_year !== undefined ? String(payload.price_year).trim() : existing.price_year;
  const priceLifetime = payload.price_lifetime !== undefined ? String(payload.price_lifetime).trim() : existing.price_lifetime;
  const features = payload.features !== undefined
    ? JSON.stringify(Array.isArray(payload.features)
      ? payload.features.map((s) => String(s).trim()).filter(Boolean)
      : String(payload.features || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    : existing.features;
  const frameworks = payload.frameworks !== undefined
    ? JSON.stringify(Array.isArray(payload.frameworks)
      ? payload.frameworks.map((s) => String(s).trim()).filter(Boolean)
      : String(payload.frameworks || '').split(',').map((s) => s.trim()).filter(Boolean))
    : existing.frameworks;
  const imageUrl = payload.image_url !== undefined ? String(payload.image_url).trim() : (existing.image_url || '');
  const videoUrl = payload.video_url !== undefined ? String(payload.video_url).trim() : (existing.video_url || '');
  const category = payload.category !== undefined ? (String(payload.category).trim() || 'dev-script') : (existing.category || 'dev-script');
  const badgeLabel = payload.badge_label !== undefined
    ? String(payload.badge_label || '').trim().toUpperCase().slice(0, 24)
    : (existing.badge_label || '');
  const pricingType = payload.pricing_type !== undefined
    ? (payload.pricing_type === 'subscription' ? 'subscription' : 'resource')
    : (existing.pricing_type || 'resource');
  const active = payload.active !== undefined ? (payload.active ? 1 : 0) : existing.active;

  await qRun(
    `UPDATE products
     SET name = ?, description = ?, price_month = ?, price_year = ?, price_lifetime = ?,
         features = ?, frameworks = ?, image_url = ?, video_url = ?, category = ?, badge_label = ?, pricing_type = ?, active = ?
     WHERE id = ?`,
    name,
    description,
    priceMonth,
    priceYear,
    priceLifetime,
    features,
    frameworks,
    imageUrl,
    videoUrl,
    category,
    badgeLabel,
    pricingType,
    active,
    existing.id
  );

  const updated = await getProductById(existing.id);
  await addAudit(actor, 'products.update', { id: updated.id, slug: updated.slug, name: updated.name });
  return updated;
}

async function deleteProduct(id, actor = 'admin') {
  const existing = await qGet('SELECT * FROM products WHERE id = ?', Number(id));
  if (!existing) return { ok: false, error: 'Không tìm thấy sản phẩm.' };
  await qRun('DELETE FROM products WHERE id = ?', existing.id);
  await addAudit(actor, 'products.delete', { id: existing.id, slug: existing.slug, name: existing.name });
  return { ok: true, message: `Đã xóa sản phẩm ${existing.name}` };
}

async function listTeamMembers(includeInactive = false) {
  const sql = includeInactive
    ? 'SELECT * FROM team_members ORDER BY sort_order ASC, id ASC'
    : 'SELECT * FROM team_members WHERE active = 1 ORDER BY sort_order ASC, id ASC';
  return qAll(sql);
}

async function createTeamMember(payload, actor = 'admin') {
  const name = String(payload.name || '').trim();
  const role = String(payload.role || '').trim();
  if (!name) throw new Error('Vui lòng nhập tên thành viên.');
  if (!role) throw new Error('Vui lòng nhập Role / Chức vụ.');
  const roleColor = String(payload.role_color || 'sky').trim();
  const specialty = String(payload.specialty || '').trim();
  const avatarUrl = String(payload.avatar_url || '').trim();
  const discordTag = String(payload.discord_tag || '').trim();
  const discordId = String(payload.discord_id || '').trim();
  const sortOrder = Number(payload.sort_order || 10);

  const newId = await qInsert(
    `INSERT INTO team_members (name, role, role_color, specialty, avatar_url, discord_tag, discord_id, sort_order, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    name,
    role,
    roleColor,
    specialty,
    avatarUrl,
    discordTag,
    discordId,
    sortOrder
  );

  const created = await qGet('SELECT * FROM team_members WHERE id = ?', newId);
  await addAudit(actor, 'team.create', { id: created.id, name, role });
  return created;
}

async function updateTeamMember(id, payload, actor = 'admin') {
  const existing = await qGet('SELECT * FROM team_members WHERE id = ?', Number(id));
  if (!existing) throw new Error('Không tìm thấy thành viên.');

  const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const role = payload.role !== undefined ? String(payload.role).trim() : existing.role;
  const roleColor = payload.role_color !== undefined ? String(payload.role_color).trim() : existing.role_color;
  const specialty = payload.specialty !== undefined ? String(payload.specialty).trim() : existing.specialty;
  const avatarUrl = payload.avatar_url !== undefined ? String(payload.avatar_url).trim() : existing.avatar_url;
  const discordTag = payload.discord_tag !== undefined ? String(payload.discord_tag).trim() : existing.discord_tag;
  const discordId = payload.discord_id !== undefined ? String(payload.discord_id).trim() : (existing.discord_id || '');
  const sortOrder = payload.sort_order !== undefined ? Number(payload.sort_order) : existing.sort_order;
  const active = payload.active !== undefined ? (payload.active ? 1 : 0) : existing.active;

  await qRun(
    `UPDATE team_members
     SET name = ?, role = ?, role_color = ?, specialty = ?, avatar_url = ?, discord_tag = ?, discord_id = ?, sort_order = ?, active = ?
     WHERE id = ?`,
    name,
    role,
    roleColor,
    specialty,
    avatarUrl,
    discordTag,
    discordId,
    sortOrder,
    active,
    existing.id
  );

  const updated = await qGet('SELECT * FROM team_members WHERE id = ?', existing.id);
  await addAudit(actor, 'team.update', { id: updated.id, name, role });
  return updated;
}

async function deleteTeamMember(id, actor = 'admin') {
  const existing = await qGet('SELECT * FROM team_members WHERE id = ?', Number(id));
  if (!existing) return { ok: false, error: 'Không tìm thấy thành viên.' };
  await qRun('DELETE FROM team_members WHERE id = ?', existing.id);
  await addAudit(actor, 'team.delete', { id: existing.id, name: existing.name });
  return { ok: true, message: `Đã xóa thành viên ${existing.name}` };
}

async function getSetting(key) {
  const row = await qGet('SELECT value FROM settings WHERE key = ?', String(key));
  return row ? row.value : '';
}

async function setSetting(key, value) {
  await qRun(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    String(key),
    String(value || '').trim()
  );
}

const DISCORD_TARGET_KEYS = [
  'video_scripts',
  'announcement',
  'news',
  'dev-script',
  'dev-launcher',
  'dev-server',
  'partner',
  'des-map',
  'des-clothing',
  'decal',
  'weapon',
];

async function getWebhookSettings() {
  const out = {
    video_scripts: (await getSetting('webhook_video_scripts')) || (process.env.DISCORD_WEBHOOK_VIDEO_SCRIPTS || '').trim(),
    announcement: (await getSetting('webhook_announcement')) || (process.env.DISCORD_WEBHOOK_ANNOUNCEMENT || '').trim(),
    news: (await getSetting('webhook_news')) || (process.env.DISCORD_WEBHOOK_NEWS || '').trim(),
  };
  for (const k of DISCORD_TARGET_KEYS) {
    if (!(k in out)) {
      const envKey = `DISCORD_CHANNEL_${k.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
      out[k] = (await getSetting(`webhook_${k}`)) || (process.env[envKey] || '').trim();
    }
  }
  return out;
}

async function saveWebhookSettings(payload, actor = 'admin') {
  const summary = {};
  for (const k of DISCORD_TARGET_KEYS) {
    if (payload[k] !== undefined) {
      await setSetting(`webhook_${k}`, payload[k]);
      summary[k] = !!String(payload[k] || '').trim();
    }
  }
  await addAudit(actor, 'webhooks.update', summary);
  return getWebhookSettings();
}

async function createLicenseKeys({ productSlug, plan, count = 1, ownerDiscordId = null, ownerName = null, serverName = null, note = '', createdBy = 'admin' }) {
  if (!['monthly', 'yearly', 'lifetime'].includes(plan)) {
    throw new Error('Gói không hợp lệ (chọn monthly, yearly hoặc lifetime).');
  }
  const qty = Math.max(1, Math.min(50, Number(count) || 1));
  const ts = nowUnix();
  const expiresAt = computeExpiresAt(plan, ts);
  const cleanServer = String(serverName || '').trim() || null;
  const created = [];
  for (let i = 0; i < qty; i++) {
    const code = generateKeyCode();
    const actAt = ownerDiscordId ? ts : null;
    await qRun(
      `INSERT INTO license_keys (key_code, product_slug, plan, status, owner_discord_id, owner_name, server_name, note, created_by, created_at, activated_at, expires_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`,
      code,
      productSlug || 'zn-playpass',
      plan,
      ownerDiscordId || null,
      ownerName || null,
      cleanServer,
      note || '',
      createdBy,
      ts,
      actAt,
      expiresAt
    );
    created.push({ key_code: code, product_slug: productSlug || 'zn-playpass', plan, server_name: cleanServer, expires_at: expiresAt });
  }
  await addAudit(createdBy, 'keys.create', { productSlug, plan, count: qty, ownerDiscordId, serverName: cleanServer });
  return created;
}

async function refreshExpiredKeys() {
  const ts = nowUnix();
  await qRun("UPDATE license_keys SET status = 'expired' WHERE status = 'active' AND expires_at > 0 AND expires_at <= ?", ts);
}

async function listKeys({ search = '', plan = '', status = '' } = {}) {
  await refreshExpiredKeys();
  const conds = [];
  const params = [];
  const likeOp = USE_PG ? 'ILIKE' : 'LIKE';
  if (search) {
    conds.push(`(key_code ${likeOp} ? OR owner_discord_id ${likeOp} ? OR owner_name ${likeOp} ? OR server_name ${likeOp} ? OR bound_ip ${likeOp} ? OR note ${likeOp} ?)`);
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q);
  }
  if (plan) { conds.push('plan = ?'); params.push(plan); }
  if (status) { conds.push('status = ?'); params.push(status); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return qAll(`SELECT * FROM license_keys ${where} ORDER BY id DESC LIMIT 200`, ...params);
}

async function listUserKeys(discordId) {
  await refreshExpiredKeys();
  return qAll('SELECT * FROM license_keys WHERE owner_discord_id = ? ORDER BY id DESC', String(discordId));
}

async function redeemKeyForUser(keyCode, user) {
  await refreshExpiredKeys();
  const code = String(keyCode || '').trim().toUpperCase();
  const row = await qGet('SELECT * FROM license_keys WHERE key_code = ?', code);
  if (!row) return { ok: false, error: 'Key không tồn tại trong hệ thống.' };
  if (row.status === 'revoked') return { ok: false, error: 'Key này đã bị thu hồi.' };
  if (row.status === 'expired') return { ok: false, error: 'Key này đã hết hạn.' };
  if (row.owner_discord_id && row.owner_discord_id !== user.id) {
    return { ok: false, error: 'Key này đã thuộc về tài khoản Discord khác.' };
  }
  const ts = nowUnix();
  const newExp = row.activated_at ? row.expires_at : computeExpiresAt(row.plan, ts);
  await qRun(
    'UPDATE license_keys SET owner_discord_id = ?, owner_name = ?, activated_at = COALESCE(activated_at, ?), expires_at = ? WHERE id = ?',
    user.id,
    user.username,
    ts,
    newExp,
    row.id
  );
  await addAudit(`${user.username} (${user.id})`, 'keys.redeem', { key_code: code });
  return { ok: true, key: await qGet('SELECT * FROM license_keys WHERE id = ?', row.id) };
}

async function resetKeyIpByCustomer(keyId, user) {
  const row = await qGet('SELECT * FROM license_keys WHERE id = ? AND owner_discord_id = ?', Number(keyId), user.id);
  if (!row) return { ok: false, error: 'Không tìm thấy key thuộc tài khoản của bạn.' };
  if ((row.ip_resets_used || 0) >= (row.max_ip_resets || 3)) {
    return { ok: false, error: 'Bạn đã hết lượt tự Reset IP. Liên hệ Admin ZUNO STORE.' };
  }
  await qRun('UPDATE license_keys SET bound_ip = NULL, ip_resets_used = ip_resets_used + 1 WHERE id = ?', row.id);
  await addAudit(`${user.username} (${user.id})`, 'keys.customer_reset_ip', { key_code: row.key_code });
  return { ok: true };
}

async function adminKeyAction(action, payload, actor) {
  const id = Number(payload.id);
  const row = await qGet('SELECT * FROM license_keys WHERE id = ?', id);
  if (!row) return { ok: false, error: 'Không tìm thấy key.' };

  if (action === 'revoke') {
    await qRun("UPDATE license_keys SET status = 'revoked' WHERE id = ?", id);
    await addAudit(actor, 'keys.revoke', { key_code: row.key_code });
    return { ok: true, message: `Đã thu hồi key ${row.key_code}` };
  }
  if (action === 'activate') {
    const exp = (row.plan === 'lifetime') ? 0 : Math.max(row.expires_at || 0, computeExpiresAt(row.plan, nowUnix()));
    await qRun("UPDATE license_keys SET status = 'active', expires_at = ? WHERE id = ?", exp, id);
    await addAudit(actor, 'keys.activate', { key_code: row.key_code });
    return { ok: true, message: `Đã kích hoạt lại key ${row.key_code}` };
  }
  if (action === 'reset_ip') {
    await qRun('UPDATE license_keys SET bound_ip = NULL, ip_resets_used = 0 WHERE id = ?', id);
    await addAudit(actor, 'keys.reset_ip', { key_code: row.key_code });
    return { ok: true, message: `Đã reset IP cho key ${row.key_code}` };
  }
  if (action === 'extend') {
    const mode = String(payload.mode || 'monthly');
    if (mode === 'lifetime') {
      await qRun("UPDATE license_keys SET plan = 'lifetime', status = 'active', expires_at = 0 WHERE id = ?", id);
      await addAudit(actor, 'keys.upgrade_lifetime', { key_code: row.key_code });
      return { ok: true, message: `Đã nâng cấp ${row.key_code} lên LIFETIME!` };
    }
    const addDays = mode === 'yearly' ? 365 : 30;
    const base = Math.max(nowUnix(), row.expires_at || 0);
    const nextExp = base + addDays * 86400;
    await qRun("UPDATE license_keys SET status = 'active', expires_at = ? WHERE id = ?", nextExp, id);
    await addAudit(actor, 'keys.extend', { key_code: row.key_code, addDays });
    return { ok: true, message: `Đã gia hạn +${addDays} ngày cho ${row.key_code}` };
  }
  if (action === 'delete') {
    await qRun('DELETE FROM license_keys WHERE id = ?', id);
    await addAudit(actor, 'keys.delete', { key_code: row.key_code });
    return { ok: true, message: `Đã xóa key ${row.key_code}` };
  }
  return { ok: false, error: 'Hành động không hợp lệ.' };
}

async function verifyLicenseKey({ keyCode, productSlug, serverIp, serverName }) {
  await refreshExpiredKeys();
  const code = String(keyCode || '').trim().toUpperCase();
  if (!code) return { valid: false, reason: 'Thiếu License Key.' };

  const row = await qGet('SELECT * FROM license_keys WHERE key_code = ?', code);
  if (!row) return { valid: false, reason: 'License Key không tồn tại.' };
  if (row.status === 'revoked') return { valid: false, reason: 'License Key đã bị thu hồi.' };
  if (row.status === 'expired' || (row.expires_at > 0 && row.expires_at <= nowUnix())) {
    await qRun("UPDATE license_keys SET status = 'expired' WHERE id = ?", row.id);
    return { valid: false, reason: 'License Key đã hết hạn.' };
  }
  const securityPackSlugs = new Set(['zn-fullpack', 'zn-anticheat', 'zn-playpass']);
  if (productSlug && row.product_slug !== 'zn-fullpack' && row.product_slug !== productSlug) {
    if (!(productSlug === 'zn-security' && securityPackSlugs.has(row.product_slug))) {
      return { valid: false, reason: `Key này chỉ dành cho sản phẩm ${row.product_slug}.` };
    }
  }

  const cleanIp = String(serverIp || '').replace(/^::ffff:/, '').trim();
  if (row.bound_ip && cleanIp && row.bound_ip !== cleanIp) {
    return { valid: false, reason: `IP máy chủ (${cleanIp}) không khớp IP đã kích hoạt (${row.bound_ip}).` };
  }

  const ts = nowUnix();
  const resolvedServerName = String(row.server_name || '').trim() || String(serverName || '').trim() || null;
  await qRun(
    'UPDATE license_keys SET bound_ip = COALESCE(bound_ip, ?), server_name = ?, activated_at = COALESCE(activated_at, ?), last_check_at = ? WHERE id = ?',
    cleanIp || null,
    resolvedServerName,
    ts,
    ts,
    row.id
  );

  return {
    valid: true,
    keyCode: row.key_code,
    plan: row.plan,
    product: row.product_slug,
    expiresAt: row.expires_at,
    ownerDiscordId: row.owner_discord_id,
    boundIp: row.bound_ip || cleanIp,
    serverName: resolvedServerName,
  };
}

async function listAllServerNames() {
  const fromKeys = await qAll("SELECT DISTINCT server_name AS name FROM license_keys WHERE server_name IS NOT NULL AND TRIM(server_name) != ''");
  const fromBans = await qAll("SELECT DISTINCT source_server AS name FROM global_bans WHERE source_server IS NOT NULL AND TRIM(source_server) != ''");
  const set = new Set();
  for (const r of [...fromKeys, ...fromBans]) {
    if (r.name) set.add(String(r.name).trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

async function listGlobalBans(search = '', serverName = '') {
  const ts = nowUnix();
  await qRun('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?', ts);
  const conds = [];
  const params = [];
  const likeOp = USE_PG ? 'ILIKE' : 'LIKE';
  if (search) {
    const q = `%${search}%`;
    conds.push(`(player_name ${likeOp} ? OR ban_code ${likeOp} ? OR license_id ${likeOp} ? OR discord_id ${likeOp} ? OR steam_id ${likeOp} ? OR reason ${likeOp} ? OR source_server ${likeOp} ?)`);
    params.push(q, q, q, q, q, q, q);
  }
  if (serverName) {
    conds.push("LOWER(TRIM(COALESCE(source_server, ''))) = LOWER(TRIM(?))");
    params.push(String(serverName));
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return qAll(`SELECT * FROM global_bans ${where} ORDER BY active DESC, id DESC LIMIT 200`, ...params);
}

async function listUserServerBans(discordId, { search = '', serverName = '' } = {}) {
  const ts = nowUnix();
  await qRun('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?', ts);
  const userKeys = await listUserKeys(discordId);
  const keyCodes = userKeys.map((k) => k.key_code).filter(Boolean);
  const servers = Array.from(new Set(userKeys.map((k) => String(k.server_name || '').trim()).filter(Boolean)));

  if (keyCodes.length === 0 && servers.length === 0) {
    return { bans: [], servers: [], keys: userKeys };
  }

  const scopeConds = [];
  const params = [];
  if (keyCodes.length > 0) {
    scopeConds.push(`license_key IN (${keyCodes.map(() => '?').join(',')})`);
    params.push(...keyCodes);
  }
  if (servers.length > 0) {
    scopeConds.push(`LOWER(TRIM(COALESCE(source_server, ''))) IN (${servers.map(() => 'LOWER(TRIM(?))').join(',')})`);
    params.push(...servers);
  }

  const conds = [`(${scopeConds.join(' OR ')})`];
  if (serverName) {
    conds.push("LOWER(TRIM(COALESCE(source_server, ''))) = LOWER(TRIM(?))");
    params.push(String(serverName));
  }
  const likeOp = USE_PG ? 'ILIKE' : 'LIKE';
  if (search) {
    const q = `%${search}%`;
    conds.push(`(player_name ${likeOp} ? OR ban_code ${likeOp} ? OR license_id ${likeOp} ? OR discord_id ${likeOp} ? OR steam_id ${likeOp} ? OR reason ${likeOp} ?)`);
    params.push(q, q, q, q, q, q);
  }

  const bans = await qAll(`SELECT * FROM global_bans WHERE ${conds.join(' AND ')} ORDER BY active DESC, id DESC LIMIT 200`, ...params);
  return { bans, servers, keys: userKeys };
}

async function updateKeyServerNameByCustomer(keyId, serverName, user) {
  const clean = String(serverName || '').trim();
  if (!clean || clean.length < 2 || clean.length > 64) {
    return { ok: false, error: 'Tên Server phải từ 2 đến 64 ký tự.' };
  }
  const row = await qGet('SELECT * FROM license_keys WHERE id = ? AND owner_discord_id = ?', Number(keyId), user.id);
  if (!row) return { ok: false, error: 'Không tìm thấy key thuộc tài khoản của bạn.' };
  await qRun('UPDATE license_keys SET server_name = ? WHERE id = ?', clean, row.id);
  await addAudit(`${user.username} (${user.id})`, 'keys.set_server_name', { key_code: row.key_code, server_name: clean });
  return { ok: true, serverName: clean };
}

async function createGlobalBan({ playerName, licenseId, discordId, steamId, ipAddress = null, reason, durationMinutes = 0, bannedBy = 'Admin', sourceServer = 'ZUNO STORE', licenseKey = null }) {
  const lic = String(licenseId || '').trim() || null;
  const dis = String(discordId || '').trim() || null;
  const stm = String(steamId || '').trim() || null;
  const ip = String(ipAddress || '').replace(/^ip:/i, '').trim() || null;
  if (!lic && !dis && !stm && !ip) {
    throw new Error('Cần nhập ít nhất 1 định danh (License, Discord ID, Steam hoặc IP).');
  }
  const ts = nowUnix();
  const mins = Number(durationMinutes) || 0;
  const expiresAt = mins > 0 ? ts + Math.floor(mins * 60) : 0;
  const banCode = `ZNBAN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cleanServer = String(sourceServer || 'ZUNO STORE').trim();
  const cleanKey = licenseKey ? String(licenseKey).trim().toUpperCase() : null;

  await qRun(
    `INSERT INTO global_bans (ban_code, player_name, license_id, discord_id, steam_id, ip_address, reason, expires_at, active, banned_by, source_server, license_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    banCode,
    String(playerName || 'Unknown'),
    lic,
    dis,
    stm,
    ip,
    String(reason || 'Global Ban ZUNO STUDIO'),
    expiresAt,
    String(bannedBy),
    cleanServer,
    cleanKey,
    ts
  );

  await addAudit(bannedBy, 'global_ban.create', { banCode, playerName, licenseId: lic, discordId: dis, ipAddress: ip, sourceServer: cleanServer, reason });
  return qGet('SELECT * FROM global_bans WHERE ban_code = ?', banCode);
}

async function unbanByCustomer(banId, user) {
  const row = await qGet('SELECT * FROM global_bans WHERE id = ?', Number(banId));
  if (!row) return { ok: false, error: 'Không tìm thấy bản ghi ban.' };
  const userKeys = await listUserKeys(user.id);
  const ownedCodes = new Set(userKeys.map((k) => k.key_code));
  const ownedServers = new Set(userKeys.map((k) => String(k.server_name || '').trim().toLowerCase()).filter(Boolean));
  const matchKey = row.license_key && ownedCodes.has(row.license_key);
  const matchServer = row.source_server && ownedServers.has(String(row.source_server).trim().toLowerCase());
  if (!matchKey && !matchServer) {
    return { ok: false, error: 'Bạn chỉ có quyền gỡ ban thuộc Server của mình.' };
  }
  await qRun('UPDATE global_bans SET active = 0 WHERE id = ?', row.id);
  await addAudit(`${user.username} (${user.id})`, 'server_ban.remove', { ban_code: row.ban_code, source_server: row.source_server });
  return { ok: true, message: `Đã gỡ ban ${row.ban_code} của server ${row.source_server || ''}` };
}

async function unbanGlobal(id, actor) {
  const row = await qGet('SELECT * FROM global_bans WHERE id = ?', Number(id));
  if (!row) return { ok: false, error: 'Không tìm thấy bản ghi ban.' };
  await qRun('UPDATE global_bans SET active = 0 WHERE id = ?', row.id);
  await addAudit(actor, 'global_ban.remove', { ban_code: row.ban_code, player_name: row.player_name });
  return { ok: true, message: `Đã gỡ Global Ban ${row.ban_code}` };
}

async function checkGlobalBan({ license, discord, steam, ip }) {
  const ts = nowUnix();
  await qRun('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?', ts);
  const conds = [];
  const params = [];
  if (license) { conds.push('license_id = ?'); params.push(String(license).trim()); }
  if (discord) {
    const cleanDis = String(discord).replace(/^discord:/, '').trim();
    conds.push('(discord_id = ? OR discord_id = ?)');
    params.push(cleanDis, `discord:${cleanDis}`);
  }
  if (steam) { conds.push('steam_id = ?'); params.push(String(steam).trim()); }
  if (ip) {
    const cleanIp = String(ip).replace(/^ip:/i, '').trim();
    if (cleanIp) {
      conds.push('(ip_address = ? OR ip_address = ?)');
      params.push(cleanIp, `ip:${cleanIp}`);
    }
  }
  if (conds.length === 0) return { banned: false };

  const row = await qGet(`SELECT * FROM global_bans WHERE active = 1 AND (${conds.join(' OR ')}) ORDER BY id DESC LIMIT 1`, ...params);
  if (!row) return { banned: false };
  return {
    banned: true,
    banCode: row.ban_code,
    reason: row.reason,
    expiresAt: row.expires_at,
    bannedBy: row.banned_by,
    sourceServer: row.source_server || 'ZUNO STORE',
  };
}

async function unbanByServer({ banCode, license, discord, steam }, { licenseKey = null, serverName = '' } = {}) {
  const conds = [];
  const params = [];
  if (banCode) { conds.push('ban_code = ?'); params.push(String(banCode).trim().toUpperCase()); }
  if (license) { conds.push('license_id = ?'); params.push(String(license).trim()); }
  if (discord) {
    const cleanDis = String(discord).replace(/^discord:/, '').trim();
    conds.push('(discord_id = ? OR discord_id = ?)');
    params.push(cleanDis, `discord:${cleanDis}`);
  }
  if (steam) { conds.push('steam_id = ?'); params.push(String(steam).trim()); }
  if (conds.length === 0) return { ok: false, error: 'Thiếu banCode hoặc định danh người chơi để gỡ ban.' };

  const scopeConds = [];
  if (licenseKey) { scopeConds.push('license_key = ?'); params.push(String(licenseKey).trim().toUpperCase()); }
  if (serverName) { scopeConds.push("LOWER(TRIM(COALESCE(source_server, ''))) = LOWER(TRIM(?))"); params.push(String(serverName)); }
  const scopeClause = scopeConds.length ? ` AND (${scopeConds.join(' OR ')})` : '';

  const rows = await qAll(`SELECT id, ban_code FROM global_bans WHERE active = 1 AND (${conds.join(' OR ')})${scopeClause}`, ...params);
  if (!rows.length) return { ok: false, error: 'Không tìm thấy bản ghi ban đang hiệu lực thuộc server này.' };
  for (const r of rows) {
    await qRun('UPDATE global_bans SET active = 0 WHERE id = ?', r.id);
  }
  await addAudit(serverName || 'FiveM Server', 'server_ban.unban_api', { count: rows.length, codes: rows.map((r) => r.ban_code) });
  return { ok: true, unbanned: rows.length, codes: rows.map((r) => r.ban_code) };
}

async function getOverview() {
  await refreshExpiredKeys();
  const [totalKeys, activeKeys, monthlyKeys, yearlyKeys, lifetimeKeys, totalUsers, activeBans, audits] = await Promise.all([
    qGet('SELECT COUNT(*) AS c FROM license_keys').then((r) => Number(r?.c || 0)),
    qGet("SELECT COUNT(*) AS c FROM license_keys WHERE status = 'active'").then((r) => Number(r?.c || 0)),
    qGet("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'monthly'").then((r) => Number(r?.c || 0)),
    qGet("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'yearly'").then((r) => Number(r?.c || 0)),
    qGet("SELECT COUNT(*) AS c FROM license_keys WHERE plan = 'lifetime'").then((r) => Number(r?.c || 0)),
    qGet('SELECT COUNT(*) AS c FROM users').then((r) => Number(r?.c || 0)),
    qGet('SELECT COUNT(*) AS c FROM global_bans WHERE active = 1').then((r) => Number(r?.c || 0)),
    qAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 40'),
  ]);
  return {
    stats: { totalKeys, activeKeys, monthlyKeys, yearlyKeys, lifetimeKeys, totalUsers, activeBans },
    audits,
  };
}

module.exports = {
  dbEngine: USE_PG ? 'postgres' : 'sqlite',
  upsertUser,
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getWebhookSettings,
  saveWebhookSettings,
  listTeamMembers,
  createTeamMember,
  updateTeamMember,
  deleteTeamMember,
  createLicenseKeys,
  listKeys,
  listUserKeys,
  redeemKeyForUser,
  resetKeyIpByCustomer,
  adminKeyAction,
  verifyLicenseKey,
  listGlobalBans,
  listAllServerNames,
  listUserServerBans,
  updateKeyServerNameByCustomer,
  createGlobalBan,
  unbanGlobal,
  unbanByCustomer,
  unbanByServer,
  checkGlobalBan,
  getOverview,
  addAudit,
};
