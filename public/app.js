const state = {
  me: null,
  products: [],
  selectedPlan: 'monthly',
  selectedCategory: 'all',
  discordInvite: 'https://discord.gg/Bfd8FbmWSB',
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

function switchTab(tab) {
  $$('.nav-btn[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));

  if (tab === 'my-keys') loadMyKeys();
  if (tab === 'admin-keys') {
    loadAdminOverview();
    loadAdminKeys();
  }
  if (tab === 'admin-bans') loadAdminBans();
  if (tab === 'admin-audit') loadAdminOverview();
}

function renderProducts() {
  const grid = $('#productsGrid');
  const plan = state.selectedPlan;
  const cycleText = plan === 'lifetime' ? '/ vĩnh viễn' : plan === 'yearly' ? '/ năm (365 ngày)' : '/ tháng (30 ngày)';

  const filtered = state.selectedCategory === 'all'
    ? state.products
    : state.products.filter((p) => p.slug === state.selectedCategory);

  grid.innerHTML = filtered.map((p) => {
    const price = plan === 'lifetime' ? p.price_lifetime : plan === 'yearly' ? p.price_year : p.price_month;
    const featured = p.slug === 'zn-fullpack';
    const meta = PRODUCT_META[p.slug] || { frameworks: ['FiveM', 'Standalone'], ribbon: '' };
    const fwTags = meta.frameworks.map((fw) => `<span class="fw-tag">${esc(fw)}</span>`).join('');
    const features = (p.features || []).map((f) => `<li>${esc(f)}</li>`).join('');

    return `
      <div class="product-card ${featured ? 'featured' : ''}">
        <div class="product-visual">
          ${featured ? `<span class="featured-ribbon">${esc(meta.ribbon)}</span>` : ''}
          <span class="product-code-tag">${esc(p.slug.toUpperCase())}</span>
          <img src="/assets/badge.png" alt="ZUNO Badge" class="product-visual-badge" />
        </div>
        <div class="product-body">
          <div class="fw-tags">${fwTags}</div>
          <h3>${esc(p.name)}</h3>
          <p class="product-desc">${esc(p.description)}</p>
          <div class="product-price">
            <span class="price-amount">${esc(price)}</span>
            <span class="price-cycle">${cycleText}</span>
          </div>
          <ul class="feature-list">${features}</ul>
          <a href="${esc(state.discordInvite)}" target="_blank" rel="noopener" class="btn ${featured ? 'btn-chrome' : 'btn-primary'} full-width">
            Đặt mua gói ${plan === 'lifetime' ? 'Lifetime' : plan === 'yearly' ? 'Năm' : 'Tháng'} qua Discord
          </a>
        </div>
      </div>
    `;
  }).join('');
}

async function loadMe() {
  const data = await api('/api/me');
  state.me = data;
  state.discordInvite = data.discordInvite || state.discordInvite;
  $('#heroDiscordBtn').href = state.discordInvite;
  $('#communityDiscordBtn').href = state.discordInvite;

  const alertEl = $('#oauthAlert');
  if (!data.oauthConfigured) {
    alertEl.classList.remove('hidden');
    alertEl.innerHTML = `
      <strong>Chưa điền Discord Client Secret:</strong> Mở file <code>.env</code> trong thư mục website, điền <code>DISCORD_CLIENT_SECRET</code> và thêm Redirect URI <code>${esc(data.redirectUri)}</code> vào Discord Developer Portal rồi khởi động lại.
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

    $('#tabMyKeys').classList.remove('hidden');
    $('#heroLoginBtn').textContent = isAdmin ? 'Vào trang Quản trị Key' : 'Mở trang Key của tôi';
    $('#heroLoginBtn').href = '#';
    $('#heroLoginBtn').onclick = (e) => {
      e.preventDefault();
      switchTab(isAdmin ? 'admin-keys' : 'my-keys');
    };

    if (isAdmin) {
      $('#tabAdminKeys').classList.remove('hidden');
      $('#tabAdminBans').classList.remove('hidden');
      $('#tabAdminAudit').classList.remove('hidden');
    }
  }
}

async function loadProducts() {
  const data = await api('/api/products');
  state.products = data.products || [];
  renderProducts();
}

async function loadMyKeys() {
  const tbody = $('#myKeysBody');
  tbody.innerHTML = '<tr><td colspan="7" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api('/api/my/keys');
    const keys = data.keys || [];
    if (!keys.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted">Bạn chưa có License Key nào. Hãy nhập mã key ở khung bên trên để kích hoạt.</td></tr>';
      return;
    }
    tbody.innerHTML = keys.map((k) => {
      const used = Number(k.ip_resets_used || 0);
      const max = Number(k.max_ip_resets || 3);
      return `
        <tr>
          <td><strong>${esc(k.product_slug)}</strong></td>
          <td><span class="code-pill">${esc(k.key_code)}</span></td>
          <td>${planBadge(k.plan)}</td>
          <td>${statusBadge(k.status)}</td>
          <td>${esc(formatUnix(k.expires_at))}</td>
          <td>${k.bound_ip ? `<code>${esc(k.bound_ip)}</code>` : '<span class="muted">Chưa gắn IP</span>'}</td>
          <td>
            <div class="action-group">
              <button class="btn btn-xs btn-outline" data-copy="${esc(k.key_code)}">Copy</button>
              <button class="btn btn-xs btn-outline" data-my-reset="${k.id}">Reset IP (${used}/${max})</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted">${esc(err.message)}</td></tr>`;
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
  const q = encodeURIComponent($('#banSearch').value.trim());
  tbody.innerHTML = '<tr><td colspan="8" class="muted">Đang tải...</td></tr>';
  try {
    const data = await api(`/api/admin/bans?search=${q}`);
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
    $$('#categoryPills .cat-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderProducts();
  });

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

  $('#createBanForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/bans/create', {
        method: 'POST',
        body: JSON.stringify({
          playerName: $('#cbName').value.trim(),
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

  document.body.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) return copyText(copyBtn.dataset.copy);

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
    }
  });

  $('#keySearch').addEventListener('input', loadAdminKeys);
  $('#keyFilterPlan').addEventListener('change', loadAdminKeys);
  $('#keyFilterStatus').addEventListener('change', loadAdminKeys);
  $('#banSearch').addEventListener('input', loadAdminBans);

  $('#refreshMyKeysBtn').addEventListener('click', loadMyKeys);
  $('#refreshAdminBtn').addEventListener('click', () => { loadAdminOverview(); loadAdminKeys(); });
  $('#refreshBansBtn').addEventListener('click', loadAdminBans);
  $('#refreshAuditBtn').addEventListener('click', loadAdminOverview);

  const closeModal = () => $('#keysModal').classList.add('hidden');
  $('#closeModalBtn').addEventListener('click', closeModal);
  $('#closeModalBtn2').addEventListener('click', closeModal);
  $('#copyAllKeysBtn').addEventListener('click', () => copyText($('#generatedKeysText').value));
}

async function init() {
  bindEvents();
  await Promise.all([loadMe(), loadProducts()]);
}

init();
