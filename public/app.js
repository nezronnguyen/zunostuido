const state = {
  me: null,
  products: [],
  adminProducts: [],
  team: [],
  adminTeam: [],
  selectedPlan: 'monthly',
  selectedCategory: 'all',
  selectedResPrice: 'all',
  selectedResSort: 'newest',
  resSearch: '',
  discordInvite: 'https://discord.gg/Bfd8FbmWSB',
  discordTicketUrl: 'https://discord.com/channels/1577378059554791484/1577495515711414394',
};

const PRODUCT_META = {
  'zn-playpass': {
    frameworks: ['QBCore', 'QBox', 'ESX', 'Standalone'],
    ribbon: 'PLAYPASS & GLOBAL BAN',
  },
  'zn-anticheat': {
    frameworks: ['QBCore', 'ESX', 'Web Console'],
    ribbon: 'ANTICHEAT V4',
  },
  'zn-fullpack': {
    frameworks: ['All Frameworks', 'Full API', 'Priority 1-1'],
    ribbon: 'PHỔ BIẾN NHẤT',
  },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg, type = 'success') {
  const wrap = $('#toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Lỗi phản hồi máy chủ' }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function formatUnix(ts) {
  if (!ts || Number(ts) === 0) return 'Vĩnh viễn';
  return new Date(Number(ts) * 1000).toLocaleString('vi-VN');
}

function planBadge(plan) {
  if (plan === 'lifetime') return '<span class="badge badge-lifetime">Lifetime</span>';
  if (plan === 'yearly') return '<span class="badge badge-yearly">Năm</span>';
  return '<span class="badge badge-monthly">Tháng</span>';
}

function statusBadge(status) {
  if (status === 'active') return '<span class="badge badge-active">Active</span>';
  if (status === 'expired') return '<span class="badge badge-expired">Hết hạn</span>';
  return '<span class="badge badge-revoked">Thu hồi</span>';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Đã sao chép vào clipboard');
  } catch {
    toast('Không thể sao chép tự động', 'error');
  }
}

function closeAllDropdowns() {
  $$('.nav-dropdown.open').forEach((d) => d.classList.remove('open'));
}

function switchTab(tab) {
  closeAllDropdowns();
  $$('.nav-btn[data-tab], .nav-drop-item[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const userTrig = $('#navUserDropdown .nav-drop-trigger');
  const adminTrig = $('#navAdminDropdown .nav-drop-trigger');
  if (userTrig) userTrig.classList.toggle('active', tab === 'my-keys' || tab === 'my-bans');
  if (adminTrig) adminTrig.classList.toggle('active', tab.startsWith('admin-'));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));

  if (tab === 'my-keys') loadMyKeys();
  if (tab === 'my-bans') loadMyBans();
  if (tab === 'admin-products') loadAdminProducts();
  if (tab === 'admin-team') loadAdminTeam();
  if (tab === 'admin-keys') {
    loadAdminOverview();
    loadAdminKeys();
  }
  if (tab === 'admin-bans') loadAdminBans();
  if (tab === 'admin-audit') loadAdminOverview();
}

const RESOURCE_GROUPS = [
  { id: 'all', label: '📦 All Resources', tag: 'RESOURCE' },
  { id: 'dev-script', label: '💻 Scripts', tag: 'SCRIPTS' },
  { id: 'des-map', label: '🗺️ MLOs / Map', tag: 'MAP / MLO' },
  { id: 'des-clothing', label: '👕 Clothes / Pack', tag: 'CLOTHES' },
  { id: 'decal', label: '🚗 Decal / Xe', tag: 'DECAL' },
  { id: 'weapon', label: '🔫 Weapons', tag: 'WEAPONS' },
  { id: 'dev-launcher', label: '🚀 Launcher', tag: 'LAUNCHER' },
  { id: 'dev-server', label: '🖥️ Server', tag: 'SERVER' },
  { id: 'partner', label: '🤝 Partner', tag: 'PARTNER' },
];

const CORNER_TAG_BY_CAT = Object.fromEntries(RESOURCE_GROUPS.map((c) => [c.id, c.tag]));

const CATEGORY_LABELS = {
  security: '🛡️ Bảo mật & PlayPass',
  ...Object.fromEntries(RESOURCE_GROUPS.map((c) => [c.id, c.label])),
};

function normalizeResourceGroup(cat) {
  if (cat === 'script' || cat === 'dev' || cat === 'dev-script') return 'dev-script';
  if (cat === 'launcher' || cat === 'dev-launcher') return 'dev-launcher';
  if (cat === 'server' || cat === 'dev-server') return 'dev-server';
  if (cat === 'partner') return 'partner';
  if (cat === 'map' || cat === 'des' || cat === 'des-map') return 'des-map';
  if (cat === 'clothing' || cat === 'des-clothing') return 'des-clothing';
  if (cat === 'vehicle' || cat === 'decal') return 'decal';
  if (cat === 'weapon') return 'weapon';
  return 'dev-script';
}

function getVideoEmbedHtml(rawUrl) {
  const url = String(rawUrl || '').trim();
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (ytMatch) {
    return `<iframe src="https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  }
  const stMatch = url.match(/streamable\.com\/(?:e\/)?([A-Za-z0-9]+)/);
  if (stMatch) {
    return `<iframe src="https://streamable.com/e/${stMatch[1]}" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
  }
  if (/\.(mp4|webm|ogg)(\?|$)/i.test(url)) {
    return `<video src="${esc(url)}" controls autoplay playsinline></video>`;
  }
  return `<div style="height:100%;display:grid;place-items:center;padding:20px;text-align:center;color:#94a3b8">Video này không hỗ trợ nhúng trực tiếp — bấm <strong>Mở link gốc ↗</strong> bên dưới để xem ngay.</div>`;
}

function openVideoModal(url, title) {
  $('#videoModalTitle').textContent = title ? `🎬 Demo: ${title}` : '🎬 Video Demo';
  $('#videoFrameWrap').innerHTML = getVideoEmbedHtml(url);
  $('#videoExternalLink').href = url;
  $('#videoModal').classList.remove('hidden');
}

function closeVideoModal() {
  $('#videoModal').classList.add('hidden');
  $('#videoFrameWrap').innerHTML = '';
}

function renderCategoryPills() {
  const wrap = $('#categoryPills');
  if (!wrap) return;
  const resProducts = state.products.filter((p) => p.pricing_type !== 'subscription');
  wrap.innerHTML = RESOURCE_GROUPS.map((c) => {
    const count = c.id === 'all'
      ? resProducts.length
      : resProducts.filter((p) => normalizeResourceGroup(p.category) === c.id).length;
    return `
      <button type="button" class="res-side-btn ${state.selectedCategory === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">
        <span>${esc(c.label)}</span>
        <span class="res-side-count">${count}</span>
      </button>
    `;
  }).join('');
}

function syncKeyProductSelect() {
  const sel = $('#ckProduct');
  if (!sel || !state.products.length) return;
  const current = sel.value;
  sel.innerHTML = state.products.map((p) => `<option value="${esc(p.slug)}">${esc(p.name)}</option>`).join('');
  if (state.products.some((p) => p.slug === current)) sel.value = current;
}

function buildProductCard(p, { isResource = false, plan = 'monthly', cycleText = '' }) {
  const hasResourcePrice = isResource && String(p.price_lifetime || '').trim().length > 0;
  const price = isResource
    ? String(p.price_lifetime || '').trim()
    : (plan === 'lifetime' ? p.price_lifetime : plan === 'yearly' ? p.price_year : p.price_month);
  const featured = p.slug === 'zn-fullpack';
  const meta = PRODUCT_META[p.slug] || { frameworks: ['FiveM', 'Standalone'], ribbon: '' };
  const fws = (p.frameworks && p.frameworks.length) ? p.frameworks : meta.frameworks;
  const fwTags = fws.map((fw) => `<span class="fw-tag">${esc(fw)}</span>`).join('');
  const features = (p.features || []).map((f) => `<li>${esc(f)}</li>`).join('');
  const catLabel = CATEGORY_LABELS[p.category] || p.slug.toUpperCase();
  const visualImg = p.image_url
    ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" class="product-visual-cover" />`
    : `<img src="/assets/badge.png" alt="ZUNO Badge" class="product-visual-badge" />`;
  const priceBlock = isResource
    ? (hasResourcePrice
      ? `<div class="product-price"><span class="price-amount">${esc(price)}</span><span class="price-cycle">/ bán đứt</span></div>`
      : '<div class="ticket-price-pill">🎫 Mở Ticket Discord để báo giá</div>')
    : `<div class="product-price"><span class="price-amount">${esc(price)}</span><span class="price-cycle">${esc(cycleText)}</span></div>`;
  const ctaLabel = isResource
    ? '🎫 Tạo Ticket Discord'
    : `Đặt mua gói ${plan === 'lifetime' ? 'Lifetime' : plan === 'yearly' ? 'Năm' : 'Tháng'} qua Discord`;

  return `
    <div class="product-card ${featured ? 'featured' : ''}">
      <div class="product-visual">
        ${featured ? `<span class="featured-ribbon">${esc(meta.ribbon)}</span>` : ''}
        <span class="product-code-tag">${esc(catLabel)}</span>
        ${p.video_url ? `<button type="button" class="video-play-chip" data-video-url="${esc(p.video_url)}" data-video-title="${esc(p.name)}">▶ Video Demo</button>` : ''}
        ${visualImg}
      </div>
      <div class="product-body">
        <div class="fw-tags">${fwTags}</div>
        <h3>${esc(p.name)}</h3>
        <p class="product-desc">${esc(p.description)}</p>
        ${priceBlock}
        <ul class="feature-list">${features}</ul>
        <div class="product-card-actions">
          ${p.video_url ? `<button type="button" class="btn btn-sm btn-outline full-width" data-video-url="${esc(p.video_url)}" data-video-title="${esc(p.name)}">🎬 Xem Video Demo</button>` : ''}
          <a href="${esc(state.discordTicketUrl || state.discordInvite)}" target="_blank" rel="noopener" class="btn ${featured ? 'btn-chrome' : 'btn-primary'} full-width">
            ${esc(ctaLabel)}
          </a>
        </div>
      </div>
    </div>
  `;
}

function isFreeResource(p) {
  return String(p.price_lifetime || '').trim().toUpperCase() === 'FREE';
}

function formatShortDate(ts) {
  if (!ts) return 'Mới đăng';
  const d = new Date(Number(ts) * 1000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function buildResourceGridCard(p) {
  const normCat = normalizeResourceGroup(p.category);
  const cornerTag = (p.badge_label && p.badge_label.trim())
    ? p.badge_label.trim().toUpperCase()
    : (CORNER_TAG_BY_CAT[normCat] || 'RESOURCE');
  const isFree = isFreeResource(p);
  const priceText = String(p.price_lifetime || '').trim();
  const badgeHtml = isFree
    ? '<span class="res-badge-free">FREE</span>'
    : `<span class="res-badge-ticket">${esc(priceText || 'TICKET')}</span>`;
  const thumbHtml = p.image_url
    ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" class="res-cover" />`
    : '<img src="/assets/badge.png" alt="ZUNO" class="res-fallback-logo" />';
  const fwText = (p.frameworks && p.frameworks.length) ? p.frameworks[0] : '';

  return `
    <article class="res-card" data-open-resource="${p.id}">
      <div class="res-thumb">
        <span class="res-corner-tag">${esc(cornerTag)}</span>
        ${p.video_url ? `<button type="button" class="res-play-btn" data-open-resource="${p.id}">▶ Demo</button>` : ''}
        ${thumbHtml}
      </div>
      <div class="res-body">
        <h3 class="res-title" title="${esc(p.name)}">${esc(p.name)}</h3>
        ${p.description ? `<p class="res-desc">${esc(p.description)}</p>` : ''}
        <div class="res-meta">
          <span>📅 ${esc(formatShortDate(p.created_at))}</span>
          ${fwText ? `<span>• ${esc(fwText)}</span>` : ''}
        </div>
        <div class="res-footer">
          ${badgeHtml}
          <span class="res-ticket-link">Xem chi tiết →</span>
        </div>
      </div>
    </article>
  `;
}

let activeResourceModalProduct = null;

function setResourceModalMedia(mode, p) {
  const stage = $('#resModalStage');
  if (!stage || !p) return;
  if (mode === 'video' && p.video_url) {
    stage.innerHTML = getVideoEmbedHtml(p.video_url);
  } else if (p.image_url) {
    stage.innerHTML = `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" class="res-stage-img" />`;
  } else {
    stage.innerHTML = '<img src="/assets/badge.png" alt="ZUNO STUDIO" style="width:120px;height:120px;opacity:.85" />';
  }
  $$('#resModalThumbs .res-thumb-btn').forEach((b) => b.classList.toggle('active', b.dataset.mediaMode === mode));
}

function openResourceDetailModal(productId) {
  const p = state.products.find((x) => Number(x.id) === Number(productId));
  if (!p) return;
  activeResourceModalProduct = p;

  const normCat = normalizeResourceGroup(p.category);
  const cornerTag = (p.badge_label && p.badge_label.trim())
    ? p.badge_label.trim().toUpperCase()
    : (CORNER_TAG_BY_CAT[normCat] || 'RESOURCE');

  $('#resModalBadge').textContent = cornerTag;
  $('#resModalTitle').textContent = p.name || '';
  $('#resModalDesc').textContent = p.description || '';
  $('#resModalDate').textContent = formatShortDate(p.created_at);
  $('#resModalFws').innerHTML = (p.frameworks || []).slice(0, 3).map((fw) => `<span class="fw-tag">${esc(fw)}</span>`).join('');

  const priceVal = String(p.price_lifetime || '').trim();
  const isFree = isFreeResource(p);
  if (isFree) {
    $('#resModalPriceBox').innerHTML = '<span class="res-modal-price-val free">FREE</span><span class="res-modal-price-sub">Miễn phí • Nhận tại Discord</span>';
  } else if (priceVal) {
    $('#resModalPriceBox').innerHTML = `<span class="res-modal-price-val">${esc(priceVal)}</span><span class="res-modal-price-sub">Bán đứt • Mua 1 lần</span>`;
  } else {
    $('#resModalPriceBox').innerHTML = '<span class="res-modal-price-val" style="font-size:16px">🎫 Báo giá qua Ticket</span><span class="res-modal-price-sub">Bán đứt / Custom</span>';
  }

  $('#resModalDiscordBtn').href = state.discordTicketUrl || state.discordInvite;
  const vLink = $('#resModalVideoLink');
  if (p.video_url) {
    vLink.href = p.video_url;
    vLink.classList.remove('hidden');
  } else {
    vLink.classList.add('hidden');
  }

  const feats = p.features || [];
  const fWrap = $('#resModalFeaturesWrap');
  if (feats.length) {
    $('#resModalFeatures').innerHTML = feats.map((f) => `<li>${esc(f)}</li>`).join('');
    fWrap.classList.remove('hidden');
  } else {
    fWrap.classList.add('hidden');
  }

  // Build thumbnail switcher (Video + Image)
  const thumbs = [];
  if (p.video_url) {
    thumbs.push('<button type="button" class="res-thumb-btn" data-media-mode="video" title="Xem Video Demo">▶</button>');
  }
  if (p.image_url) {
    thumbs.push(`<button type="button" class="res-thumb-btn" data-media-mode="image" title="Xem ảnh bìa"><img src="${esc(p.image_url)}" alt="" /></button>`);
  }
  const thumbsEl = $('#resModalThumbs');
  thumbsEl.innerHTML = thumbs.join('');
  thumbsEl.classList.toggle('hidden', thumbs.length === 0);

  setResourceModalMedia(p.video_url ? 'video' : 'image', p);
  $('#resourceDetailModal').classList.remove('hidden');
}

function closeResourceDetailModal() {
  $('#resourceDetailModal').classList.add('hidden');
  $('#resModalStage').innerHTML = '';
  activeResourceModalProduct = null;
}

function renderProducts() {
  const keyGrid = $('#productsGrid');
  const resGrid = $('#resourcesGrid');
  const plan = state.selectedPlan;
  const cycleText = plan === 'lifetime' ? '/ vĩnh viễn' : plan === 'yearly' ? '/ năm (365 ngày)' : '/ tháng (30 ngày)';

  const subProducts = state.products.filter((p) => p.pricing_type === 'subscription');
  let resProducts = state.products.filter((p) => p.pricing_type !== 'subscription');

  if (keyGrid) {
    keyGrid.innerHTML = subProducts.length
      ? subProducts.map((p) => buildProductCard(p, { isResource: false, plan, cycleText })).join('')
      : '<div class="panel" style="grid-column:1/-1;text-align:center"><p class="muted">Chưa có gói License Key nào.</p></div>';
  }

  if (resGrid) {
    if (state.selectedCategory !== 'all') {
      resProducts = resProducts.filter((p) => normalizeResourceGroup(p.category) === state.selectedCategory);
    }
    if (state.selectedResPrice === 'free') {
      resProducts = resProducts.filter(isFreeResource);
    } else if (state.selectedResPrice === 'ticket') {
      resProducts = resProducts.filter((p) => !isFreeResource(p));
    }
    if (state.resSearch) {
      const q = state.resSearch.toLowerCase();
      resProducts = resProducts.filter((p) =>
        `${p.name} ${p.description} ${p.badge_label || ''} ${(p.frameworks || []).join(' ')}`.toLowerCase().includes(q)
      );
    }
    resProducts = [...resProducts];
    if (state.selectedResSort === 'oldest') {
      resProducts.sort((a, b) => (a.created_at || a.id) - (b.created_at || b.id));
    } else if (state.selectedResSort === 'name') {
      resProducts.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    } else {
      resProducts.sort((a, b) => (b.created_at || b.id) - (a.created_at || a.id));
    }

    resGrid.innerHTML = resProducts.length
      ? resProducts.map(buildResourceGridCard).join('')
      : '<div class="panel" style="grid-column:1/-1;text-align:center;padding:36px 20px"><p class="muted">Chưa có Resource nào trong mục này. Admin / Dev vào tab <strong>Đăng Sản Phẩm</strong> để đăng Script, Map, Clothing, Decal, Vũ khí lên đây!</p></div>';
  }
}

async function loadMe() {
  const data = await api('/api/me');
  state.me = data;
  state.discordInvite = data.discordInvite || state.discordInvite;
  state.discordTicketUrl = data.discordTicketUrl || state.discordTicketUrl;
  $('#heroDiscordBtn').href = state.discordInvite;
  $('#communityDiscordBtn').href = state.discordInvite;

  const alertEl = $('#oauthAlert');
  if (!data.oauthConfigured) {
    alertEl.classList.remove('hidden');
    alertEl.innerHTML = `
      <strong>Chưa điền Discord Client Secret:</strong> Mở file <code>.env</code> trong thư mục website, điền <code>DISCORD_CLIENT_SECRET</code> và thêm Redirect URI <code>${esc(data.redirectUri)}</code> vào Discord Developer Portal rồi khởi động lại.
    `;
  } else if (data.authenticated && data.user && data.user.role === 'admin' && data.dbEngine === 'sqlite' && !location.hostname.includes('127.0.0.1') && !location.hostname.includes('localhost')) {
    alertEl.classList.remove('hidden');
    alertEl.innerHTML = `
      <strong>⚠️ Đang chạy Database tạm (SQLite /tmp):</strong> Dữ liệu bạn sửa sẽ bị mất khi F5 sang server khác hoặc khi Deploy mới. Hãy vào <strong>Vercel → Storage → Create Database → Neon → Connect Project → Redeploy</strong> để bật lưu vĩnh viễn <strong>PostgreSQL</strong>!
    `;
  } else {
    alertEl.classList.add('hidden');
  }

  const authArea = $('#authArea');
  if (data.authenticated && data.user) {
    const u = data.user;
    const isAdmin = u.role === 'admin';
    authArea.innerHTML = `
      <div class="user-chip">
        <img src="${esc(u.avatar)}" alt="${esc(u.username)}" />
        <div class="user-meta">
          <span class="user-name">${esc(u.username)}</span>
          <span class="role-pill ${isAdmin ? 'admin' : ''}">${isAdmin ? 'Admin Store' : 'Khách hàng'}</span>
        </div>
      </div>
      <button class="btn btn-sm btn-outline" id="logoutBtn">Đăng xuất</button>
    `;
    $('#logoutBtn').addEventListener('click', async () => {
      await api('/auth/logout', { method: 'POST' });
      location.reload();
    });

    $('#navUserDropdown').classList.remove('hidden');
    $('#heroLoginBtn').textContent = isAdmin ? 'Vào trang Quản trị Key' : 'Mở trang Key của tôi';
    $('#heroLoginBtn').href = '#';
    $('#heroLoginBtn').onclick = (e) => {
      e.preventDefault();
      switchTab(isAdmin ? 'admin-keys' : 'my-keys');
    };

    if (isAdmin) {
      $('#navAdminDropdown').classList.remove('hidden');
    }
  }
}

async function loadProducts() {
  const data = await api('/api/products');
  state.products = data.products || [];
  renderCategoryPills();
  syncKeyProductSelect();
  renderProducts();
}

function renderTeamMarquee(meta = {}) {
  const track = $('#teamMarqueeTrack');
  const marquee = track ? track.parentElement : null;
  if (!track || !marquee) return;
  const members = state.team || [];
  if (!members.length) {
    track.style.animation = 'none';
    track.style.width = '100%';
    const msg = meta.discordError
      ? `⚠️ Lỗi đồng bộ Discord Team: ${esc(meta.discordError)}`
      : 'Chưa gắn <code>DISCORD_BOT_TOKEN</code> trên Vercel để tự động hiện các tài khoản Discord có Role Team / Dev / Designer / Support.';
    track.innerHTML = `<div class="team-empty-notice">${msg}</div>`;
    return;
  }
  const makeCard = (m) => {
    const color = ['gold', 'sky', 'green', 'purple', 'pink', 'red'].includes(m.role_color) ? m.role_color : 'sky';
    const initial = (m.name || 'Z').trim().charAt(0).toUpperCase();
    const avatarHtml = m.avatar_url
      ? `<img src="${esc(m.avatar_url)}" alt="${esc(m.name)}" class="team-avatar" />`
      : `<div class="team-avatar">${esc(initial)}</div>`;
    const hex = (m.role_hex && /^#[0-9a-fA-F]{6}$/.test(m.role_hex)) ? m.role_hex : '';
    const customStyle = hex
      ? ` style="--role-accent:${hex};--role-glow:${hex}44;--role-text:${hex};--role-bg:${hex}22;--role-border:${hex}77;"`
      : '';
    const profileUrl = m.discord_id
      ? `https://discord.com/users/${encodeURIComponent(m.discord_id)}`
      : state.discordInvite;
    const dmLabel = m.discord_id ? '💬 Nhắn tin riêng (IB Discord)' : '💬 Liên hệ qua Discord';
    return `
      <a href="${esc(profileUrl)}" target="_blank" rel="noopener" class="team-card role-${color}"${customStyle} title="Bấm để mở trang cá nhân Discord và nhắn tin riêng">
        <div class="team-card-head">
          ${avatarHtml}
          <div>
            <div class="team-name">${esc(m.name)}</div>
            ${m.discord_tag ? `<div class="team-discord">${esc(m.discord_tag)}</div>` : ''}
          </div>
        </div>
        <span class="team-role-badge">${esc(m.role)}</span>
        ${m.specialty ? `<p class="team-specialty">${esc(m.specialty)}</p>` : ''}
        <div class="team-dm-hint"><span>${dmLabel}</span><span>→</span></div>
      </a>
    `;
  };

  // Ensure enough cards for a smooth continuous marquee loop
  let baseList = [...members];
  while (baseList.length < 6) {
    baseList = baseList.concat(members);
  }
  const cardsHtml = baseList.map(makeCard).join('');
  track.style.width = 'max-content';
  track.style.animation = '';
  track.innerHTML = cardsHtml + cardsHtml;
  const duration = Math.max(20, baseList.length * 4.5);
  track.style.animationDuration = `${duration}s`;
}

async function loadTeam() {
  try {
    const data = await api('/api/team');
    state.team = data.members || [];
    renderTeamMarquee(data);
  } catch {
    // ignore public team load errors
  }
}

function resetTeamForm() {
  $('#teamForm').reset();
  $('#tfId').value = '';
  $('#tfRoleColor').value = 'sky';
  $('#tfOrder').value = '10';
  $('#teamFormTitle').textContent = 'Thêm Thành Viên Team Mới';
  $('#tfSubmitBtn').textContent = '+ Thêm Thành Viên';
  $('#cancelEditTeamBtn').classList.add('hidden');
}

function fillTeamForm(m) {
  $('#tfId').value = String(m.id);
  $('#tfName').value = m.name || '';
  $('#tfRole').value = m.role || '';
  $('#tfRoleColor').value = m.role_color || 'sky';
  $('#tfSpecialty').value = m.specialty || '';
  $('#tfAvatar').value = m.avatar_url || '';
  $('#tfDiscordId').value = m.discord_id || '';
  $('#tfDiscordTag').value = m.discord_tag || '';
  $('#tfOrder').value = String(m.sort_order ?? 10);
  $('#teamFormTitle').textContent = `Đang chỉnh sửa: ${m.name}`;
  $('#tfSubmitBtn').textContent = 'Lưu Thay Đổi';
  $('#cancelEditTeamBtn').classList.remove('hidden');
  $('#view-admin-team').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadAdminTeam() {
  const tbody = $('#adminTeamBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="5" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api('/api/admin/team');
    state.adminTeam = data.members || [];
    if (!state.adminTeam.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">Chưa có thành viên nào.</td></tr>';
      return;
    }
    tbody.innerHTML = state.adminTeam.map((m) => `
      <tr>
        <td><code>#${esc(m.sort_order)}</code></td>
        <td>
          <strong>${esc(m.name)}</strong><br/>
          <span class="muted">${esc(m.discord_tag || '')}</span>
        </td>
        <td><span class="badge badge-yearly">${esc(m.role)}</span></td>
        <td class="muted">${esc(m.specialty || '—')}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-xs btn-outline" data-team-edit="${m.id}">Sửa</button>
            <button class="btn btn-xs btn-danger" data-team-delete="${m.id}">Xóa</button>
          </div>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">${esc(err.message)}</td></tr>`;
  }
}

function getSelectedDiscordChannels() {
  return $$('input[name="discordChannel"]:checked').map((el) => el.value);
}

function updatePricingTypeUI() {
  const isSub = $('#pfPricingType').value === 'subscription';
  $('#wrapPriceMonth').classList.toggle('hidden', !isSub);
  $('#wrapPriceYear').classList.toggle('hidden', !isSub);
  $('#pfPriceMonth').required = isSub;
  $('#pfPriceYear').required = isSub;
  $('#pfPriceLifetime').required = isSub;
  $('#labelPriceLifetime').textContent = isSub ? 'Giá Lifetime (Vĩnh viễn) *' : 'Giá / Nhãn (Để trống = TICKET • Gõ FREE = Miễn phí)';
  const isDevServer = $('#pfCategory') && ($('#pfCategory').value === 'dev-server' || $('#pfCategory').value === 'partner');
  $$('.partner-only-field').forEach((el) => el.classList.toggle('hidden', !isDevServer));
}

function resetProductForm() {
  $('#productForm').reset();
  $('#pfId').value = '';
  $('#pfPricingType').value = 'resource';
  $('#pfSlug').disabled = false;
  updatePricingTypeUI();
  $('#productFormTitle').textContent = 'Đăng Đồ / Sản Phẩm Mới Lên Website';
  $('#pfSubmitBtn').textContent = '+ Đăng Lên Website & Discord';
  $('#cancelEditProductBtn').classList.add('hidden');
}

function fillProductForm(p) {
  $('#pfId').value = String(p.id);
  $('#pfName').value = p.name || '';
  $('#pfCategory').value = p.pricing_type === 'subscription' ? 'security' : normalizeResourceGroup(p.category);
  $('#pfPricingType').value = p.pricing_type === 'subscription' ? 'subscription' : 'resource';
  updatePricingTypeUI();
  $('#pfBadgeLabel').value = p.badge_label || '';
  $('#pfSlug').value = p.slug || '';
  $('#pfSlug').disabled = true;
  $('#pfPriceMonth').value = p.price_month || '';
  $('#pfPriceYear').value = p.price_year || '';
  $('#pfPriceLifetime').value = p.price_lifetime || '';
  $('#pfFrameworks').value = (p.frameworks || []).join(', ');
  $('#pfImageUrl').value = p.image_url || '';
  $('#pfVideoUrl').value = p.video_url || '';
  $('#pfDesc').value = p.description || '';
  $('#pfFeatures').value = (p.features || []).join('\n');
  $('#pfDiscordTarget').value = '';
  $('#pfDiscordNote').value = '';
  $$('input[name="discordChannel"]').forEach((el) => { el.checked = false; });
  $('#productFormTitle').textContent = `Đang chỉnh sửa: ${p.name}`;
  $('#pfSubmitBtn').textContent = 'Lưu Thay Đổi Sản Phẩm';
  $('#cancelEditProductBtn').classList.remove('hidden');
  $('#view-admin-products').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showDiscordPostFeedback(results) {
  if (!results || !results.length) return;
  const okCh = results.filter((r) => r.ok).map((r) => r.channel);
  const failCh = results.filter((r) => !r.ok);
  if (okCh.length) toast(`Đã tự động đăng lên Discord: ${okCh.join(', ')}`);
  for (const f of failCh) {
    toast(`Discord (${f.channel}): ${f.error}`, 'error');
  }
}

function getLocalDiscordChannels() {
  try {
    return JSON.parse(localStorage.getItem('zuno_discord_channels') || '{}') || {};
  } catch {
    return {};
  }
}

function saveLocalDiscordChannels(map) {
  try {
    localStorage.setItem('zuno_discord_channels', JSON.stringify(map || {}));
  } catch {}
}

function readWebhookFormValues() {
  return {
    'dev-script': $('#whDevScript') ? $('#whDevScript').value.trim() : '',
    'dev-launcher': $('#whDevLauncher') ? $('#whDevLauncher').value.trim() : '',
    'dev-server': $('#whDevServer') ? $('#whDevServer').value.trim() : '',
    partner: $('#whPartner') ? $('#whPartner').value.trim() : '',
    'des-map': $('#whDesMap') ? $('#whDesMap').value.trim() : '',
    'des-clothing': $('#whDesClothing') ? $('#whDesClothing').value.trim() : '',
    decal: $('#whDecal') ? $('#whDecal').value.trim() : '',
    weapon: $('#whWeapon') ? $('#whWeapon').value.trim() : '',
    video_scripts: $('#whVideoScripts') ? $('#whVideoScripts').value.trim() : '',
    announcement: $('#whAnnouncement') ? $('#whAnnouncement').value.trim() : '',
    news: $('#whNews') ? $('#whNews').value.trim() : '',
  };
}

async function loadAdminProducts() {
  const tbody = $('#adminProductsBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api('/api/admin/products');
    state.adminProducts = data.products || [];
    const serverWh = data.webhooks || {};
    const localWh = getLocalDiscordChannels();
    const keys = ['dev-script', 'dev-launcher', 'dev-server', 'partner', 'des-map', 'des-clothing', 'decal', 'weapon', 'video_scripts', 'announcement', 'news'];
    const wh = {};
    let needSyncToServer = false;
    for (const k of keys) {
      if (serverWh[k]) {
        wh[k] = serverWh[k];
      } else if (localWh[k]) {
        wh[k] = localWh[k];
        needSyncToServer = true;
      } else {
        wh[k] = '';
      }
    }
    if (needSyncToServer) {
      api('/api/admin/webhooks', { method: 'POST', body: JSON.stringify(wh) }).catch(() => {});
    }
    const whMap = {
      whDevScript: wh['dev-script'],
      whDevLauncher: wh['dev-launcher'],
      whDevServer: wh['dev-server'],
      whPartner: wh.partner,
      whDesMap: wh['des-map'],
      whDesClothing: wh['des-clothing'],
      whDecal: wh.decal,
      whWeapon: wh.weapon,
      whVideoScripts: wh.video_scripts,
      whAnnouncement: wh.announcement,
      whNews: wh.news,
    };
    for (const [id, val] of Object.entries(whMap)) {
      if ($(`#${id}`)) $(`#${id}`).value = val || '';
    }

    if (!state.adminProducts.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">Chưa có sản phẩm nào.</td></tr>';
      return;
    }

    tbody.innerHTML = state.adminProducts.map((p) => {
      const isSub = p.pricing_type === 'subscription';
      const priceHtml = isSub
        ? `<code>${esc(p.price_month)}</code>/th • <code>${esc(p.price_year)}</code>/năm • <code>${esc(p.price_lifetime)}</code>/LT`
        : (p.price_lifetime
          ? `<code>${esc(p.price_lifetime)}</code> <span class="muted">(bán đứt)</span>`
          : '<span class="muted">🎫 Tạo Ticket báo giá</span>');
      const typeBadge = isSub
        ? '<span class="badge badge-yearly">🔑 Gói Key</span>'
        : '<span class="badge badge-lifetime">📦 Resource</span>';
      return `
        <tr>
          <td>
            <strong>${esc(p.name)}</strong><br/>
            <span class="muted">${esc(CATEGORY_LABELS[p.category] || p.category || 'script')} • ${esc(p.slug)}${p.video_url ? ' • 🎬 Có Video' : ''}</span>
          </td>
          <td>${typeBadge}</td>
          <td>${priceHtml}</td>
          <td>${p.active ? '<span class="badge badge-active">Đang bán</span>' : '<span class="badge badge-revoked">Đang ẩn</span>'}</td>
          <td>
            <div class="action-group">
              <button class="btn btn-xs btn-outline" data-prod-edit="${p.id}">Sửa giá / Info</button>
              <button class="btn btn-xs btn-outline" data-prod-repost="${p.id}">Đăng Discord</button>
              <button class="btn btn-xs btn-outline" data-prod-toggle="${p.id}" data-active="${p.active ? 1 : 0}">${p.active ? 'Ẩn' : 'Hiện'}</button>
              <button class="btn btn-xs btn-danger" data-prod-delete="${p.id}">Xóa</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">${esc(err.message)}</td></tr>`;
  }
}

async function loadMyKeys() {
  const tbody = $('#myKeysBody');
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api('/api/my/keys');
    const keys = data.keys || [];
    if (!keys.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="muted">Bạn chưa có License Key nào. Hãy nhập mã key ở khung bên trên để kích hoạt.</td></tr>';
      return;
    }
    tbody.innerHTML = keys.map((k) => {
      const used = Number(k.ip_resets_used || 0);
      const max = Number(k.max_ip_resets || 3);
      return `
        <tr>
          <td><strong>${esc(k.product_slug)}</strong></td>
          <td><span class="code-pill">${esc(k.key_code)}</span></td>
          <td>${k.server_name ? `<strong>${esc(k.server_name)}</strong>` : '<span class="muted">Chưa đặt tên</span>'}</td>
          <td>${planBadge(k.plan)}</td>
          <td>${statusBadge(k.status)}</td>
          <td>${esc(formatUnix(k.expires_at))}</td>
          <td>${k.bound_ip ? `<code>${esc(k.bound_ip)}</code>` : '<span class="muted">Chưa gắn IP</span>'}</td>
          <td>
            <div class="action-group">
              <button class="btn btn-xs btn-outline" data-copy="${esc(k.key_code)}">Copy</button>
              <button class="btn btn-xs btn-outline" data-set-srv="${k.id}" data-cur-srv="${esc(k.server_name || '')}">Tên Server</button>
              <button class="btn btn-xs btn-outline" data-my-reset="${k.id}">Reset IP (${used}/${max})</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">${esc(err.message)}</td></tr>`;
  }
}

async function loadMyBans() {
  const tbody = $('#myBansBody');
  const filterSel = $('#myBanServerFilter');
  const selectedServer = filterSel.value;
  const params = new URLSearchParams({
    search: $('#myBanSearch').value.trim(),
    server: selectedServer,
  });
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api(`/api/my/bans?${params.toString()}`);
    const servers = data.servers || [];
    const keys = (data.keys || []).filter((k) => k.status === 'active');

    filterSel.innerHTML = '<option value="">Tất cả Server của tôi</option>' +
      servers.map((s) => `<option value="${esc(s)}" ${s === selectedServer ? 'selected' : ''}>${esc(s)}</option>`).join('');

    const keySel = $('#mcbKeySelect');
    if (!keys.length) {
      keySel.innerHTML = '<option value="">Bạn chưa có Key đang hoạt động</option>';
    } else {
      keySel.innerHTML = keys.map((k) => {
        const label = k.server_name ? `${k.server_name} (${k.key_code})` : `Chưa đặt tên Server (${k.key_code})`;
        return `<option value="${esc(k.key_code)}">${esc(label)}</option>`;
      }).join('');
    }

    const bans = data.bans || [];
    if (!bans.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="muted">Chưa có lệnh Ban nào thuộc Server của bạn.</td></tr>';
      return;
    }
    tbody.innerHTML = bans.map((b) => `
      <tr>
        <td><span class="code-pill">${esc(b.ban_code)}</span></td>
        <td><strong>${esc(b.source_server || '—')}</strong></td>
        <td><strong>${esc(b.player_name)}</strong></td>
        <td>
          <div class="id-stack">
            ${b.license_id ? `<span>${esc(b.license_id)}</span>` : ''}
            ${b.discord_id ? `<span>discord:${esc(b.discord_id.replace(/^discord:/, ''))}</span>` : ''}
            ${b.steam_id ? `<span>${esc(b.steam_id)}</span>` : ''}
          </div>
        </td>
        <td>${esc(b.reason)}</td>
        <td>${esc(formatUnix(b.expires_at))}</td>
        <td>${b.active ? '<span class="badge badge-banned">Đang Ban</span>' : '<span class="badge badge-unbanned">Đã gỡ</span>'}</td>
        <td>
          ${b.active ? `<button class="btn btn-xs btn-outline" data-my-unban="${b.id}">Gỡ Ban</button>` : '<span class="muted">—</span>'}
        </td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">${esc(err.message)}</td></tr>`;
  }
}

async function loadAdminOverview() {
  try {
    const data = await api('/api/admin/overview');
    const s = data.stats || {};
    $('#adminStatsGrid').innerHTML = `
      <div class="stat-card"><div class="stat-label">Tổng số Key</div><div class="stat-value">${s.totalKeys ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Key đang Active</div><div class="stat-value green">${s.activeKeys ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Gói Tháng</div><div class="stat-value sky">${s.monthlyKeys ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Gói Năm</div><div class="stat-value green">${s.yearlyKeys ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Gói Lifetime</div><div class="stat-value purple">${s.lifetimeKeys ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Global Ban Active</div><div class="stat-value red">${s.activeBans ?? 0}</div></div>
    `;

    const audits = data.audits || [];
    const auditBody = $('#auditBody');
    auditBody.innerHTML = audits.length
      ? audits.map((a) => `
          <tr>
            <td>${esc(formatUnix(a.created_at))}</td>
            <td>${esc(a.actor)}</td>
            <td><span class="code-pill">${esc(a.action)}</span></td>
            <td class="muted">${esc(a.details || '')}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" class="muted">Chưa có nhật ký.</td></tr>';
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function loadAdminKeys() {
  const tbody = $('#adminKeysBody');
  const params = new URLSearchParams({
    search: $('#keySearch').value.trim(),
    plan: $('#keyFilterPlan').value,
    status: $('#keyFilterStatus').value,
  });
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api(`/api/admin/keys?${params.toString()}`);
    const keys = data.keys || [];
    if (!keys.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="muted">Không có key nào phù hợp bộ lọc.</td></tr>';
      return;
    }
    tbody.innerHTML = keys.map((k) => `
      <tr>
        <td>
          <span class="code-pill">${esc(k.key_code)}</span>
          ${k.note ? `<div class="muted" style="font-size:11px">${esc(k.note)}</div>` : ''}
        </td>
        <td>${esc(k.product_slug)}</td>
        <td>${planBadge(k.plan)}</td>
        <td>${statusBadge(k.status)}</td>
        <td>
          ${k.owner_discord_id
            ? `<div>${esc(k.owner_name || 'Khách hàng')}</div><div class="muted" style="font-size:11px">${esc(k.owner_discord_id)}</div>`
            : '<span class="muted">Chưa kích hoạt</span>'}
        </td>
        <td>
          ${k.bound_ip ? `<div><code>${esc(k.bound_ip)}</code></div>` : '<span class="muted">—</span>'}
          ${k.server_name ? `<div class="muted" style="font-size:11px">${esc(k.server_name)}</div>` : ''}
        </td>
        <td>${esc(formatUnix(k.expires_at))}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-xs btn-outline" data-copy="${esc(k.key_code)}">Copy</button>
            <button class="btn btn-xs btn-outline" data-key-act="extend" data-mode="monthly" data-id="${k.id}">+30d</button>
            <button class="btn btn-xs btn-outline" data-key-act="extend" data-mode="yearly" data-id="${k.id}">+1 năm</button>
            <button class="btn btn-xs btn-outline" data-key-act="extend" data-mode="lifetime" data-id="${k.id}">Lifetime</button>
            <button class="btn btn-xs btn-outline" data-key-act="reset_ip" data-id="${k.id}">Reset IP</button>
            ${k.status === 'revoked'
              ? `<button class="btn btn-xs btn-outline" data-key-act="activate" data-id="${k.id}">Mở lại</button>`
              : `<button class="btn btn-xs btn-danger" data-key-act="revoke" data-id="${k.id}">Thu hồi</button>`}
            <button class="btn btn-xs btn-danger" data-key-act="delete" data-id="${k.id}">Xóa</button>
          </div>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">${esc(err.message)}</td></tr>`;
  }
}

async function loadAdminBans() {
  const tbody = $('#adminBansBody');
  const srvSel = $('#banServerFilter');
  const selectedSrv = srvSel.value;
  const params = new URLSearchParams({
    search: $('#banSearch').value.trim(),
    server: selectedSrv,
  });
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api(`/api/admin/bans?${params.toString()}`);
    const servers = data.servers || [];
    srvSel.innerHTML = '<option value="">Tất cả Server</option>' +
      servers.map((s) => `<option value="${esc(s)}" ${s === selectedSrv ? 'selected' : ''}>${esc(s)}</option>`).join('');

    const bans = data.bans || [];
    if (!bans.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="muted">Chưa có bản ghi Global Ban nào.</td></tr>';
      return;
    }
    tbody.innerHTML = bans.map((b) => `
      <tr>
        <td><span class="code-pill">${esc(b.ban_code)}</span></td>
        <td><strong>${esc(b.player_name)}</strong></td>
        <td>
          <div class="id-stack">
            ${b.license_id ? `<span>${esc(b.license_id)}</span>` : ''}
            ${b.discord_id ? `<span>discord:${esc(b.discord_id.replace(/^discord:/, ''))}</span>` : ''}
            ${b.steam_id ? `<span>${esc(b.steam_id)}</span>` : ''}
          </div>
        </td>
        <td>${esc(b.reason)}</td>
        <td>${esc(formatUnix(b.expires_at))}</td>
        <td>${b.active ? '<span class="badge badge-banned">Đang Ban</span>' : '<span class="badge badge-unbanned">Đã gỡ</span>'}</td>
        <td>
          <div>${esc(b.source_server || 'WEB')}</div>
          <div class="muted" style="font-size:11px">${esc(b.banned_by)}</div>
        </td>
        <td>
          ${b.active ? `<button class="btn btn-xs btn-outline" data-unban="${b.id}">Gỡ Ban</button>` : '<span class="muted">—</span>'}
        </td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">${esc(err.message)}</td></tr>`;
  }
}

function bindEvents() {
  $$('[data-tab]').forEach((el) => {
    el.addEventListener('click', () => switchTab(el.dataset.tab));
  });

  $$('[data-dropdown]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wrap = document.getElementById(btn.dataset.dropdown);
      if (!wrap) return;
      const wasOpen = wrap.classList.contains('open');
      closeAllDropdowns();
      if (!wasOpen) wrap.classList.add('open');
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-dropdown')) closeAllDropdowns();
  });

  $$('[data-scroll]').forEach((el) => {
    el.addEventListener('click', () => {
      switchTab('store');
      const target = document.getElementById(el.dataset.scroll);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#billingToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-plan]');
    if (!btn) return;
    state.selectedPlan = btn.dataset.plan;
    $$('#billingToggle .toggle-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderProducts();
  });

  $('#categoryPills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.selectedCategory = btn.dataset.cat;
    $$('#categoryPills .res-side-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderProducts();
  });

  if ($('#resPricingList')) {
    $('#resPricingList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-res-price]');
      if (!btn) return;
      state.selectedResPrice = btn.dataset.resPrice;
      $$('#resPricingList .res-price-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderProducts();
    });
  }

  if ($('#resSortSelect')) {
    $('#resSortSelect').addEventListener('change', () => {
      state.selectedResSort = $('#resSortSelect').value;
      renderProducts();
    });
  }

  if ($('#resSearchInput')) {
    $('#resSearchInput').addEventListener('input', () => {
      state.resSearch = $('#resSearchInput').value.trim();
      renderProducts();
    });
  }

  $('#redeemForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const keyCode = $('#redeemInput').value.trim();
    if (!keyCode) return;
    try {
      await api('/api/my/redeem', { method: 'POST', body: JSON.stringify({ keyCode }) });
      $('#redeemInput').value = '';
      toast('Kích hoạt License Key thành công!');
      loadMyKeys();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#createKeyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/admin/keys/create', {
        method: 'POST',
        body: JSON.stringify({
          productSlug: $('#ckProduct').value,
          plan: $('#ckPlan').value,
          count: Number($('#ckCount').value || 1),
          ownerDiscordId: $('#ckDiscordId').value.trim() || null,
          ownerName: $('#ckOwnerName').value.trim() || null,
          serverName: $('#ckServerName').value.trim() || null,
          note: $('#ckNote').value.trim(),
        }),
      });
      const list = (res.created || []).map((x) => x.key_code).join('\n');
      $('#generatedKeysText').value = list;
      $('#keysModal').classList.remove('hidden');
      toast(`Đã tạo ${(res.created || []).length} License Key!`);
      loadAdminOverview();
      loadAdminKeys();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#pfPricingType').addEventListener('change', updatePricingTypeUI);
  if ($('#pfCategory')) $('#pfCategory').addEventListener('change', updatePricingTypeUI);
  updatePricingTypeUI();

  $('#productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = $('#pfId').value.trim();
    const discordChannels = getSelectedDiscordChannels();
    const payload = {
      id: editId ? Number(editId) : undefined,
      name: $('#pfName').value.trim(),
      category: $('#pfCategory').value,
      pricing_type: $('#pfPricingType').value,
      badge_label: $('#pfBadgeLabel').value.trim(),
      slug: $('#pfSlug').value.trim(),
      price_month: $('#pfPriceMonth').value.trim(),
      price_year: $('#pfPriceYear').value.trim(),
      price_lifetime: $('#pfPriceLifetime').value.trim(),
      frameworks: $('#pfFrameworks').value.trim(),
      image_url: $('#pfImageUrl').value.trim(),
      video_url: $('#pfVideoUrl').value.trim(),
      description: $('#pfDesc').value.trim(),
      features: $('#pfFeatures').value.trim(),
      discordChannels,
      discordTargetChannel: $('#pfDiscordTarget').value.trim(),
      discordNote: $('#pfDiscordNote').value.trim(),
      partnerMeta: {
        discordInvite: $('#pfPartnerDiscord') ? $('#pfPartnerDiscord').value.trim() : '',
        ownerId: $('#pfPartnerOwner') ? $('#pfPartnerOwner').value.trim() : '',
        devId: $('#pfPartnerDev') ? $('#pfPartnerDev').value.trim() : '',
        openInfo: $('#pfPartnerOpen') ? $('#pfPartnerOpen').value.trim() : '',
      },
      fallbackWebhooks: { ...getLocalDiscordChannels(), ...readWebhookFormValues() },
    };
    try {
      const endpoint = editId ? '/api/admin/products/update' : '/api/admin/products/create';
      const res = await api(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      toast(editId ? 'Đã cập nhật sản phẩm!' : 'Đã đăng sản phẩm lên website!');
      showDiscordPostFeedback(res.discordResults);
      resetProductForm();
      await Promise.all([loadProducts(), loadAdminProducts()]);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#cancelEditProductBtn').addEventListener('click', resetProductForm);

  $('#teamForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = $('#tfId').value.trim();
    const payload = {
      id: editId ? Number(editId) : undefined,
      name: $('#tfName').value.trim(),
      role: $('#tfRole').value.trim(),
      role_color: $('#tfRoleColor').value,
      specialty: $('#tfSpecialty').value.trim(),
      avatar_url: $('#tfAvatar').value.trim(),
      discord_id: $('#tfDiscordId').value.trim(),
      discord_tag: $('#tfDiscordTag').value.trim(),
      sort_order: Number($('#tfOrder').value || 10),
    };
    try {
      const ep = editId ? '/api/admin/team/update' : '/api/admin/team/create';
      await api(ep, { method: 'POST', body: JSON.stringify(payload) });
      toast(editId ? 'Đã cập nhật thành viên Team!' : 'Đã thêm thành viên Team!');
      resetTeamForm();
      await Promise.all([loadTeam(), loadAdminTeam()]);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#cancelEditTeamBtn').addEventListener('click', resetTeamForm);
  $('#refreshTeamAdminBtn').addEventListener('click', loadAdminTeam);

  $('#webhookForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = readWebhookFormValues();
    saveLocalDiscordChannels(payload);
    try {
      await api('/api/admin/webhooks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast('Đã lưu cấu hình kênh Discord theo từng mục!');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#createBanForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/bans/create', {
        method: 'POST',
        body: JSON.stringify({
          playerName: $('#cbName').value.trim(),
          sourceServer: $('#cbServer').value.trim(),
          licenseId: $('#cbLicense').value.trim(),
          discordId: $('#cbDiscord').value.trim(),
          steamId: $('#cbSteam').value.trim(),
          durationMinutes: Number($('#cbDuration').value || 0),
          reason: $('#cbReason').value.trim(),
        }),
      });
      $('#createBanForm').reset();
      toast('Đã thêm Global Ban thành công!');
      loadAdminBans();
      loadAdminOverview();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#myCreateBanForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/my/bans/create', {
        method: 'POST',
        body: JSON.stringify({
          licenseKey: $('#mcbKeySelect').value,
          playerName: $('#mcbName').value.trim(),
          licenseId: $('#mcbLicense').value.trim(),
          discordId: $('#mcbDiscord').value.trim(),
          steamId: $('#mcbSteam').value.trim(),
          durationMinutes: Number($('#mcbDuration').value || 0),
          reason: $('#mcbReason').value.trim(),
        }),
      });
      $('#myCreateBanForm').reset();
      toast('Đã tạo lệnh Ban cho Server của bạn!');
      loadMyBans();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.body.addEventListener('click', async (e) => {
    const openResEl = e.target.closest('[data-open-resource]');
    if (openResEl) {
      openResourceDetailModal(openResEl.dataset.openResource);
      return;
    }

    const mediaThumbBtn = e.target.closest('#resModalThumbs .res-thumb-btn');
    if (mediaThumbBtn && activeResourceModalProduct) {
      setResourceModalMedia(mediaThumbBtn.dataset.mediaMode, activeResourceModalProduct);
      return;
    }

    const videoBtn = e.target.closest('[data-video-url]');
    if (videoBtn) {
      openVideoModal(videoBtn.dataset.videoUrl, videoBtn.dataset.videoTitle || '');
      return;
    }

    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) return copyText(copyBtn.dataset.copy);

    const setSrvBtn = e.target.closest('[data-set-srv]');
    if (setSrvBtn) {
      const nextName = prompt('Nhập Tên Server FiveM cho Key này:', setSrvBtn.dataset.curSrv || '');
      if (!nextName || !nextName.trim()) return;
      try {
        await api('/api/my/server-name', {
          method: 'POST',
          body: JSON.stringify({ id: Number(setSrvBtn.dataset.setSrv), serverName: nextName.trim() }),
        });
        toast('Đã cập nhật Tên Server cho Key!');
        loadMyKeys();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const myUnbanBtn = e.target.closest('[data-my-unban]');
    if (myUnbanBtn) {
      if (!confirm('Xác nhận gỡ Ban trên Server của bạn?')) return;
      try {
        const res = await api('/api/my/bans/unban', {
          method: 'POST',
          body: JSON.stringify({ id: Number(myUnbanBtn.dataset.myUnban) }),
        });
        toast(res.message || 'Đã gỡ Ban');
        loadMyBans();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const myResetBtn = e.target.closest('[data-my-reset]');
    if (myResetBtn) {
      if (!confirm('Xác nhận Reset IP cho key này?')) return;
      try {
        await api('/api/my/reset-ip', { method: 'POST', body: JSON.stringify({ id: Number(myResetBtn.dataset.myReset) }) });
        toast('Đã Reset IP thành công!');
        loadMyKeys();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const actBtn = e.target.closest('[data-key-act]');
    if (actBtn) {
      const action = actBtn.dataset.keyAct;
      const id = Number(actBtn.dataset.id);
      const mode = actBtn.dataset.mode;
      if (action === 'delete' && !confirm('Xóa vĩnh viễn License Key này?')) return;
      try {
        const res = await api('/api/admin/keys/action', {
          method: 'POST',
          body: JSON.stringify({ action, id, mode }),
        });
        toast(res.message || 'Đã cập nhật key');
        loadAdminKeys();
        loadAdminOverview();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const unbanBtn = e.target.closest('[data-unban]');
    if (unbanBtn) {
      if (!confirm('Xác nhận gỡ Global Ban này?')) return;
      try {
        const res = await api('/api/admin/bans/unban', {
          method: 'POST',
          body: JSON.stringify({ id: Number(unbanBtn.dataset.unban) }),
        });
        toast(res.message || 'Đã gỡ Global Ban');
        loadAdminBans();
        loadAdminOverview();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const editProdBtn = e.target.closest('[data-prod-edit]');
    if (editProdBtn) {
      const p = state.adminProducts.find((x) => x.id === Number(editProdBtn.dataset.prodEdit));
      if (p) fillProductForm(p);
      return;
    }

    const repostProdBtn = e.target.closest('[data-prod-repost]');
    if (repostProdBtn) {
      const channels = getSelectedDiscordChannels();
      const targetChannels = channels.length ? channels : ['auto_category'];
      try {
        const res = await api('/api/admin/products/repost', {
          method: 'POST',
          body: JSON.stringify({
            id: Number(repostProdBtn.dataset.prodRepost),
            discordChannels: targetChannels,
            discordTargetChannel: $('#pfDiscordTarget').value.trim(),
            discordNote: $('#pfDiscordNote').value.trim(),
            fallbackWebhooks: { ...getLocalDiscordChannels(), ...readWebhookFormValues() },
          }),
        });
        showDiscordPostFeedback(res.discordResults);
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const toggleProdBtn = e.target.closest('[data-prod-toggle]');
    if (toggleProdBtn) {
      const id = Number(toggleProdBtn.dataset.prodToggle);
      const nextActive = Number(toggleProdBtn.dataset.active) === 1 ? 0 : 1;
      try {
        await api('/api/admin/products/update', {
          method: 'POST',
          body: JSON.stringify({ id, active: nextActive }),
        });
        toast(nextActive ? 'Đã hiển thị sản phẩm trên cửa hàng' : 'Đã ẩn sản phẩm khỏi cửa hàng');
        await Promise.all([loadProducts(), loadAdminProducts()]);
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const delProdBtn = e.target.closest('[data-prod-delete]');
    if (delProdBtn) {
      if (!confirm('Xóa vĩnh viễn sản phẩm này khỏi website?')) return;
      try {
        const res = await api('/api/admin/products/delete', {
          method: 'POST',
          body: JSON.stringify({ id: Number(delProdBtn.dataset.prodDelete) }),
        });
        toast(res.message || 'Đã xóa sản phẩm');
        await Promise.all([loadProducts(), loadAdminProducts()]);
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const editTeamBtn = e.target.closest('[data-team-edit]');
    if (editTeamBtn) {
      const m = state.adminTeam.find((x) => x.id === Number(editTeamBtn.dataset.teamEdit));
      if (m) fillTeamForm(m);
      return;
    }

    const delTeamBtn = e.target.closest('[data-team-delete]');
    if (delTeamBtn) {
      if (!confirm('Xóa thành viên này khỏi đội ngũ Team?')) return;
      try {
        const res = await api('/api/admin/team/delete', {
          method: 'POST',
          body: JSON.stringify({ id: Number(delTeamBtn.dataset.teamDelete) }),
        });
        toast(res.message || 'Đã xóa thành viên');
        await Promise.all([loadTeam(), loadAdminTeam()]);
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  $('#refreshProductsAdminBtn').addEventListener('click', loadAdminProducts);

  $('#keySearch').addEventListener('input', loadAdminKeys);
  $('#keyFilterPlan').addEventListener('change', loadAdminKeys);
  $('#keyFilterStatus').addEventListener('change', loadAdminKeys);
  $('#banSearch').addEventListener('input', loadAdminBans);
  $('#banServerFilter').addEventListener('change', loadAdminBans);
  $('#myBanSearch').addEventListener('input', loadMyBans);
  $('#myBanServerFilter').addEventListener('change', loadMyBans);

  $('#refreshMyKeysBtn').addEventListener('click', loadMyKeys);
  $('#refreshMyBansBtn').addEventListener('click', loadMyBans);
  $('#refreshAdminBtn').addEventListener('click', () => { loadAdminOverview(); loadAdminKeys(); });
  $('#refreshBansBtn').addEventListener('click', loadAdminBans);
  $('#refreshAuditBtn').addEventListener('click', loadAdminOverview);

  const closeResBtn = $('#closeResModalBtn');
  if (closeResBtn) closeResBtn.addEventListener('click', closeResourceDetailModal);
  const resModal = $('#resourceDetailModal');
  if (resModal) {
    resModal.addEventListener('click', (e) => {
      if (e.target === resModal) closeResourceDetailModal();
    });
  }
  const copyResNameBtn = $('#resModalCopyNameBtn');
  if (copyResNameBtn) {
    copyResNameBtn.addEventListener('click', () => {
      if (activeResourceModalProduct) copyText(activeResourceModalProduct.name);
    });
  }

  const closeModal = () => $('#keysModal').classList.add('hidden');
  $('#closeModalBtn').addEventListener('click', closeModal);
  $('#closeModalBtn2').addEventListener('click', closeModal);
  $('#copyAllKeysBtn').addEventListener('click', () => copyText($('#generatedKeysText').value));

  $('#closeVideoModalBtn').addEventListener('click', closeVideoModal);
  $('#closeVideoModalBtn2').addEventListener('click', closeVideoModal);
  $('#videoModal').addEventListener('click', (e) => {
    if (e.target === $('#videoModal')) closeVideoModal();
  });
}

async function init() {
  bindEvents();
  await Promise.all([loadMe(), loadProducts(), loadTeam()]);
  const resParam = new URLSearchParams(location.search).get('resource');
  if (resParam) {
    const target = state.products.find(
      (p) => String(p.slug) === resParam || String(p.id) === resParam
    );
    if (target) {
      if (target.pricing_type !== 'subscription') switchTab('resources');
      openResourceDetailModal(target.id);
    }
  }
}

init();
