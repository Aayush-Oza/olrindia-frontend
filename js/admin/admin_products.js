/* ============================================================
   OLR INDIA - ADMIN PRODUCTS PAGE JS
   Requires: admin-nav.js
   ============================================================ */

const state = { page: 1, hasMore: true, loading: false };
let pendingProductId = null;
const PER_PAGE = 20;

// ── Custom select setup ───────────────────────────────────────
const CUSTOM_SELECT_MAP = {
  listingTypeSelect: 'productListingTypeFilter',
  statusSelect:      'productStatusFilter',
  reviewedSelect:    'productReviewedFilter',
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
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper) return;
  const opts    = wrapper.querySelectorAll('.filter-custom-select-option');
  const label   = wrapper.querySelector('.filter-custom-select-btn span');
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
async function loadProducts(reset = true) {
  if (reset) { state.page = 1; state.hasMore = true; }
  if (state.loading || !state.hasMore) return;
  state.loading = true;

  const params      = new URLSearchParams();
  const search      = document.getElementById('productSearch')?.value.trim() || '';
  const status      = document.getElementById('productStatusFilter')?.value      || '';
  const reviewed    = document.getElementById('productReviewedFilter')?.value    || '';
  const listingType = document.getElementById('productListingTypeFilter')?.value || '';

  if (search)      params.set('search',       search);
  if (status)      params.set('status',       status);
  if (reviewed)    params.set('reviewed',     reviewed);
  if (listingType) params.set('listing_type', listingType);
  params.set('page',     state.page);
  params.set('per_page', PER_PAGE);

  const res = await apiRequest(`/auth/admin/products?${params}`, 'GET');
  state.loading = false;
  if (!res.success) return;

  state.hasMore = res.has_more;
  renderProducts(res.products, reset);
  renderActiveFilters();

  const wrap = document.getElementById('productLoadMoreWrap');
  if (wrap) wrap.style.display = state.hasMore ? 'block' : 'none';

  state.page = reset ? 2 : state.page + 1;
}

// ── Render ────────────────────────────────────────────────────
function renderProducts(products, reset = true) {
  const body = document.getElementById('productListBody');
  if (reset && (!products || products.length === 0)) {
    body.innerHTML = `<div class="admin-empty">No products found.</div>`;
    return;
  }

  const listingChip = (type) => type === 'sell'
    ? `<span class="listing-type-chip chip-sell">Sell</span>`
    : `<span class="listing-type-chip chip-rent">Rent</span>`;

  const rows = products.map(p => {
    const url = `/product/${p.slug}?admin=1`;
    const img = p.image
      ? `<img src="${p.image}" class="admin-thumb" alt="${p.name}">`
      : `<div class="admin-thumb"></div>`;
    return `<tr>
      <td><a href="${url}">${img}</a></td>
      <td>
        <a href="${url}" style="text-decoration:none;color:inherit;">
          <strong>${p.name}</strong><br>
          <small>${p.category}</small><br>
          ${listingChip(p.listing_type)}
        </a>
      </td>
      <td>${p.vendor_name}</td>
      <td>${p.city || '—'}</td>
      <td>${p.active
        ? '<span style="color:var(--c-success);font-weight:600;">Live</span>'
        : '<span style="color:var(--c-error);font-weight:600;">Inactive</span>'
      }</td>
      <td>
        <button class="admin-action-btn danger" data-action="remove-product" data-id="${p.id}" data-slug="${p.slug}">Remove</button>
      </td>
    </tr>`;
  }).join('');

  const cards = products.map(p => {
    const url = `/product?slug=${p.slug}&admin=1`;
    const img = p.image
      ? `<img src="${p.image}" class="admin-thumb" alt="${p.name}">`
      : `<div class="admin-thumb"></div>`;
    return `<div class="admin-row-card">
      <div class="admin-row-card-top">
        <a href="${url}">${img}</a>
        <a href="${url}">
          <strong>${p.name}</strong>
          <small>${p.category}</small>
          ${listingChip(p.listing_type)}
        </a>
      </div>
      <div class="admin-row-card-meta"><label>Vendor</label><span>${p.vendor_name}</span></div>
      <div class="admin-row-card-meta"><label>City</label><span>${p.city || '—'}</span></div>
      <div class="admin-row-card-meta"><label>Status</label><span>${p.active ? 'Live' : 'Inactive'}</span></div>
      <div class="admin-row-card-actions">
        <button class="admin-action-btn danger" data-action="remove-product" data-id="${p.id}" data-slug="${p.slug}">Remove</button>
      </div>
    </div>`;
  }).join('');

  if (reset) {
    body.innerHTML = `
      <div class="admin-table-wrap"><table class="admin-table">
        <thead><tr><th>Image</th><th>Product</th><th>Vendor</th><th>City</th><th>Status</th><th>Action</th></tr></thead>
        <tbody id="productTableBody">${rows}</tbody>
      </table></div>
      <div class="admin-row-cards" id="productCardsList">${cards}</div>`;
  } else {
    document.getElementById('productTableBody')?.insertAdjacentHTML('beforeend', rows);
    document.getElementById('productCardsList')?.insertAdjacentHTML('beforeend', cards);
  }
}

// ── Active filter chips ───────────────────────────────────────
const LABELS = {
  listing_type: { rent: 'Rent only',     sell: 'Sell only'      },
  status:       { active: 'Live only',   inactive: 'Inactive only' },
  reviewed:     { viewed: 'Viewed only', unviewed: 'Unviewed only' },
};

function renderActiveFilters() {
  const container   = document.getElementById('productActiveFilters');
  if (!container) return;

  const listingType = document.getElementById('productListingTypeFilter')?.value || '';
  const status      = document.getElementById('productStatusFilter')?.value      || '';
  const reviewed    = document.getElementById('productReviewedFilter')?.value    || '';

  const chips = [];
  if (listingType) chips.push({ key: 'listing_type', label: LABELS.listing_type[listingType] });
  if (status)      chips.push({ key: 'status',       label: LABELS.status[status] });
  if (reviewed)    chips.push({ key: 'reviewed',     label: LABELS.reviewed[reviewed] });

  const badge = document.getElementById('productFilterCount');
  const btn   = document.getElementById('productFilterBtn');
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
      const key = chip.dataset.clear;
      if (key === 'listing_type') resetCustomSelect('listingTypeSelect');
      if (key === 'status')       resetCustomSelect('statusSelect');
      if (key === 'reviewed')     resetCustomSelect('reviewedSelect');
      loadProducts();
    });
  });
}

// ── Remove product modal ──────────────────────────────────────
const removeModal  = document.getElementById('removeProductModal');
const removeReason = document.getElementById('removeReasonInput');

document.getElementById('productListBody')?.addEventListener('click', e => {
  const btn = e.target.closest('button[data-action="remove-product"]');
  if (!btn) return;
  pendingProductId   = btn.dataset.id;
  removeReason.value = '';
  removeModal.classList.add('is-open');
});

document.getElementById('removeProductCancel')?.addEventListener('click', () => removeModal.classList.remove('is-open'));

document.getElementById('removeProductConfirm')?.addEventListener('click', async () => {
  const reason = removeReason.value.trim();
  if (!reason) { showToast('Please explain why this listing is being removed.', 'error'); return; }
  const res = await apiRequest(`/auth/admin/products/${pendingProductId}/remove`, 'POST', { reason });
  removeModal.classList.remove('is-open');
  if (res.success) {
    showToast(res.auto_suspended
      ? 'Product removed. Vendor reached 3 strikes and was auto-suspended.'
      : `Product removed. Vendor now has ${res.strike_count} strike(s).`, 'success');
    loadProducts();
  } else {
    showToast(res.message || 'Failed to remove product.', 'error');
  }
});

// ── Clear all filters ─────────────────────────────────────────
document.getElementById('productFilterClear')?.addEventListener('click', () => {
  resetCustomSelect('listingTypeSelect');
  resetCustomSelect('statusSelect');
  resetCustomSelect('reviewedSelect');
  loadProducts();
});

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadAdminProfile();
  setupFilterSheet('product', ['productListingTypeFilter', 'productStatusFilter', 'productReviewedFilter']);
  setupCustomSelect('listingTypeSelect');
  setupCustomSelect('statusSelect');
  setupCustomSelect('reviewedSelect');

  document.getElementById('productSearch')?.addEventListener('input', debounce(loadProducts, 400));
  document.getElementById('productFilterApply')?.addEventListener('click', () => {
    closeFilterSheet('product');
    loadProducts();
  });
  document.getElementById('productLoadMoreBtn')?.addEventListener('click', () => loadProducts(false));

  loadProducts();
});