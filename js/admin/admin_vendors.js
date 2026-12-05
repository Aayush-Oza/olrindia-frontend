/* ============================================================
   OLR INDIA - ADMIN VENDORS PAGE JS
   Requires: admin-nav.js
   ============================================================ */

const state = { page: 1, hasMore: true, loading: false };
const PER_PAGE = 20;

// ── Custom select setup ───────────────────────────────────────
const CUSTOM_SELECT_MAP = {
  vendorPlanSelect: 'vendorPlanFilter',
  vendorFlagSelect: 'vendorFlagFilter',
};

function setupCustomSelect(wrapperId) {
  const wrapper  = document.getElementById(wrapperId);
  if (!wrapper) return;
  const btn      = wrapper.querySelector('.filter-custom-select-btn');
  const dropdown = wrapper.querySelector('.filter-custom-select-dropdown');
  const label    = btn.querySelector('span');
  const options  = wrapper.querySelectorAll('.filter-custom-select-option');
  const hiddenId = CUSTOM_SELECT_MAP[wrapperId];

  btn.addEventListener('click', e => {
    e.stopPropagation();
    document.querySelectorAll('.filter-custom-select-dropdown.open').forEach(d => {
      if (d !== dropdown) d.classList.remove('open');
    });
    dropdown.classList.toggle('open');
  });

  options.forEach(opt => {
    opt.addEventListener('click', () => {
      options.forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      label.textContent = opt.textContent;
      dropdown.classList.remove('open');
      if (hiddenId) document.getElementById(hiddenId).value = opt.dataset.value;
    });
  });
}

function resetCustomSelect(wrapperId) {
  const wrapper  = document.getElementById(wrapperId);
  if (!wrapper) return;
  const opts     = wrapper.querySelectorAll('.filter-custom-select-option');
  const label    = wrapper.querySelector('.filter-custom-select-btn span');
  const hiddenId = CUSTOM_SELECT_MAP[wrapperId];
  opts.forEach((o, i) => o.classList.toggle('active', i === 0));
  if (label) label.textContent = opts[0]?.textContent || '';
  if (hiddenId) document.getElementById(hiddenId).value = '';
}

document.addEventListener('click', () => {
  document.querySelectorAll('.filter-custom-select-dropdown.open')
    .forEach(d => d.classList.remove('open'));
});

// ── Load ──────────────────────────────────────────────────────
async function loadVendors(reset = true) {
  if (reset) { state.page = 1; state.hasMore = true; }
  if (state.loading || !state.hasMore) return;
  state.loading = true;

  const params = new URLSearchParams();
  const search = document.getElementById('vendorSearch')?.value.trim()      || '';
  const city   = document.getElementById('vendorCityFilter')?.value.trim()  || '';
  const area   = document.getElementById('vendorAreaFilter')?.value.trim()  || '';
  const st     = document.getElementById('vendorStateFilter')?.value.trim() || '';
  const plan   = document.getElementById('vendorPlanFilter')?.value         || '';
  const flag   = document.getElementById('vendorFlagFilter')?.value         || '';

  if (search) params.set('search', search);
  if (city)   params.set('city',   city);
  if (area)   params.set('area',   area);
  if (st)     params.set('state',  st);
  if (plan)   params.set('plan',   plan);
  if (flag)   params.set('flag',   flag);
  params.set('page',     state.page);
  params.set('per_page', PER_PAGE);

  const res = await apiRequest(`/auth/admin/vendors?${params}`, 'GET');
  state.loading = false;
  if (!res.success) return;

  state.hasMore = res.has_more;
  renderVendors(res.vendors, reset);
  renderActiveFilters();

  const wrap = document.getElementById('vendorLoadMoreWrap');
  if (wrap) wrap.style.display = state.hasMore ? 'block' : 'none';

  state.page = reset ? 2 : state.page + 1;
}

// ── Render ────────────────────────────────────────────────────
function renderVendors(vendors, reset = true) {
  const body = document.getElementById('vendorListBody');
  if (reset && (!vendors || vendors.length === 0)) {
    body.innerHTML = `<div class="admin-empty">No vendors found.</div>`;
    return;
  }

  const strikeBadge = (count) => count > 0
    ? `<span style="color:var(--c-error);font-weight:600;">${count} strike${count > 1 ? 's' : ''}</span>`
    : `<span style="color:var(--c-ink-faint);">None</span>`;

  const statusBadge = (active) => active
    ? `<span style="color:var(--c-success);font-weight:600;">Active</span>`
    : `<span style="color:var(--c-error);font-weight:600;">Suspended</span>`;

  const rows = vendors.map(v => `
    <tr class="admin-row-clickable" data-store-slug="${v.store_slug}">
      <td><strong>${v.name}</strong></td>
      <td>${v.email}</td>
      <td>${v.mobile}</td>
      <td>${v.city || '—'}</td>
      <td>${v.plan}</td>
      <td>${strikeBadge(v.strike_count)}</td>
      <td>${statusBadge(v.active)}</td>
      <td>${v.created_at}</td>
    </tr>`).join('');

  const cards = vendors.map(v => `
    <div class="admin-row-card admin-row-clickable" data-store-slug="${v.store_slug}">
      <div class="admin-row-card-top">
        <div><strong>${v.name}</strong><small>${v.email}</small></div>
      </div>
      <div class="admin-row-card-meta"><label>Mobile</label><span>${v.mobile}</span></div>
      <div class="admin-row-card-meta"><label>City</label><span>${v.city || '—'}</span></div>
      <div class="admin-row-card-meta"><label>Plan</label><span>${v.plan}</span></div>
      <div class="admin-row-card-meta"><label>Strikes</label><span>${strikeBadge(v.strike_count)}</span></div>
      <div class="admin-row-card-meta"><label>Status</label><span>${statusBadge(v.active)}</span></div>
      <div class="admin-row-card-meta"><label>Joined</label><span>${v.created_at}</span></div>
    </div>`).join('');

  if (reset) {
    body.innerHTML = `
      <div class="admin-table-wrap"><table class="admin-table">
        <thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>City</th><th>Plan</th><th>Strikes</th><th>Status</th><th>Joined</th></tr></thead>
        <tbody id="vendorTableBody">${rows}</tbody>
      </table></div>
      <div class="admin-row-cards" id="vendorCardsList">${cards}</div>`;
  } else {
    document.getElementById('vendorTableBody')?.insertAdjacentHTML('beforeend', rows);
    document.getElementById('vendorCardsList')?.insertAdjacentHTML('beforeend', cards);
  }

  body.querySelectorAll('.admin-row-clickable').forEach(el => {
    el.addEventListener('click', () => {
      window.location.href = `/vendor/${el.dataset.storeSlug}?admin=1`;
    });
  });
}

// ── Active filter chips ───────────────────────────────────────
const FLAG_LABELS = {
  active:    'Active only',
  flagged:   'Has strikes',
  suspended: 'Suspended',
};

function renderActiveFilters() {
  const container = document.getElementById('vendorActiveFilters');
  if (!container) return;

  const city = document.getElementById('vendorCityFilter')?.value.trim()  || '';
  const area = document.getElementById('vendorAreaFilter')?.value.trim()  || '';
  const st   = document.getElementById('vendorStateFilter')?.value.trim() || '';
  const plan = document.getElementById('vendorPlanFilter')?.value         || '';
  const flag = document.getElementById('vendorFlagFilter')?.value         || '';

  const chips = [];
  if (city) chips.push({ key: 'city',  label: `City: ${city}` });
  if (area) chips.push({ key: 'area',  label: `Area: ${area}` });
  if (st)   chips.push({ key: 'state', label: `State: ${st}`  });
  if (plan) chips.push({ key: 'plan',  label: `Plan: ${plan.charAt(0).toUpperCase() + plan.slice(1).replace('_', ' ')}` });
  if (flag) chips.push({ key: 'flag',  label: FLAG_LABELS[flag] });

  const badge = document.getElementById('vendorFilterCount');
  const btn   = document.getElementById('vendorFilterBtn');
  if (badge) {
    badge.textContent   = chips.length;
    badge.style.display = chips.length ? 'inline-flex' : 'none';
  }
  if (btn) btn.classList.toggle('has-filters', chips.length > 0);

  if (!chips.length) { container.innerHTML = ''; return; }

  container.innerHTML = chips.map(c => `
    <button class="active-chip" data-clear="${c.key}">${c.label}
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
    </button>`).join('');

  container.querySelectorAll('[data-clear]').forEach(chip => {
    chip.addEventListener('click', () => {
      const k = chip.dataset.clear;
      if (k === 'city')  document.getElementById('vendorCityFilter').value  = '';
      if (k === 'area')  document.getElementById('vendorAreaFilter').value  = '';
      if (k === 'state') document.getElementById('vendorStateFilter').value = '';
      if (k === 'plan')  resetCustomSelect('vendorPlanSelect');
      if (k === 'flag')  resetCustomSelect('vendorFlagSelect');
      loadVendors();
    });
  });
}

// ── Clear all filters ─────────────────────────────────────────
document.getElementById('vendorFilterClear')?.addEventListener('click', () => {
  document.getElementById('vendorCityFilter').value  = '';
  document.getElementById('vendorAreaFilter').value  = '';
  document.getElementById('vendorStateFilter').value = '';
  resetCustomSelect('vendorPlanSelect');
  resetCustomSelect('vendorFlagSelect');
  loadVendors();
});

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadAdminProfile();
  setupFilterSheet('vendor', ['vendorCityFilter', 'vendorAreaFilter', 'vendorStateFilter', 'vendorPlanFilter', 'vendorFlagFilter']);
  setupCustomSelect('vendorPlanSelect');
  setupCustomSelect('vendorFlagSelect');

  document.getElementById('vendorSearch')?.addEventListener('input', debounce(loadVendors, 400));
  document.getElementById('vendorFilterApplyBtn')?.addEventListener('click', () => {
    closeFilterSheet('vendor');
    loadVendors();
  });
  document.getElementById('vendorLoadMoreBtn')?.addEventListener('click', () => loadVendors(false));

  loadVendors();
});