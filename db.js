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
    frameworks TEXT NOT NULL DEFAULT '[]',
    image_url TEXT NOT NULL DEFAULT '',
    video_url TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'script',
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

// Safe migration for existing SQLite databases missing license_key on global_bans
try {
  const cols = db.prepare('PRAGMA table_info(global_bans)').all().map((c) => c.name);
  if (!cols.includes('license_key')) {
    db.exec('ALTER TABLE global_bans ADD COLUMN license_key TEXT;');
  }
} catch {}

// Safe column migrations for existing databases
const productCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
if (!productCols.includes('frameworks')) db.exec("ALTER TABLE products ADD COLUMN frameworks TEXT NOT NULL DEFAULT '[]'");
if (!productCols.includes('image_url')) db.exec("ALTER TABLE products ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
if (!productCols.includes('video_url')) db.exec("ALTER TABLE products ADD COLUMN video_url TEXT NOT NULL DEFAULT ''");
if (!productCols.includes('category')) db.exec("ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT 'script'");
if (!productCols.includes('pricing_type')) db.exec("ALTER TABLE products ADD COLUMN pricing_type TEXT NOT NULL DEFAULT 'resource'");
if (!productCols.includes('created_at')) db.exec('ALTER TABLE products ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0');

// Seed default ZUNO STORE products if missing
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
  {
    slug: 'dev-script-fivem',
    name: 'Dev Script FiveM Theo Yêu Cầu',
    category: 'dev-script',
    pricing_type: 'resource',
    description: 'Nhận code script FiveM độc quyền (Minigame, Nghề, UI NUI React/HTML, Hệ thống Gang/Event) tối ưu 0.00ms — bàn giao dùng luôn.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Code chuẩn QBCore / QBox / ESX', 'UI đẹp, mượt, tối ưu resmon 0.00ms', 'Bàn giao kèm hướng dẫn cài đặt', 'Bảo hành fix bug miễn phí'],
    frameworks: ['QBCore', 'QBox', 'ESX', 'Standalone'],
  },
  {
    slug: 'dev-launcher-fivem',
    name: 'Dev Launcher FiveM Riêng Thương Hiệu',
    category: 'dev-launcher',
    pricing_type: 'resource',
    description: 'Thiết kế & lập trình Launcher FiveM riêng theo logo server: đăng nhập 1 click, auto-update, kiểm tra chống cheat và hiển thị tin tức trực tiếp.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['UI thiết kế riêng theo màu & logo server', 'Kết nối 1 click (Auto-Connect FiveM)', 'Tích hợp thông báo, Discord & trạng thái server', 'Hỗ trợ build bộ cài đặt Windows hoàn chỉnh'],
    frameworks: ['Custom Launcher', 'Windows', 'Auto-Connect'],
  },
  {
    slug: 'server-launcher-fivem',
    name: 'Dev & Setup Server FiveM Trọn Gói',
    category: 'dev-server',
    pricing_type: 'resource',
    description: 'Nhận dựng Server FiveM trọn gói từ A–Z (Full Source QBCore / ESX / QBox, tối ưu FPS, fix lỗi, bảo mật VPS & Database).',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Full Source sạch, tối ưu FPS & Resmon', 'Setup VPS, MariaDB/MySQL, txAdmin & Anti-DDoS', 'Cài sẵn PlayPass & Anticheat bảo vệ server', 'Hỗ trợ kỹ thuật vận hành 1-1'],
    frameworks: ['FiveM Server', 'QBCore / ESX', 'VPS Setup'],
  },
  {
    slug: 'design-map-mlo',
    name: 'Design Map & Nội Thất MLO GTA 5',
    category: 'des-map',
    pricing_type: 'resource',
    description: 'Thiết kế & chỉnh sửa Map, MLO (Khu trung tâm, Trụ sở Gang, Quán Cafe, Garage, Sân khấu Event) chuẩn ánh sáng, nhẹ FPS.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Thiết kế & mod logo thương hiệu lên Map', 'Tối ưu dung lượng, không tụt FPS', 'Fix lỗi mất tường / collision / ánh sáng', 'Bàn giao file stream sẵn sàng chạy'],
    frameworks: ['MLO', 'YMAP', 'FiveM Ready'],
  },
  {
    slug: 'pack-clothing-custom',
    name: 'Pack Clothing & Quần Áo Custom',
    category: 'des-clothing',
    pricing_type: 'resource',
    description: 'Bán Pack Quần Áo FiveM tuyển chọn cập nhật trend liên tục và nhận thiết kế đồng phục Gang, Công An, Bác Sĩ, Áo nhóm có logo riêng.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Pack quần áo Nam/Nữ đã nén nhẹ dung lượng', 'Thiết kế áo Gang / Uniform theo logo riêng', 'Không lỗi texture, không đè slot', 'Hỗ trợ gộp pack vào server'],
    frameworks: ['EUP', 'MP Male/Female', 'Addon Pack'],
  },
  {
    slug: 'decal-xe-livery',
    name: 'Thiết Kế Decal & Livery Xe GTA 5',
    category: 'decal',
    pricing_type: 'resource',
    description: 'Thiết kế Decal / Livery xe thể thao, xe Gang, xe Cảnh Sát, xe Cứu Thương, Itasha Anime độ phân giải cao sắc nét.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Thiết kế độc quyền theo yêu cầu & logo', 'Độ phân giải 2K/4K sắc nét không vỡ hình', 'Gắn sẵn vào file YTD xe của bạn', 'Chỉnh sửa đến khi ưng ý'],
    frameworks: ['Livery 4K', 'YTD Ready', 'Custom Vehicle'],
  },
  {
    slug: 'vu-khi-gta5-custom',
    name: 'Vũ Khí & Skin Súng GTA 5 Custom',
    category: 'weapon',
    pricing_type: 'resource',
    description: 'Cung cấp & custom model súng, skin vũ khí phát sáng/chuyển màu, hiệu ứng đạn và gộp pack vũ khí chuẩn cho server FiveM.',
    price_month: '',
    price_year: '',
    price_lifetime: '',
    features: ['Skin vũ khí độc quyền, hiệu ứng đẹp', 'Tương thích ox_inventory / qb-inventory', 'Kèm icon inventory sắc nét', 'Tối ưu dung lượng stream'],
    frameworks: ['Addon Weapon', 'ox_inventory', 'qb-inventory'],
  },
];

const insSeed = db.prepare(`
  INSERT OR IGNORE INTO products (slug, name, description, price_month, price_year, price_lifetime, features, frameworks, category, pricing_type, active, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
`);
const seedTs = Math.floor(Date.now() / 1000);
for (const item of DEFAULT_PRODUCTS) {
  insSeed.run(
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
    seedTs
  );
}
// Ensure security products are marked subscription and upgrade default resource subcategories
db.prepare("UPDATE products SET category = 'security', pricing_type = 'subscription' WHERE slug IN ('zn-playpass', 'zn-anticheat', 'zn-fullpack')").run();
db.prepare("UPDATE products SET category = 'dev-script' WHERE slug = 'dev-script-fivem' AND category IN ('dev', 'script')").run();
db.prepare("UPDATE products SET category = 'dev-server' WHERE slug = 'server-launcher-fivem' AND category IN ('dev', 'server')").run();
db.prepare("UPDATE products SET category = 'des-map' WHERE slug = 'design-map-mlo' AND category IN ('des', 'map')").run();
db.prepare("UPDATE products SET category = 'des-clothing' WHERE slug = 'pack-clothing-custom' AND category IN ('des', 'clothing')").run();
db.prepare("UPDATE products SET pricing_type = 'resource', price_month = '', price_year = '', price_lifetime = '' WHERE slug IN ('dev-script-fivem', 'dev-launcher-fivem', 'server-launcher-fivem', 'design-map-mlo', 'pack-clothing-custom', 'decal-xe-livery', 'vu-khi-gta5-custom') AND price_lifetime LIKE 'Từ %'").run();

const teamCols = db.prepare('PRAGMA table_info(team_members)').all().map((c) => c.name);
if (!teamCols.includes('discord_id')) db.exec("ALTER TABLE team_members ADD COLUMN discord_id TEXT NOT NULL DEFAULT ''");
// Remove old fake placeholder team members if present
db.prepare("DELETE FROM team_members WHERE discord_tag = 'Discord Ticket' OR (name = 'Nezron' AND discord_tag = '@nezron' AND discord_id = '')").run();
db.prepare("UPDATE products SET price_month = '49.000đ', price_year = '450.000đ', price_lifetime = '790.000đ' WHERE slug = 'zn-playpass' AND price_month = '199.000đ'").run();
db.prepare("UPDATE products SET price_month = '79.000đ', price_year = '750.000đ', price_lifetime = '1.290.000đ' WHERE slug = 'zn-anticheat' AND price_month = '299.000đ'").run();
db.prepare("UPDATE products SET price_month = '99.000đ', price_year = '990.000đ', price_lifetime = '1.690.000đ' WHERE slug = 'zn-fullpack' AND price_month = '399.000đ'").run();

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
    category: p.category || 'script',
    pricing_type: p.pricing_type || (p.category === 'security' ? 'subscription' : 'resource'),
    features: parseJsonArray(p.features),
    frameworks: parseJsonArray(p.frameworks),
    image_url: p.image_url || '',
    video_url: p.video_url || '',
  };
}

function listProducts(includeInactive = false) {
  const sql = includeInactive
    ? 'SELECT * FROM products ORDER BY id ASC'
    : 'SELECT * FROM products WHERE active = 1 ORDER BY id ASC';
  return db.prepare(sql).all().map(hydrateProduct);
}

function getProductById(id) {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id));
  return hydrateProduct(row);
}

function createProduct(payload, actor = 'admin') {
  const name = String(payload.name || '').trim();
  const description = String(payload.description || '').trim();
  if (!name) throw new Error('Vui lòng nhập tên sản phẩm.');
  if (!description) throw new Error('Vui lòng nhập mô tả sản phẩm.');

  let slug = slugify(payload.slug || name);
  const exists = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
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
  const category = String(payload.category || 'script').trim() || 'script';
  const ts = nowUnix();

  const res = db.prepare(`
    INSERT INTO products (slug, name, description, price_month, price_year, price_lifetime, features, frameworks, image_url, video_url, category, pricing_type, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(slug, name, description, priceMonth, priceYear, priceLifetime, JSON.stringify(features), JSON.stringify(frameworks), imageUrl, videoUrl, category, pricingType, ts);

  const created = getProductById(res.lastInsertRowid);
  addAudit(actor, 'products.create', { id: created.id, slug: created.slug, name: created.name });
  return created;
}

function updateProduct(id, payload, actor = 'admin') {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id));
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
  const category = payload.category !== undefined ? (String(payload.category).trim() || 'script') : (existing.category || 'script');
  const pricingType = payload.pricing_type !== undefined
    ? (payload.pricing_type === 'subscription' ? 'subscription' : 'resource')
    : (existing.pricing_type || 'resource');
  const active = payload.active !== undefined ? (payload.active ? 1 : 0) : existing.active;

  db.prepare(`
    UPDATE products
    SET name = ?, description = ?, price_month = ?, price_year = ?, price_lifetime = ?,
        features = ?, frameworks = ?, image_url = ?, video_url = ?, category = ?, pricing_type = ?, active = ?
    WHERE id = ?
  `).run(name, description, priceMonth, priceYear, priceLifetime, features, frameworks, imageUrl, videoUrl, category, pricingType, active, existing.id);

  const updated = getProductById(existing.id);
  addAudit(actor, 'products.update', { id: updated.id, slug: updated.slug, name: updated.name });
  return updated;
}

function deleteProduct(id, actor = 'admin') {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id));
  if (!existing) return { ok: false, error: 'Không tìm thấy sản phẩm.' };
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  addAudit(actor, 'products.delete', { id: existing.id, slug: existing.slug, name: existing.name });
  return { ok: true, message: `Đã xóa sản phẩm ${existing.name}` };
}

function listTeamMembers(includeInactive = false) {
  const sql = includeInactive
    ? 'SELECT * FROM team_members ORDER BY sort_order ASC, id ASC'
    : 'SELECT * FROM team_members WHERE active = 1 ORDER BY sort_order ASC, id ASC';
  return db.prepare(sql).all();
}

function createTeamMember(payload, actor = 'admin') {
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

  const res = db.prepare(`
    INSERT INTO team_members (name, role, role_color, specialty, avatar_url, discord_tag, discord_id, sort_order, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(name, role, roleColor, specialty, avatarUrl, discordTag, discordId, sortOrder);

  const created = db.prepare('SELECT * FROM team_members WHERE id = ?').get(res.lastInsertRowid);
  addAudit(actor, 'team.create', { id: created.id, name, role });
  return created;
}

function updateTeamMember(id, payload, actor = 'admin') {
  const existing = db.prepare('SELECT * FROM team_members WHERE id = ?').get(Number(id));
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

  db.prepare(`
    UPDATE team_members
    SET name = ?, role = ?, role_color = ?, specialty = ?, avatar_url = ?, discord_tag = ?, discord_id = ?, sort_order = ?, active = ?
    WHERE id = ?
  `).run(name, role, roleColor, specialty, avatarUrl, discordTag, discordId, sortOrder, active, existing.id);

  const updated = db.prepare('SELECT * FROM team_members WHERE id = ?').get(existing.id);
  addAudit(actor, 'team.update', { id: updated.id, name, role });
  return updated;
}

function deleteTeamMember(id, actor = 'admin') {
  const existing = db.prepare('SELECT * FROM team_members WHERE id = ?').get(Number(id));
  if (!existing) return { ok: false, error: 'Không tìm thấy thành viên.' };
  db.prepare('DELETE FROM team_members WHERE id = ?').run(existing.id);
  addAudit(actor, 'team.delete', { id: existing.id, name: existing.name });
  return { ok: true, message: `Đã xóa thành viên ${existing.name}` };
}

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(String(key));
  return row ? row.value : '';
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(String(key), String(value || '').trim());
}

const DISCORD_TARGET_KEYS = [
  'video_scripts',
  'announcement',
  'news',
  'dev-script',
  'dev-launcher',
  'dev-server',
  'des-map',
  'des-clothing',
  'decal',
  'weapon',
];

function getWebhookSettings() {
  const out = {
    video_scripts: getSetting('webhook_video_scripts') || (process.env.DISCORD_WEBHOOK_VIDEO_SCRIPTS || '').trim(),
    announcement: getSetting('webhook_announcement') || (process.env.DISCORD_WEBHOOK_ANNOUNCEMENT || '').trim(),
    news: getSetting('webhook_news') || (process.env.DISCORD_WEBHOOK_NEWS || '').trim(),
  };
  for (const k of DISCORD_TARGET_KEYS) {
    if (!(k in out)) {
      const envKey = `DISCORD_CHANNEL_${k.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
      out[k] = getSetting(`webhook_${k}`) || (process.env[envKey] || '').trim();
    }
  }
  return out;
}

function saveWebhookSettings(payload, actor = 'admin') {
  const summary = {};
  for (const k of DISCORD_TARGET_KEYS) {
    if (payload[k] !== undefined) {
      setSetting(`webhook_${k}`, payload[k]);
      summary[k] = !!String(payload[k] || '').trim();
    }
  }
  addAudit(actor, 'webhooks.update', summary);
  return getWebhookSettings();
}

function createLicenseKeys({ productSlug, plan, count = 1, ownerDiscordId = null, ownerName = null, serverName = null, note = '', createdBy = 'admin' }) {
  if (!['monthly', 'yearly', 'lifetime'].includes(plan)) {
    throw new Error('Gói không hợp lệ (chọn monthly, yearly hoặc lifetime).');
  }
  const qty = Math.max(1, Math.min(50, Number(count) || 1));
  const ts = nowUnix();
  const expiresAt = computeExpiresAt(plan, ts);
  const cleanServer = String(serverName || '').trim() || null;
  const ins = db.prepare(`
    INSERT INTO license_keys (key_code, product_slug, plan, status, owner_discord_id, owner_name, server_name, note, created_by, created_at, activated_at, expires_at)
    VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const created = [];
  for (let i = 0; i < qty; i++) {
    const code = generateKeyCode();
    const actAt = ownerDiscordId ? ts : null;
    ins.run(code, productSlug || 'zn-playpass', plan, ownerDiscordId || null, ownerName || null, cleanServer, note || '', createdBy, ts, actAt, expiresAt);
    created.push({ key_code: code, product_slug: productSlug || 'zn-playpass', plan, server_name: cleanServer, expires_at: expiresAt });
  }
  addAudit(createdBy, 'keys.create', { productSlug, plan, count: qty, ownerDiscordId, serverName: cleanServer });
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
    conds.push('(key_code LIKE ? OR owner_discord_id LIKE ? OR owner_name LIKE ? OR server_name LIKE ? OR bound_ip LIKE ? OR note LIKE ?)');
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q);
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
  const resolvedServerName = String(row.server_name || '').trim() || String(serverName || '').trim() || null;
  db.prepare('UPDATE license_keys SET bound_ip = COALESCE(bound_ip, ?), server_name = ?, activated_at = COALESCE(activated_at, ?), last_check_at = ? WHERE id = ?')
    .run(cleanIp || null, resolvedServerName, ts, ts, row.id);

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

function listAllServerNames() {
  const fromKeys = db.prepare("SELECT DISTINCT server_name AS name FROM license_keys WHERE server_name IS NOT NULL AND TRIM(server_name) != ''").all();
  const fromBans = db.prepare("SELECT DISTINCT source_server AS name FROM global_bans WHERE source_server IS NOT NULL AND TRIM(source_server) != ''").all();
  const set = new Set();
  for (const r of [...fromKeys, ...fromBans]) {
    if (r.name) set.add(String(r.name).trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function listGlobalBans(search = '', serverName = '') {
  const ts = nowUnix();
  db.prepare('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?').run(ts);
  const conds = [];
  const params = [];
  if (search) {
    const q = `%${search}%`;
    conds.push('(player_name LIKE ? OR ban_code LIKE ? OR license_id LIKE ? OR discord_id LIKE ? OR steam_id LIKE ? OR reason LIKE ? OR source_server LIKE ?)');
    params.push(q, q, q, q, q, q, q);
  }
  if (serverName) {
    conds.push('LOWER(TRIM(COALESCE(source_server, ""))) = LOWER(TRIM(?))');
    params.push(String(serverName));
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM global_bans ${where} ORDER BY active DESC, id DESC LIMIT 200`).all(...params);
}

function listUserServerBans(discordId, { search = '', serverName = '' } = {}) {
  const ts = nowUnix();
  db.prepare('UPDATE global_bans SET active = 0 WHERE active = 1 AND expires_at > 0 AND expires_at <= ?').run(ts);
  const userKeys = listUserKeys(discordId);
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
    conds.push('LOWER(TRIM(COALESCE(source_server, ""))) = LOWER(TRIM(?))');
    params.push(String(serverName));
  }
  if (search) {
    const q = `%${search}%`;
    conds.push('(player_name LIKE ? OR ban_code LIKE ? OR license_id LIKE ? OR discord_id LIKE ? OR steam_id LIKE ? OR reason LIKE ?)');
    params.push(q, q, q, q, q, q);
  }

  const bans = db.prepare(`SELECT * FROM global_bans WHERE ${conds.join(' AND ')} ORDER BY active DESC, id DESC LIMIT 200`).all(...params);
  return { bans, servers, keys: userKeys };
}

function updateKeyServerNameByCustomer(keyId, serverName, user) {
  const clean = String(serverName || '').trim();
  if (!clean || clean.length < 2 || clean.length > 64) {
    return { ok: false, error: 'Tên Server phải từ 2 đến 64 ký tự.' };
  }
  const row = db.prepare('SELECT * FROM license_keys WHERE id = ? AND owner_discord_id = ?').get(Number(keyId), user.id);
  if (!row) return { ok: false, error: 'Không tìm thấy key thuộc tài khoản của bạn.' };
  db.prepare('UPDATE license_keys SET server_name = ? WHERE id = ?').run(clean, row.id);
  addAudit(`${user.username} (${user.id})`, 'keys.set_server_name', { key_code: row.key_code, server_name: clean });
  return { ok: true, serverName: clean };
}

function createGlobalBan({ playerName, licenseId, discordId, steamId, reason, durationMinutes = 0, bannedBy = 'Admin', sourceServer = 'ZUNO STORE', licenseKey = null }) {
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
  const cleanServer = String(sourceServer || 'ZUNO STORE').trim();
  const cleanKey = licenseKey ? String(licenseKey).trim().toUpperCase() : null;

  db.prepare(`
    INSERT INTO global_bans (ban_code, player_name, license_id, discord_id, steam_id, reason, expires_at, active, banned_by, source_server, license_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(banCode, String(playerName || 'Unknown'), lic, dis, stm, String(reason || 'Global Ban ZUNO STUDIO'), expiresAt, String(bannedBy), cleanServer, cleanKey, ts);

  addAudit(bannedBy, 'global_ban.create', { banCode, playerName, licenseId: lic, discordId: dis, sourceServer: cleanServer, reason });
  return db.prepare('SELECT * FROM global_bans WHERE ban_code = ?').get(banCode);
}

function unbanByCustomer(banId, user) {
  const row = db.prepare('SELECT * FROM global_bans WHERE id = ?').get(Number(banId));
  if (!row) return { ok: false, error: 'Không tìm thấy bản ghi ban.' };
  const userKeys = listUserKeys(user.id);
  const ownedCodes = new Set(userKeys.map((k) => k.key_code));
  const ownedServers = new Set(userKeys.map((k) => String(k.server_name || '').trim().toLowerCase()).filter(Boolean));
  const matchKey = row.license_key && ownedCodes.has(row.license_key);
  const matchServer = row.source_server && ownedServers.has(String(row.source_server).trim().toLowerCase());
  if (!matchKey && !matchServer) {
    return { ok: false, error: 'Bạn chỉ có quyền gỡ ban thuộc Server của mình.' };
  }
  db.prepare('UPDATE global_bans SET active = 0 WHERE id = ?').run(row.id);
  addAudit(`${user.username} (${user.id})`, 'server_ban.remove', { ban_code: row.ban_code, source_server: row.source_server });
  return { ok: true, message: `Đã gỡ ban ${row.ban_code} của server ${row.source_server || ''}` };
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
    sourceServer: row.source_server || 'ZUNO STORE',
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
  checkGlobalBan,
  getOverview,
  addAudit,
};
