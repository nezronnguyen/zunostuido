const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const rawStore = require('./db');
const store = (rawStore && typeof rawStore.upsertUser === 'function')
  ? rawStore
  : (rawStore && rawStore.default ? rawStore.default : rawStore);

// Load .env cleanly without external dependencies
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 4000);
const BASE_URL = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
const DISCORD_CLIENT_ID = (process.env.DISCORD_CLIENT_ID || '').trim();
const DISCORD_CLIENT_SECRET = (process.env.DISCORD_CLIENT_SECRET || '').trim();
const DISCORD_BOT_TOKEN = (process.env.DISCORD_BOT_TOKEN || '').trim();
const DISCORD_GUILD_ID = (process.env.DISCORD_GUILD_ID || '1577378059554791484').trim();
const DISCORD_TEAM_ROLE_ID = (process.env.DISCORD_TEAM_ROLE_ID || '1580239102601597060').trim();
const DISCORD_ROLE_CONFIG = [
  { id: '1580239953101594806', fallbackName: 'Dev', color: 'sky', specialty: 'Dev Script FiveM • Server • Launcher', priority: 1 },
  { id: '1580239987130241105', fallbackName: 'Designer', color: 'purple', specialty: 'Design Map MLO • Clothing • Decal Xe • Vũ Khí', priority: 2 },
  { id: '1580240014875430932', fallbackName: 'Support', color: 'green', specialty: 'Hỗ trợ Ticket & Chăm sóc khách hàng', priority: 3 },
];
const ALL_TEAM_ROLE_IDS = new Set([DISCORD_TEAM_ROLE_ID, ...DISCORD_ROLE_CONFIG.map((r) => r.id)].filter(Boolean));
const DISCORD_INVITE = (process.env.DISCORD_INVITE || 'https://discord.gg/Bfd8FbmWSB').trim();
const DISCORD_TICKET_URL = (process.env.DISCORD_TICKET_URL || 'https://discord.com/channels/1577378059554791484/1577495515711414394').trim();
const DISCORD_PING_ROLE_ID = (process.env.DISCORD_PING_ROLE_ID || '1577491854008524960').trim();
const SESSION_SECRET = (process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex')).trim();
const INTERNAL_API_KEY = (process.env.INTERNAL_API_KEY || '').trim();
const DISCORD_WEBHOOK_GLOBAL_BANS = (process.env.DISCORD_WEBHOOK_GLOBAL_BANS || '').trim();
const ADMIN_IDS = new Set(
  (process.env.ADMIN_DISCORD_IDS || '1558173249626570825')
    .split(/[,\s]+/)
    .filter(Boolean)
);
ADMIN_IDS.add('1558173249626570825');

const PUBLIC_DIR = path.join(__dirname, 'public');
const IS_HTTPS = BASE_URL.startsWith('https://');
const COOKIE_FLAGS = `HttpOnly; SameSite=Lax; Path=/${IS_HTTPS ? '; Secure' : ''}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function signPayload(obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || (data.exp && data.exp < Date.now())) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function getSession(req) {
  const raw = parseCookies(req).zuno_store_session;
  const data = verifyPayload(raw);
  if (!data || !data.user) return null;
  const user = {
    ...data.user,
    role: ADMIN_IDS.has(String(data.user.id)) ? 'admin' : 'customer',
  };
  return { user };
}

function createSessionCookie(user) {
  const ttlSec = 86400 * 7;
  const token = signPayload({ user, exp: Date.now() + ttlSec * 1000 });
  return `zuno_store_session=${token}; ${COOKIE_FLAGS}; Max-Age=${ttlSec}`;
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(html);
}

function sendRedirect(res, location, setCookie) {
  const headers = { Location: location };
  if (setCookie) headers['Set-Cookie'] = setCookie;
  res.writeHead(302, headers);
  res.end('');
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    try { return Promise.resolve(req.body ? JSON.parse(req.body) : {}); } catch { return Promise.reject(new Error('JSON không hợp lệ')); }
  }
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 512) {
        req.destroy();
        reject(new Error('Payload quá lớn'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('JSON không hợp lệ')); }
    });
    req.on('error', reject);
  });
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  const raw = xff ? String(xff).split(',')[0].trim() : (req.socket.remoteAddress || '');
  return raw.replace(/^::ffff:/, '');
}

function renderErrorHtml(title, msg, hint = '') {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
  <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at top,#0f2144,#060b16 70%);color:#f0f6ff;font-family:system-ui,sans-serif}
  .card{max-width:460px;padding:30px;border-radius:16px;background:rgba(11,21,40,.92);border:1px solid rgba(56,189,248,.35);text-align:center}
  h2{color:#38bdf8;margin:0 0 10px}p{color:#cbd5e1;line-height:1.5}code{display:block;margin:10px 0;padding:8px;border-radius:8px;background:#060b16;color:#7dd3fc;font-size:12px}
  a{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:10px;background:linear-gradient(90deg,#0052ff,#00a8ff);color:#fff;text-decoration:none;font-weight:600}</style>
  </head><body><div class="card"><h2>${title}</h2><p>${msg}</p>${hint ? `<code>${hint}</code>` : ''}<a href="/">Về trang chủ ZUNO STORE</a></div></body></html>`;
}

let DiscordTeamCache = { ts: 0, members: null, error: null };

function intToHexColor(num) {
  if (!num || Number(num) === 0) return '';
  return `#${Number(num).toString(16).padStart(6, '0')}`;
}

async function fetchDiscordTeamMembers(force = false) {
  if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID || !DISCORD_TEAM_ROLE_ID) {
    return { ok: false, configured: false, members: [] };
  }
  if (!force && DiscordTeamCache.members && (Date.now() - DiscordTeamCache.ts) < 120000) {
    return { ok: true, configured: true, members: DiscordTeamCache.members, cached: true };
  }
  try {
    const headers = { Authorization: `Bot ${DISCORD_BOT_TOKEN}` };
    const [rolesResp, membersResp] = await Promise.all([
      fetch(`https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/roles`, { headers }),
      fetch(`https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members?limit=1000`, { headers }),
    ]);
    if (!rolesResp.ok || !membersResp.ok) {
      const code = !rolesResp.ok ? rolesResp.status : membersResp.status;
      const errMsg = `Discord API trả mã ${code} (kiểm tra Bot Token, Guild ID và bật Server Members Intent).`;
      DiscordTeamCache = { ts: Date.now(), members: null, error: errMsg };
      return { ok: false, configured: true, error: errMsg, members: [] };
    }
    const roles = await rolesResp.json();
    const rawMembers = await membersResp.json();
    const roleMap = new Map(roles.map((r) => [String(r.id), r]));

    const teamMembers = rawMembers
      .filter((m) => m && m.user && !m.user.bot && Array.isArray(m.roles) && m.roles.some((rid) => ALL_TEAM_ROLE_IDS.has(String(rid))))
      .map((m) => {
        const u = m.user;
        const memberRoleSet = new Set(m.roles.map(String));
        const matchedDeptRoles = DISCORD_ROLE_CONFIG
          .filter((cfg) => memberRoleSet.has(cfg.id))
          .sort((a, b) => a.priority - b.priority);

        const memberRoles = m.roles
          .map((rid) => roleMap.get(String(rid)))
          .filter((r) => r && r.id !== DISCORD_GUILD_ID)
          .sort((a, b) => (b.position || 0) - (a.position || 0));

        const primaryDept = matchedDeptRoles[0] || null;
        const primaryDiscordRole = primaryDept
          ? (roleMap.get(primaryDept.id) || { name: primaryDept.fallbackName, color: 0, position: 0 })
          : (memberRoles[0] || roleMap.get(DISCORD_TEAM_ROLE_ID) || { name: 'ZUNO Team', color: 0, position: 0 });

        const coloredRole = (primaryDiscordRole.color && primaryDiscordRole.color !== 0)
          ? primaryDiscordRole
          : (memberRoles.find((r) => r.color && r.color !== 0) || primaryDiscordRole);

        const extraBadges = matchedDeptRoles.slice(1).map((cfg) => (roleMap.get(cfg.id)?.name || cfg.fallbackName));
        const specialtyText = primaryDept
          ? (extraBadges.length ? `${extraBadges.join(' • ')} • ${primaryDept.specialty}` : primaryDept.specialty)
          : (memberRoles.filter((r) => r.id !== primaryDiscordRole.id && r.id !== DISCORD_TEAM_ROLE_ID).slice(0, 3).map((r) => r.name).join(' • ') || 'Thành viên chính thức ZUNO STUDIO');

        let avatarUrl = '';
        if (m.avatar) {
          avatarUrl = `https://cdn.discordapp.com/guilds/${DISCORD_GUILD_ID}/users/${u.id}/avatars/${m.avatar}.${m.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`;
        } else if (u.avatar) {
          avatarUrl = `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`;
        } else {
          avatarUrl = 'https://cdn.discordapp.com/embed/avatars/0.png';
        }

        const topPosition = memberRoles[0]?.position || 0;
        const deptPriority = primaryDept ? primaryDept.priority : 9;

        return {
          id: `discord-${u.id}`,
          discord_id: String(u.id),
          name: m.nick || u.global_name || u.username,
          discord_tag: `@${u.username}`,
          role: primaryDiscordRole.name,
          role_color: primaryDept ? primaryDept.color : 'gold',
          role_hex: intToHexColor(coloredRole.color),
          specialty: specialtyText,
          avatar_url: avatarUrl,
          sort_order: deptPriority * 1000 - topPosition,
          from_discord: true,
        };
      })
      .sort((a, b) => a.sort_order - b.sort_order);

    DiscordTeamCache = { ts: Date.now(), members: teamMembers, error: null };
    return { ok: true, configured: true, members: teamMembers };
  } catch (err) {
    return { ok: false, configured: true, error: err.message, members: [] };
  }
}

function isValidHttpUrl(str) {
  try {
    const u = new URL(String(str || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function postProductToDiscord(product, channels = [], customNote = '', customTarget = '', partnerMeta = {}, fallbackWebhooks = null) {
  const savedWebhooks = await store.getWebhookSettings();
  const webhooks = { ...(fallbackWebhooks && typeof fallbackWebhooks === 'object' ? fallbackWebhooks : {}) };
  for (const [k, v] of Object.entries(savedWebhooks)) {
    if (String(v || '').trim()) webhooks[k] = v;
  }
  const rawList = Array.isArray(channels) ? [...channels] : [];
  const results = [];

  const targets = [];
  const seen = new Set();

  const pushTarget = (label, rawVal, isForumHint = false) => {
    const val = String(rawVal || '').trim();
    if (!val) {
      results.push({ channel: label, ok: false, error: 'Chưa cấu hình Channel ID hoặc Webhook URL cho kênh này.' });
      return;
    }
    if (seen.has(val)) return;
    seen.add(val);
    targets.push({ label, target: val, isForumHint });
  };

  if (customTarget && String(customTarget).trim()) {
    pushTarget('Kênh chỉ định', customTarget, true);
  }

  for (const ch of rawList) {
    if (ch === 'auto_category') {
      const catKey = product.category || 'dev-script';
      pushTarget(`Mục ${catKey}`, webhooks[catKey] || webhooks.video_scripts || '', true);
    } else {
      const isForumChannel = ch !== 'announcement' && ch !== 'news';
      pushTarget(ch, webhooks[ch] || '', isForumChannel);
    }
  }

  if (!targets.length) return results;

  const CORNER_TAGS = {
    security: 'SECURITY',
    'dev-script': 'SCRIPTS',
    'dev-launcher': 'LAUNCHER',
    'dev-server': 'SERVER',
    partner: 'PARTNER',
    'des-map': 'MAP / MLO',
    'des-clothing': 'CLOTHES',
    decal: 'DECAL',
    weapon: 'WEAPONS',
    dev: 'DEV',
    des: 'DES',
  };

  const tagLabel = (product.badge_label && String(product.badge_label).trim())
    ? String(product.badge_label).trim().toUpperCase()
    : (CORNER_TAGS[product.category] || 'RESOURCE');

  const rawPrice = product.pricing_type === 'subscription'
    ? `${product.price_month || ''}/tháng`
    : String(product.price_lifetime || '').trim();
  const isFree = rawPrice.toUpperCase() === 'FREE';
  const priceBtnSuffix = isFree ? 'Free' : (rawPrice || 'Ticket');
  const accentColor = isFree ? 0x22c55e : 0x0095ff;
  const dotEmoji = isFree ? '🟢' : '🔵';

  const rolePing = DISCORD_PING_ROLE_ID ? `<@&${DISCORD_PING_ROLE_ID}>` : '';
  const allowedMentions = DISCORD_PING_ROLE_ID
    ? { roles: [DISCORD_PING_ROLE_ID], parse: ['users'] }
    : { parse: ['users'] };

  const headerLines = [
    `## ZUNO STUDIO`,
    ...(rolePing ? [`🔔 ${rolePing}`] : []),
    `${dotEmoji} **${product.name}**`,
  ];
  if (customNote && String(customNote).trim()) {
    headerLines.push(String(customNote).trim());
  } else if (product.description) {
    headerLines.push(String(product.description).slice(0, 260));
  }
  const metaBits = [`\`${tagLabel}\``];
  if (product.frameworks && product.frameworks.length) metaBits.push(product.frameworks.slice(0, 3).join(' • '));
  if (product.pricing_type === 'subscription') {
    metaBits.push(`Tháng: **${product.price_month}** • Năm: **${product.price_year}** • LT: **${product.price_lifetime}**`);
  } else if (rawPrice && !isFree) {
    metaBits.push(`Giá: **${rawPrice}**`);
  }
  headerLines.push(`⚡ ${metaBits.join(' • ')}`);

  const resourceWebUrl = `${BASE_URL}/?resource=${encodeURIComponent(product.slug || product.id)}`;

  // Action Row Link Buttons (matching the screenshot: Website/Price + Watch Demo on Website + Discord Ticket)
  const linkButtons = [
    {
      type: 2,
      style: 5,
      label: isFree ? 'Xem trên Website • Free' : `Mua ngay • ${priceBtnSuffix}`.slice(0, 80),
      emoji: { name: isFree ? '🌐' : '🛒' },
      url: resourceWebUrl,
    },
  ];
  if (product.video_url && isValidHttpUrl(product.video_url)) {
    linkButtons.push({
      type: 2,
      style: 5,
      label: 'Xem Demo',
      emoji: { name: '▶️' },
      url: resourceWebUrl,
    });
  }
  const ticketTargetUrl = isValidHttpUrl(DISCORD_TICKET_URL) ? DISCORD_TICKET_URL : DISCORD_INVITE;
  if (ticketTargetUrl && isValidHttpUrl(ticketTargetUrl)) {
    linkButtons.push({
      type: 2,
      style: 5,
      label: 'Discord Ticket',
      emoji: { name: '🎫' },
      url: ticketTargetUrl,
    });
  }

  // Discord Components V2 Container (flags: 32768) — matches the exact screenshot layout!
  const containerChildren = [
    { type: 10, content: headerLines.join('\n') },
    { type: 1, components: linkButtons },
  ];
  if (product.image_url && isValidHttpUrl(product.image_url)) {
    containerChildren.push({
      type: 12,
      items: [{ media: { url: product.image_url } }],
    });
  }
  containerChildren.push({
    type: 10,
    content: '☑️ *ZUNO STUDIO • Official FiveM Store*',
  });

  const v2Payload = {
    flags: 32768,
    allowed_mentions: allowedMentions,
    components: [
      {
        type: 17,
        accent_color: accentColor,
        components: containerChildren,
      },
    ],
  };

  // Clean fallback Embed (for standard user-created Webhooks that don't allow Components V2)
  const fallbackLinks = [`[🛒 ${isFree ? 'Xem trên Website • Free' : `Mua ngay • ${priceBtnSuffix}`}](${resourceWebUrl})`];
  if (product.video_url && isValidHttpUrl(product.video_url)) {
    fallbackLinks.push(`[▶️ Xem Demo trên Website](${resourceWebUrl})`);
  }
  if (ticketTargetUrl && isValidHttpUrl(ticketTargetUrl)) {
    fallbackLinks.push(`[🎫 Discord Ticket](${ticketTargetUrl})`);
  }
  const fallbackEmbed = {
    title: `ZUNO STUDIO`,
    url: resourceWebUrl,
    description: `${headerLines.slice(1).join('\n')}\n\n${fallbackLinks.join('  •  ')}`.slice(0, 4000),
    color: accentColor,
    footer: { text: '☑️ ZUNO STUDIO • Official FiveM Store' },
    timestamp: new Date().toISOString(),
  };
  if (product.image_url && isValidHttpUrl(product.image_url)) {
    fallbackEmbed.image = { url: product.image_url };
  }

  const isPartnerServer = product.category === 'dev-server' || product.category === 'partner';

  // Partner Server template (when category === 'dev-server') — matches the MILO TOWN / DTEAM PARTNER layout
  let partnerEmbed = null;
  let partnerButtons = null;
  if (isPartnerServer) {
    const inviteUrl = isValidHttpUrl(partnerMeta.discordInvite)
      ? String(partnerMeta.discordInvite).trim()
      : (isValidHttpUrl(product.video_url) ? product.video_url : DISCORD_INVITE);
    const openText = String(partnerMeta.openInfo || '').trim() || 'Tham gia Discord để biết thông tin chi tiết';
    const formatMention = (raw) => {
      const s = String(raw || '').trim();
      if (!s) return '';
      if (/^<@!?\d+>$/.test(s)) return s;
      if (/^\d{17,22}$/.test(s)) return `<@${s}>`;
      return s;
    };
    const ownerMention = formatMention(partnerMeta.ownerId);
    const devMention = formatMention(partnerMeta.devId || '1558173249626570825');

    const topBullets = [];
    if (product.description) {
      for (const line of String(product.description).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
        topBullets.push(`• ${line.replace(/^•\s*/, '')}`);
      }
    }
    for (const f of (product.features || [])) {
      const clean = String(f || '').trim().replace(/^•\s*/, '');
      if (clean) topBullets.push(`• ${clean}`);
    }
    if (!topBullets.length) {
      topBullets.push('• Hỗ trợ 24/7');
    }

    const infoBullets = [
      `• **OPEN:** ${openText}`,
    ];
    if (ownerMention) infoBullets.push(`• **OWNER:** ${ownerMention}`);
    if (devMention) infoBullets.push(`• **DEV:** ${devMention}`);
    infoBullets.push(
      customNote && String(customNote).trim()
        ? `• ${String(customNote).trim()}`
        : '• Đây là Partner và không phải máy chủ thuộc **ZUNO STUDIO DEVELOPMENT**'
    );

    partnerEmbed = {
      title: String(product.name || 'ZUNO PARTNER SERVER').toUpperCase(),
      url: inviteUrl,
      description: `${topBullets.join('\n')}\n\n${infoBullets.join('\n')}`.slice(0, 4000),
      color: 0xf59e0b,
      footer: {
        text: 'ZUNO STUDIO DEVELOPMENT',
        icon_url: `${BASE_URL}/assets/badge.png`,
      },
    };
    if (product.image_url && isValidHttpUrl(product.image_url)) {
      partnerEmbed.image = { url: product.image_url };
    }
    partnerButtons = [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: 'THAM GIA DISCORD',
            emoji: { name: '💬' },
            url: inviteUrl,
          },
        ],
      },
    ];
  }

  for (const item of targets) {
    const isChannelId = /^\d{17,22}$/.test(item.target);
    try {
      if (isChannelId) {
        if (!DISCORD_BOT_TOKEN) {
          results.push({ channel: item.label, ok: false, error: 'Cần cấu hình DISCORD_BOT_TOKEN để gửi bằng Channel ID (hoặc dùng Webhook URL).' });
          continue;
        }
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
        };

        const primaryBotPayload = isPartnerServer
          ? { content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [partnerEmbed], components: partnerButtons }
          : v2Payload;
        const fallbackBotPayload = isPartnerServer
          ? { content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [partnerEmbed] }
          : { content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [fallbackEmbed], components: [{ type: 1, components: linkButtons }] };
        const threadTitle = String(product.name || 'ZUNO Resource').slice(0, 100);

        const sendForumPost = async () => {
          let r = await fetch(`https://discord.com/api/v10/channels/${item.target}/threads`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ name: threadTitle, message: primaryBotPayload }),
          });
          if (!r.ok) {
            r = await fetch(`https://discord.com/api/v10/channels/${item.target}/threads`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ name: threadTitle, message: fallbackBotPayload }),
            });
          }
          return r;
        };

        const sendTextMsg = async () => {
          let r = await fetch(`https://discord.com/api/v10/channels/${item.target}/messages`, {
            method: 'POST',
            headers,
            body: JSON.stringify(primaryBotPayload),
          });
          if (!r.ok && r.status === 400) {
            const txt = await r.clone().text().catch(() => '');
            if (txt.includes('50008') || txt.includes('220001') || txt.toLowerCase().includes('non-text') || txt.toLowerCase().includes('forum')) {
              return sendForumPost();
            }
            r = await fetch(`https://discord.com/api/v10/channels/${item.target}/messages`, {
              method: 'POST',
              headers,
              body: JSON.stringify(fallbackBotPayload),
            });
          }
          return r;
        };

        let resp = item.isForumHint ? await sendForumPost() : await sendTextMsg();
        if (!resp.ok && item.isForumHint) {
          // If user pasted a Text channel ID into a Forum-hint slot, fall back to regular text message
          const tErr = await resp.clone().text().catch(() => '');
          if (resp.status === 400 && !tErr.includes('50008')) {
            const textRetry = await sendTextMsg();
            if (textRetry.ok) resp = textRetry;
          }
        }
        if (resp.ok) {
          results.push({ channel: item.label, ok: true });
        } else {
          const errText = await resp.text().catch(() => '');
          results.push({ channel: item.label, ok: false, error: `Discord Channel trả mã ${resp.status}: ${errText.slice(0, 140)}` });
        }
      } else if (isValidHttpUrl(item.target)) {
        const sep = item.target.includes('?') ? '&' : '?';
        const threadTitle = String(product.name || 'ZUNO Resource').slice(0, 100);
        const buildWh = (useV2, withThread) => {
          const obj = useV2
            ? (isPartnerServer
              ? { username: 'ZUNO PARTNER', avatar_url: `${BASE_URL}/assets/badge.png`, content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [partnerEmbed], components: partnerButtons }
              : { username: 'ZUNO STUDIO', ...v2Payload })
            : (isPartnerServer
              ? { username: 'ZUNO PARTNER', avatar_url: `${BASE_URL}/assets/badge.png`, content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [partnerEmbed] }
              : { username: 'ZUNO STUDIO', content: rolePing || undefined, allowed_mentions: allowedMentions, embeds: [fallbackEmbed] });
          if (withThread) obj.thread_name = threadTitle;
          return obj;
        };

        let resp = await fetch(`${item.target}${sep}wait=true&with_components=true`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildWh(true, item.isForumHint)),
        });
        if (!resp.ok) {
          // Try Embed with thread_name (for Forum user-created webhook)
          resp = await fetch(`${item.target}${sep}wait=true`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildWh(false, item.isForumHint)),
          });
        }
        if (!resp.ok && item.isForumHint) {
          // If webhook actually points to a Text channel, retry without thread_name
          resp = await fetch(`${item.target}${sep}wait=true`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildWh(false, false)),
          });
        }
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          results.push({ channel: item.label, ok: false, error: `Discord Webhook trả mã ${resp.status}: ${errText.slice(0, 140)}` });
        } else {
          results.push({ channel: item.label, ok: true });
        }
      } else {
        results.push({ channel: item.label, ok: false, error: 'Định dạng không hợp lệ (nhập Channel ID số hoặc Webhook URL https://...).' });
      }
    } catch (e) {
      results.push({ channel: item.label, ok: false, error: e.message || 'Lỗi kết nối Discord' });
    }
  }
  return results;
}

async function authorizeFiveMServer(req, body) {
  const headerKey = String(req.headers['x-api-key'] || '').trim();
  if (INTERNAL_API_KEY && headerKey && headerKey === INTERNAL_API_KEY) {
    return { ok: true, serverName: body.serverName || 'Internal Server' };
  }
  const licenseKey = String(body.licenseKey || req.headers['x-license-key'] || '').trim();
  if (!licenseKey) return { ok: false, error: 'Thiếu License Key xác thực.' };
  const check = await store.verifyLicenseKey({
    keyCode: licenseKey,
    productSlug: body.product || null,
    serverIp: body.serverIp || getClientIp(req),
    serverName: body.serverName || '',
  });
  if (!check.valid) return { ok: false, error: check.reason };
  return {
    ok: true,
    license: check,
    licenseKey: check.keyCode || licenseKey,
    serverName: check.serverName || body.serverName || check.boundIp || 'FiveM Server',
  };
}

async function handleRequest(req, res) {
  try {
    const parsed = new URL(req.url || '/', BASE_URL);
    const rewrittenPath = parsed.searchParams.get('__path');
    const pathname = rewrittenPath ? (rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`) : parsed.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // Discord OAuth2 Login
    if (method === 'GET' && pathname === '/auth/login') {
      if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) {
        return sendHtml(res, 503, renderErrorHtml(
          'Chưa cấu hình Discord OAuth2',
          'Vui lòng điền DISCORD_CLIENT_ID và DISCORD_CLIENT_SECRET trong file .env rồi khởi động lại.',
          `Redirect URI cần thêm trên Discord Portal: ${BASE_URL}/auth/callback`
        ));
      }
      const state = crypto.randomBytes(16).toString('hex');
      const stateToken = signPayload({ state, exp: Date.now() + 300000 });
      const redirectUri = `${BASE_URL}/auth/callback`;
      const url = `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(DISCORD_CLIENT_ID)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=identify&state=${state}`;
      return sendRedirect(res, url, `zuno_oauth_state=${stateToken}; ${COOKIE_FLAGS}; Max-Age=300`);
    }

    if (method === 'GET' && pathname === '/auth/callback') {
      const code = parsed.searchParams.get('code');
      const state = parsed.searchParams.get('state');
      const cookieData = verifyPayload(parseCookies(req).zuno_oauth_state);
      if (!code || !state || !cookieData || cookieData.state !== state) {
        return sendHtml(res, 400, renderErrorHtml('Phiên đăng nhập hết hạn', 'Vui lòng thử đăng nhập Discord lại.'));
      }

      const form = new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${BASE_URL}/auth/callback`,
      });
      const tokenResp = await fetch('https://discord.com/api/v10/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      if (!tokenResp.ok) {
        return sendHtml(res, 502, renderErrorHtml('Lỗi xác thực Discord', `Discord API trả về mã ${tokenResp.status}. Kiểm tra Client Secret và Redirect URI.`, `${BASE_URL}/auth/callback`));
      }
      const tokenData = await tokenResp.json();
      const userResp = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userResp.ok) {
        return sendHtml(res, 502, renderErrorHtml('Lỗi lấy thông tin Discord', 'Không thể đọc hồ sơ tài khoản Discord.'));
      }
      const dUser = await userResp.json();
      const avatar = dUser.avatar
        ? `https://cdn.discordapp.com/avatars/${dUser.id}/${dUser.avatar}.${dUser.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
        : 'https://cdn.discordapp.com/embed/avatars/0.png';
      const user = {
        id: String(dUser.id),
        username: dUser.global_name || dUser.username || `User#${dUser.id}`,
        tag: dUser.username || String(dUser.id),
        avatar,
        role: ADMIN_IDS.has(String(dUser.id)) ? 'admin' : 'customer',
      };
      await store.upsertUser(user);
      await store.addAudit(`${user.username} (${user.id})`, 'auth.login', { role: user.role });
      return sendRedirect(res, '/', [
        createSessionCookie(user),
        `zuno_oauth_state=; ${COOKIE_FLAGS}; Max-Age=0`,
      ]);
    }

    if (method === 'POST' && pathname === '/auth/logout') {
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': `zuno_store_session=; ${COOKIE_FLAGS}; Max-Age=0` });
    }

    // Public endpoints
    if (method === 'GET' && pathname === '/api/me') {
      const sess = getSession(req);
      return sendJson(res, 200, {
        authenticated: !!sess,
        user: sess ? sess.user : null,
        oauthConfigured: !!(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET),
        redirectUri: `${BASE_URL}/auth/callback`,
        discordInvite: DISCORD_INVITE,
        discordTicketUrl: DISCORD_TICKET_URL,
        dbEngine: store.dbEngine || 'sqlite',
      });
    }

    if (method === 'GET' && pathname === '/api/products') {
      return sendJson(res, 200, { ok: true, products: await store.listProducts() });
    }

    if (method === 'GET' && pathname === '/api/team') {
      const synced = await fetchDiscordTeamMembers();
      if (synced.ok && synced.members.length > 0) {
        return sendJson(res, 200, {
          ok: true,
          source: 'discord',
          teamRoleId: DISCORD_TEAM_ROLE_ID,
          members: synced.members,
        });
      }
      return sendJson(res, 200, {
        ok: true,
        source: 'manual',
        teamRoleId: DISCORD_TEAM_ROLE_ID,
        discordConfigured: synced.configured,
        discordError: synced.error || null,
        members: await store.listTeamMembers(),
      });
    }

    // FiveM Server Integration API (License Key & Global PlayPass Ban)
    if (method === 'POST' && pathname === '/api/v1/license/verify') {
      const body = await readJsonBody(req);
      const result = await store.verifyLicenseKey({
        keyCode: body.licenseKey,
        productSlug: body.product,
        serverIp: body.serverIp || getClientIp(req),
        serverName: body.serverName || '',
      });
      return sendJson(res, result.valid ? 200 : 403, result);
    }

    if (method === 'POST' && pathname === '/api/v1/bans/check') {
      const body = await readJsonBody(req);
      const auth = await authorizeFiveMServer(req, body);
      if (!auth.ok) return sendJson(res, 403, { ok: false, error: auth.error });
      const ban = await store.checkGlobalBan({ license: body.license, discord: body.discord, steam: body.steam, ip: body.ip });
      return sendJson(res, 200, { ok: true, ...ban });
    }

    if (method === 'POST' && pathname === '/api/v1/bans/report') {
      const body = await readJsonBody(req);
      const auth = await authorizeFiveMServer(req, body);
      if (!auth.ok) return sendJson(res, 403, { ok: false, error: auth.error });
      const created = await store.createGlobalBan({
        playerName: body.playerName,
        licenseId: body.license,
        discordId: body.discord,
        steamId: body.steam,
        ipAddress: body.ip || null,
        reason: body.reason || 'Global Ban từ Server FiveM',
        durationMinutes: 0,
        bannedBy: body.bannedBy || auth.serverName,
        sourceServer: auth.serverName,
        licenseKey: auth.licenseKey || null,
      });
      if (DISCORD_WEBHOOK_GLOBAL_BANS && isValidHttpUrl(DISCORD_WEBHOOK_GLOBAL_BANS)) {
        fetch(DISCORD_WEBHOOK_GLOBAL_BANS, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'ZUNO STORE | Global Ban Network',
            embeds: [{
              title: `🌍 GLOBAL BAN MỚI — ${created.ban_code}`,
              color: 0xef4444,
              fields: [
                { name: 'Người chơi', value: String(created.player_name || 'Unknown'), inline: true },
                { name: 'Server phát hiện', value: String(created.source_server || 'Unknown'), inline: true },
                { name: 'License Key', value: `\`${created.license_key || 'INTERNAL'}\``, inline: true },
                { name: 'Lý do', value: `\`\`\`${String(created.reason || 'Cheat')}\`\`\``, inline: false },
                { name: 'License', value: `\`${created.license_id || 'N/A'}\``, inline: false },
                { name: 'Discord', value: `\`${created.discord_id || 'N/A'}\``, inline: true },
                { name: 'Steam', value: `\`${created.steam_id || 'N/A'}\``, inline: true },
                { name: 'IP', value: `\`${created.ip_address || 'N/A'}\``, inline: true },
              ],
              footer: { text: 'ZUNO STUDIO • Global Ban Network (Chặn toàn bộ server dùng key ZUNO)' },
              timestamp: new Date().toISOString(),
            }],
          }),
        }).catch(() => {});
      }
      return sendJson(res, 200, { ok: true, ban: created });
    }

    if (method === 'POST' && pathname === '/api/v1/bans/unban') {
      const body = await readJsonBody(req);
      const auth = await authorizeFiveMServer(req, body);
      if (!auth.ok) return sendJson(res, 403, { ok: false, error: auth.error });
      const r = await store.unbanByServer(
        { banCode: body.banCode, license: body.license, discord: body.discord, steam: body.steam },
        { licenseKey: auth.licenseKey || null, serverName: auth.serverName }
      );
      return sendJson(res, r.ok ? 200 : 400, r);
    }

    // Customer endpoints
    if (pathname.startsWith('/api/my/')) {
      const sess = getSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: 'Bạn cần đăng nhập bằng Discord.' });
      if (method === 'GET' && pathname === '/api/my/keys') {
        return sendJson(res, 200, { ok: true, keys: await store.listUserKeys(sess.user.id) });
      }
      if (method === 'POST' && pathname === '/api/my/redeem') {
        const body = await readJsonBody(req);
        const r = await store.redeemKeyForUser(body.keyCode, sess.user);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'POST' && pathname === '/api/my/reset-ip') {
        const body = await readJsonBody(req);
        const r = await store.resetKeyIpByCustomer(body.id, sess.user);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'POST' && pathname === '/api/my/server-name') {
        const body = await readJsonBody(req);
        const r = await store.updateKeyServerNameByCustomer(body.id, body.serverName, sess.user);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'GET' && pathname === '/api/my/bans') {
        const data = await store.listUserServerBans(sess.user.id, {
          search: parsed.searchParams.get('search') || '',
          serverName: parsed.searchParams.get('server') || '',
        });
        return sendJson(res, 200, { ok: true, ...data });
      }
      if (method === 'POST' && pathname === '/api/my/bans/unban') {
        const body = await readJsonBody(req);
        const r = await store.unbanByCustomer(body.id, sess.user);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
    }

    // Admin endpoints
    if (pathname.startsWith('/api/admin/')) {
      const sess = getSession(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJson(res, 403, { ok: false, error: 'Chỉ quản trị viên ZUNO STORE mới có quyền truy cập.' });
      }
      const actor = `${sess.user.username} (${sess.user.id})`;
      if (method === 'GET' && pathname === '/api/admin/overview') {
        return sendJson(res, 200, { ok: true, ...(await store.getOverview()) });
      }
      if (method === 'GET' && pathname === '/api/admin/keys') {
        const keys = await store.listKeys({
          search: parsed.searchParams.get('search') || '',
          plan: parsed.searchParams.get('plan') || '',
          status: parsed.searchParams.get('status') || '',
        });
        return sendJson(res, 200, { ok: true, keys });
      }
      if (method === 'POST' && pathname === '/api/admin/keys/create') {
        const body = await readJsonBody(req);
        const created = await store.createLicenseKeys({
          productSlug: body.productSlug,
          plan: body.plan,
          count: body.count,
          ownerDiscordId: body.ownerDiscordId || null,
          ownerName: body.ownerName || null,
          serverName: body.serverName || null,
          note: body.note || '',
          createdBy: actor,
        });
        return sendJson(res, 200, { ok: true, created });
      }
      if (method === 'POST' && pathname === '/api/admin/keys/action') {
        const body = await readJsonBody(req);
        const r = await store.adminKeyAction(body.action, body, actor);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'GET' && pathname === '/api/admin/bans') {
        const [bans, servers] = await Promise.all([
          store.listGlobalBans(
            parsed.searchParams.get('search') || '',
            parsed.searchParams.get('server') || ''
          ),
          store.listAllServerNames(),
        ]);
        return sendJson(res, 200, { ok: true, bans, servers });
      }
      if (method === 'POST' && pathname === '/api/admin/bans/create') {
        const body = await readJsonBody(req);
        const ban = await store.createGlobalBan({
          playerName: body.playerName,
          licenseId: body.licenseId,
          discordId: body.discordId,
          steamId: body.steamId,
          reason: body.reason,
          durationMinutes: body.durationMinutes,
          bannedBy: actor,
          sourceServer: String(body.sourceServer || '').trim() || 'ZUNO STORE WEB',
          licenseKey: body.licenseKey || null,
        });
        return sendJson(res, 200, { ok: true, ban });
      }
      if (method === 'POST' && pathname === '/api/admin/bans/unban') {
        const body = await readJsonBody(req);
        const r = await store.unbanGlobal(body.id, actor);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'GET' && pathname === '/api/admin/products') {
        const [products, webhooks] = await Promise.all([
          store.listProducts(true),
          store.getWebhookSettings(),
        ]);
        return sendJson(res, 200, { ok: true, products, webhooks });
      }
      if (method === 'POST' && pathname === '/api/admin/products/create') {
        const body = await readJsonBody(req);
        const product = await store.createProduct(body, actor);
        const channels = Array.isArray(body.discordChannels) ? body.discordChannels : [];
        const targetChannel = String(body.discordTargetChannel || '').trim();
        const discordResults = (channels.length || targetChannel)
          ? await postProductToDiscord(product, channels, body.discordNote || '', targetChannel, body.partnerMeta || {}, body.fallbackWebhooks || null)
          : [];
        return sendJson(res, 200, { ok: true, product, discordResults });
      }
      if (method === 'POST' && pathname === '/api/admin/products/update') {
        const body = await readJsonBody(req);
        const product = await store.updateProduct(body.id, body, actor);
        const channels = Array.isArray(body.discordChannels) ? body.discordChannels : [];
        const targetChannel = String(body.discordTargetChannel || '').trim();
        const discordResults = (channels.length || targetChannel)
          ? await postProductToDiscord(product, channels, body.discordNote || '', targetChannel, body.partnerMeta || {}, body.fallbackWebhooks || null)
          : [];
        return sendJson(res, 200, { ok: true, product, discordResults });
      }
      if (method === 'POST' && pathname === '/api/admin/products/delete') {
        const body = await readJsonBody(req);
        const r = await store.deleteProduct(body.id, actor);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (method === 'POST' && pathname === '/api/admin/products/repost') {
        const body = await readJsonBody(req);
        const product = await store.getProductById(body.id);
        if (!product) return sendJson(res, 404, { ok: false, error: 'Không tìm thấy sản phẩm.' });
        const channels = Array.isArray(body.discordChannels) && body.discordChannels.length
          ? body.discordChannels
          : ['auto_category'];
        const targetChannel = String(body.discordTargetChannel || '').trim();
        const discordResults = await postProductToDiscord(product, channels, body.discordNote || '', targetChannel, body.partnerMeta || {}, body.fallbackWebhooks || null);
        await store.addAudit(actor, 'products.repost_discord', { id: product.id, channels, targetChannel, discordResults });
        return sendJson(res, 200, { ok: true, discordResults });
      }
      if (method === 'POST' && pathname === '/api/admin/webhooks') {
        const body = await readJsonBody(req);
        const webhooks = await store.saveWebhookSettings(body, actor);
        return sendJson(res, 200, { ok: true, webhooks });
      }
      if (method === 'GET' && pathname === '/api/admin/team') {
        return sendJson(res, 200, { ok: true, members: await store.listTeamMembers(true) });
      }
      if (method === 'POST' && pathname === '/api/admin/team/create') {
        const body = await readJsonBody(req);
        const member = await store.createTeamMember(body, actor);
        return sendJson(res, 200, { ok: true, member });
      }
      if (method === 'POST' && pathname === '/api/admin/team/update') {
        const body = await readJsonBody(req);
        const member = await store.updateTeamMember(body.id, body, actor);
        return sendJson(res, 200, { ok: true, member });
      }
      if (method === 'POST' && pathname === '/api/admin/team/delete') {
        const body = await readJsonBody(req);
        const r = await store.deleteTeamMember(body.id, actor);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
    }

    // Serve static files from /public
    let relPath = pathname === '/' ? '/index.html' : pathname;
    if (relPath.includes('..')) return sendJson(res, 400, { ok: false, error: 'Bad path' });
    const filePath = path.join(PUBLIC_DIR, relPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      return fs.createReadStream(filePath).pipe(res);
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || 'Internal Server Error' });
  }
}

module.exports = handleRequest;

if (!process.env.VERCEL && require.main === module) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, () => {
    console.log(`[ZUNO STORE] Website đang chạy tại: ${BASE_URL}`);
    console.log(`[ZUNO STORE] Discord OAuth2 Redirect URI: ${BASE_URL}/auth/callback`);
  });
}
