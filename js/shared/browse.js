/* ============================================================
   OLR INDIA – BROWSE SHARED JS
   Fixes in this version (on top of the previous Nominatim fixes):
   · BUG FIX: category chip removal / "clear filters" now also
     resets the custom category dropdown's visible label + active
     state (previously only the hidden <select> was cleared, so
     the filter sheet kept showing the old category visually).
   · BUG FIX: manually editing the city text after picking a
     dropdown suggestion no longer filters using the old,
     stale lat/lng from the previously-picked suggestion.
   · BUG FIX: the "close dropdown on outside click" listener was
     being re-registered every time categories reloaded (tab
     switch, page load, etc.), leaking duplicate listeners. Now
     registered exactly once.
   · BUG FIX: bsCurrentPage (used for infinite scroll) is now
     reset to 1 whenever filters/category/search change, so
     infinite scroll doesn't resume from a stale page number.
   · BUG FIX: removing the price chip now also resets the price
     hint text/error state, instead of leaving a stale error
     message visible.
   · CHANGE: category card colors are no longer tied to specific
     category names (CAT_COLORS dict). They're now picked from a
     fixed palette based on the card's position in the grid, so
     any category (including ones not explicitly listed before)
     gets a color, and nothing needs to be kept in sync with the
     category list.
   · ADDITION: bsNavigateToCategory() — a new, separate function
     for navigating to a real /category/<slug> URL. Only used by
     index.js (public homepage), which now passes it as the click
     handler name to bsRenderCatGrid() instead of 'bsEnterCategory'.
     user/browse.js and vendor-browse.js are UNCHANGED — they still
     pass 'bsEnterCategory', so their category cards keep filtering
     in-place exactly as before. bsEnterCategory() itself is not
     modified at all.
   · BUG FIX: bsBuildPriceLabel() now renders area-priced listings
     (Properties / Warehouse & Storage) correctly. These carry a
     full phrase in price_label ("total (5 bigha)", "per sqft")
     instead of a short rate word ("day", "hour"), so the old
     rent-style "₹X / <price_label>" format read wrong for them
     (a stray "/" before a whole phrase). Area-priced listings are
     now shown as "₹X <price_label>" with no slash, independent of
     listing_type (rent vs sell), since a Properties/Warehouse
     listing can be either and still uses area pricing either way.
     NOTE: this assumes the public products API's price_label for
     an area-priced listing is a full phrase like "total (...)" or
     "per sqft" — i.e. the same convention as Product.to_dict_card()
     in models/vendor.py. If the public endpoint serializes these
     listings differently, this function's detection (checking for
     "total" / "per " in price_label) needs to match that instead.
============================================================ */

// ── Shared state ───────────────────────────────────────────────
let bsActiveTab = 'all';

let bsActiveFilters = {
  category: '',
  city: '',
  priceType: '',
  condition: '',
  priceMin: 0,
  priceMax: Infinity,
};

let bsCurrentPage = 1;
let bsTotalProducts = 0;
let bsHasMore = false;
let bsIsLoadingMore = false;
let bsSentinel = null;
let bsScrollObserver = null;

// ── User location (GPS or picked from autocomplete) ────────────
let bsUserLat = null;
let bsUserLng = null;
let bsAreaCategories = new Set();
let bsCategoryRentTypes = {}; // { "Car": ["day","km"], "Properties": ["day","month"], ... }

// Set by page-specific file
let cfg = {};

// Callbacks page-specific file must provide
let onLoadHomepage = null;
let onLoadProducts = null;
let onWishBtn = null;
let onProductCardHTML = null;

// Tracks whether the outside-click-closes-dropdown listener has
// already been registered, so we never attach it twice.
let _catDropdownOutsideClickBound = false;

// ── Init ──────────────────────────────────────────────────────
function browseSharedInit(pageCfg, callbacks) {
  cfg = pageCfg;
  onLoadHomepage = callbacks.loadHomepage;
  onLoadProducts = callbacks.loadProducts;
  onWishBtn = callbacks.wishBtn || null;
  onProductCardHTML = callbacks.productCardHTML;
  _bindFilterEvents();
}

// ── Reset the page counter used for infinite scroll ─────────────
// Call this any time a fresh product list is about to be loaded
// (filters changed, category entered, search typed, cleared, etc.)
// so scrolling doesn't resume from a stale page index.
function bsResetPagination() {
  bsCurrentPage = 1;
  bsHasMore = false;
  bsIsLoadingMore = false;
  if (bsScrollObserver) { bsScrollObserver.disconnect(); bsScrollObserver = null; }
  bsSentinel?.remove();
  bsSentinel = null;
}

// ── Tab switching ─────────────────────────────────────────────
function bsSwitchTab(tab) {
  if (tab === bsActiveTab) return;
  bsActiveTab = tab;
  document.getElementById(cfg.tabAllId).classList.toggle('active', tab === 'all');
  document.getElementById(cfg.tabRentId).classList.toggle('active', tab === 'rent');
  document.getElementById(cfg.tabBuyId).classList.toggle('active', tab === 'sell');
  document.getElementById(cfg.filterGroupPriceTypeId).style.display = tab === 'rent' ? '' : 'none';
  document.getElementById(cfg.filterGroupConditionId).style.display = tab === 'sell' ? '' : 'none';
  bsResetFilters(false);
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();
  bsResetPagination();
  onLoadHomepage();
}

// ── Filter reset ──────────────────────────────────────────────
function bsResetFilters(reload = true) {
  bsActiveFilters = { category: '', city: '', priceType: '', condition: '', priceMin: 0, priceMax: Infinity };
  document.getElementById(cfg.filterCategoryId).value = '';
  bsResetCategoryDropdownUI();
  document.getElementById(cfg.filterCityId).value = '';
  document.getElementById(cfg.filterConditionId).value = '';
  document.getElementById(cfg.filterPriceMinId).value = '';
  document.getElementById(cfg.filterPriceMaxId).value = '';
  bsResetPriceHint();
  document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b => b.classList.remove('active'));
  bsUserLat = null;
  bsUserLng = null;
  if (reload) { bsResetPagination(); onLoadHomepage(); }
}

// ── Price hint reset helper ─────────────────────────────────────
function bsResetPriceHint() {
  const hint = document.getElementById(cfg.filterPriceHintId);
  if (!hint) return;
  hint.textContent = 'Enter a min or max to filter by price.';
  hint.classList.remove('error');
}

// ── Reset the custom category dropdown's visible state ──────────
// The custom dropdown (#filterCategoryDropdown / #filterCategoryLabel)
// is a separate visual layer from the hidden <select> that actually
// holds the filter value. Clearing the <select> alone leaves the
// filter sheet showing the old category label — this keeps both in sync.
function bsResetCategoryDropdownUI() {
  const label = document.getElementById('filterCategoryLabel');
  if (label) label.textContent = 'All categories';
  document.querySelectorAll('#filterCategoryDropdown .filter-custom-select-option')
    .forEach(o => o.classList.toggle('active', o.dataset.value === ''));
}

function bsSyncAreaCategoryFilter(category) {
  const isAreaCategory = bsAreaCategories.has(category);
  if (isAreaCategory) {
    bsActiveFilters.priceType = '';
    bsActiveFilters.condition = '';
    document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b => b.classList.remove('active'));
    if (cfg.filterConditionId) {
      const condition = document.getElementById(cfg.filterConditionId);
      if (condition) condition.value = '';
    }
  }
  const priceGroup = document.getElementById(cfg.filterGroupPriceTypeId);
  const conditionGroup = document.getElementById(cfg.filterGroupConditionId);
  if (bsActiveTab === 'rent' && priceGroup) {
    priceGroup.style.display = isAreaCategory ? 'none' : '';
  }
  if (bsActiveTab === 'sell' && conditionGroup) {
    conditionGroup.style.display = isAreaCategory ? 'none' : '';
  }

  // Only show the rate buttons (hour/km/day/month) a vendor could actually
  // have filled in for this category — e.g. Car shows only Day/Km, no
  // category selected shows all. Mirrors backend's rent_price_types.
  if (!isAreaCategory) {
    const allowed = category ? (bsCategoryRentTypes[category] || []) : null;
    document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b => {
      const show = !allowed || allowed.includes(b.dataset.type);
      b.style.display = show ? '' : 'none';
      if (!show && b.classList.contains('active')) {
        b.classList.remove('active');
        bsActiveFilters.priceType = '';
      }
    });
  }
}

function bsSyncFilterSheetUI() {
  document.getElementById(cfg.filterCategoryId).value = bsActiveFilters.category;
  const dropdown = document.getElementById('filterCategoryDropdown');
  const label = document.getElementById('filterCategoryLabel');
  if (dropdown) {
    dropdown.querySelectorAll('.filter-custom-select-option').forEach(o =>
      o.classList.toggle('active', o.dataset.value === bsActiveFilters.category));
    const match = dropdown.querySelector(
      `.filter-custom-select-option[data-value="${CSS.escape(bsActiveFilters.category)}"]`
    );
    if (label) label.textContent = match ? match.textContent : 'All categories';
  }

  document.getElementById(cfg.filterCityId).value = bsActiveFilters.city;

  document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b =>
    b.classList.toggle('active', b.dataset.type === bsActiveFilters.priceType));

  const condEl = document.getElementById(cfg.filterConditionId);
  if (condEl) condEl.value = bsActiveFilters.condition;

  document.getElementById(cfg.filterPriceMinId).value =
    bsActiveFilters.priceMin > 0 ? bsActiveFilters.priceMin : '';
  document.getElementById(cfg.filterPriceMaxId).value =
    bsActiveFilters.priceMax < Infinity ? bsActiveFilters.priceMax : '';
  bsResetPriceHint();

  bsSyncAreaCategoryFilter(bsActiveFilters.category);
}

// ── Category dropdown ─────────────────────────────────────────
function bsPopulateCategoryDropdown(categories) {
  bsAreaCategories = new Set(
    (categories || []).filter(c => c.uses_area_pricing).map(c => c.name)
  );
  bsCategoryRentTypes = Object.fromEntries(
    (categories || []).map(c => [c.name, c.rent_price_types || []])
  );
  // keep hidden select in sync for JS compatibility
  const sel = document.getElementById(cfg.filterCategoryId);
  if (sel) {
    sel.innerHTML = '<option value="">All categories</option>' +
      categories.map(c => `<option value="${c.name}">${c.name}</option>`).join('');
  }

  // populate custom dropdown
  const dropdown = document.getElementById('filterCategoryDropdown');
  const btn = document.getElementById('filterCategoryBtn');
  const label = document.getElementById('filterCategoryLabel');
  if (!dropdown) return;

  dropdown.innerHTML = `<div class="filter-custom-select-option active" data-value="">All categories</div>` +
    categories.map(c => `<div class="filter-custom-select-option" data-value="${c.name}">${c.name}</div>`).join('');

  // Re-apply the currently active category selection's label/active
  // state, in case this dropdown is being rebuilt (e.g. tab switch)
  // while a category filter is already set.
  if (bsActiveFilters.category) {
    const match = dropdown.querySelector(
      `.filter-custom-select-option[data-value="${CSS.escape(bsActiveFilters.category)}"]`
    );
    if (match) {
      dropdown.querySelectorAll('.filter-custom-select-option').forEach(o => o.classList.remove('active'));
      match.classList.add('active');
      if (label) label.textContent = match.textContent;
    }
  }

  // toggle dropdown
  if (btn) {
    btn.onclick = () => {
      dropdown.classList.toggle('open');
    };
  }

  // option click
  dropdown.querySelectorAll('.filter-custom-select-option').forEach(opt => {
    opt.addEventListener('click', () => {
      const val = opt.dataset.value;
      if (label) label.textContent = opt.textContent;
      sel.value = val;
      dropdown.querySelectorAll('.filter-custom-select-option').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      dropdown.classList.remove('open');
      bsSyncAreaCategoryFilter(val);
    });
  });

  // close on outside click — bind exactly once, not on every repopulate
  if (!_catDropdownOutsideClickBound) {
    document.addEventListener('click', e => {
      const dd = document.getElementById('filterCategoryDropdown');
      if (!dd) return;
      if (!document.getElementById('filterCategoryWrap')?.contains(e.target)) {
        dd.classList.remove('open');
      }
    });
    _catDropdownOutsideClickBound = true;
  }
}

// ── Skeleton card HTML ────────────────────────────────────────
function bsSkeletonCardHTML() {
  return `<div class="skeleton-card">
    <div class="skeleton-img"></div>
    <div class="skeleton-body">
      <div class="skeleton-line skeleton-line-sm"></div>
      <div class="skeleton-line skeleton-line-md"></div>
      <div class="skeleton-line skeleton-line-lg"></div>
      <div class="skeleton-line skeleton-line-xs"></div>
    </div>
  </div>`;
}

// ── Build API params ──────────────────────────────────────────
function bsBuildParams(page, perPage) {
  const q = document.getElementById(cfg.searchId).value.trim();
  const params = new URLSearchParams({ page, per_page: perPage });
  if (bsActiveTab !== 'all') params.set('listing_type', bsActiveTab);
  if (bsActiveFilters.category) params.set('category', bsActiveFilters.category);
  if (bsActiveFilters.city) params.set('city', bsActiveFilters.city);
  if (bsActiveTab === 'rent') {
    if (bsActiveFilters.priceType) params.set('price_type', bsActiveFilters.priceType);
    if (bsActiveFilters.priceMin > 0) params.set('price_min', bsActiveFilters.priceMin);
    if (bsActiveFilters.priceMax < Infinity) params.set('price_max', bsActiveFilters.priceMax);
  } else if (bsActiveTab === 'sell') {
    if (bsActiveFilters.condition) params.set('condition', bsActiveFilters.condition);
    if (bsActiveFilters.priceMin > 0) params.set('price_min', bsActiveFilters.priceMin);
    if (bsActiveFilters.priceMax < Infinity) params.set('price_max', bsActiveFilters.priceMax);
  } else {
    // "all" tab — price range now also enforced server-side (see public.py)
    if (bsActiveFilters.priceMin > 0) params.set('price_min', bsActiveFilters.priceMin);
    if (bsActiveFilters.priceMax < Infinity) params.set('price_max', bsActiveFilters.priceMax);
  }
  if (q) params.set('search', q);
  if (bsUserLat !== null && bsUserLng !== null) {
    params.set('user_lat', bsUserLat);
    params.set('user_lng', bsUserLng);
  }
  return params;
}

// ── Render products ───────────────────────────────────────────
function bsRenderProducts(products) {
  const grid = document.getElementById(cfg.productGridId);
  const countEl = document.getElementById(cfg.productsCountId);
  if (products.length === 0) {
    countEl.textContent = '';
    grid.innerHTML = `
      <div class="grid-empty" style="grid-column:1/-1">
        <div style="font-size:44px;margin-bottom:10px;">🔍</div>
        <h3>No products found</h3>
        <p>Try different filters or search terms.</p>
        <button onclick="bsClearAllFilters()" style="margin-top:12px;padding:9px 22px;border-radius:var(--r-md);background:var(--grad-brand);color:#fff;border:none;font-weight:600;cursor:pointer;font-family:var(--font-display);">Clear filters</button>
      </div>`;
    return;
  }
  countEl.textContent = `${bsTotalProducts} product${bsTotalProducts !== 1 ? 's' : ''}`;
  grid.innerHTML = products.map(p => onProductCardHTML(p)).join('');
}

// ── Append next batch (infinite scroll) ───────────────────────
async function bsAppendNextBatch() {
  if (bsIsLoadingMore || !bsHasMore) return;
  bsIsLoadingMore = true;

  document.getElementById('bsScrollSentinel')?.remove();
  document.querySelector('.bs-scroll-end-msg')?.remove();

  const grid = document.getElementById('bsHomeProdGrid') || document.getElementById(cfg.productGridId);
  const skeletonWrapper = document.createElement('div');
  skeletonWrapper.id = 'bsSkeletonBatch';
  skeletonWrapper.style.cssText = 'display:contents';
  skeletonWrapper.innerHTML = Array(10).fill(bsSkeletonCardHTML()).join('');
  grid.appendChild(skeletonWrapper);

  bsCurrentPage++;
  try {
    const res = await apiRequest(`/products/public?${bsBuildParams(bsCurrentPage, 20)}`, 'GET');
    skeletonWrapper.remove();
    if (res.success) {
      bsHasMore = res.has_more;
      bsTotalProducts = res.total;
      res.products.forEach(p => grid.insertAdjacentHTML('beforeend', onProductCardHTML(p)));
      setTimeout(() => window.retranslateDynamic?.(), 600);
    }
  } catch {
    skeletonWrapper.remove();
    bsCurrentPage--;
    toastError('Failed to load more products.');
  }
  bsIsLoadingMore = false;
  setTimeout(() => bsAttachSentinel(), 300);
}

// ── Sentinel ──────────────────────────────────────────────────
function bsAttachSentinel() {
  if (bsScrollObserver) { bsScrollObserver.disconnect(); bsScrollObserver = null; }
  bsSentinel?.remove();

  const grid = document.getElementById('bsHomeProdGrid') || document.getElementById(cfg.productGridId);
  if (!bsHasMore) {
    if (bsTotalProducts > 20)
      return;
  }
  grid.insertAdjacentHTML('beforeend', `<div id="bsScrollSentinel" style="grid-column:1/-1;height:40px;"></div>`);
  bsSentinel = document.getElementById('bsScrollSentinel');
  bsScrollObserver = new IntersectionObserver(entries => {
    if (entries[0].isIntersecting) bsAppendNextBatch();
  }, { rootMargin: '200px' });
  bsScrollObserver.observe(bsSentinel);
}

// ── Price label ───────────────────────────────────────────────
// Area-priced listings (Properties / Warehouse & Storage) carry a full
// phrase in price_label — "total (5 bigha)" or "per sqft" — instead of a
// short rate word like "day"/"hour". Detect that and render without the
// "/ " separator used for normal rent rates, since the phrase already
// reads correctly on its own. This check is independent of listing_type:
// a Properties listing can be rent or sell and still be area-priced.
function _bsIsAreaPriceLabel(label) {
  if (!label) return false;
  return label.startsWith('total') || label.startsWith('per ');
}

function bsBuildPriceLabel(p) {
  if (p.category === 'Properties' || p.category === 'Warehouse & Storage' ||
      p.area_value || p.area_unit || p.total_price || p.price_per_area) {
    if (p.total_price || p.price_val && p.price_label?.startsWith('total')) {
      const value = p.total_price || p.price_val;
      const label = p.price_label || (
        p.area_value && p.area_unit ? `total (${p.area_value} ${p.area_unit})` : 'total'
      );
      return `₹${value} <span>${label}</span>`;
    }
    if (p.price_per_area || p.price_val && p.price_label?.startsWith('per ')) {
      const value = p.price_per_area || p.price_val;
      const label = p.price_label || `per ${p.area_unit || 'unit'}`;
      return `₹${value} <span>${label}</span>`;
    }
  }
  if (!p.price_val)
    return `<span style="color:var(--c-ink-faint);font-size:12px;">${p.listing_type === 'sell' ? 'Price not set' : 'Price not available'}</span>`;

  if (_bsIsAreaPriceLabel(p.price_label)) {
    return `₹${p.price_val} <span>${p.price_label}</span>`;
  }
  if (p.listing_type === 'sell')
    return `₹${p.price_val}`;
  return `₹${p.price_val} <span>/ ${p.price_label}</span>`;
}

// ── Open product page ─────────────────────────────────────────
function bsOpenProduct(slug, category, city) {
  if (!slug) return;
  window.location.href = `/product/${slug}`;
}

// ── Condition label ───────────────────────────────────────────
function bsConditionLabel(val) {
  return {
    new: 'New',
    like_new: 'Like New',
    good: 'Good',
    fair: 'Fair',
    'New': 'New',
    'Used - Like New': 'Like New',
    'Used - Good': 'Good',
    'Used - Fair': 'Fair',
  }[val] || val;
}

// ── Clear all filters ─────────────────────────────────────────
function bsClearAllFilters() {
  document.getElementById(cfg.searchId).value = '';
  bsResetFilters(false);
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();
  bsResetPagination();
  onLoadHomepage();
}

// ── Filter badge ──────────────────────────────────────────────
function bsUpdateFilterBadge() {
  let count = 0;
  if (bsActiveFilters.category) count++;
  if (bsActiveFilters.city) count++;
  if (bsActiveFilters.priceType) count++;
  if (bsActiveFilters.condition) count++;
  if (bsActiveFilters.priceMin > 0 || bsActiveFilters.priceMax < Infinity) count++;
  const badge = document.getElementById(cfg.filterCountBadgeId);
  badge.style.display = count ? 'inline-flex' : 'none';
  badge.textContent = count;
  document.getElementById(cfg.filterBtnId).classList.toggle('has-filters', count > 0);
}

// ── Filter chips ──────────────────────────────────────────────
function bsRenderActiveFilterChips() {
  const el = document.getElementById(cfg.activeFiltersId);
  const chips = [];
  if (bsActiveFilters.category) chips.push({ label: bsActiveFilters.category, key: 'category' });
  if (bsActiveFilters.city) chips.push({ label: `📍 ${bsActiveFilters.city}`, key: 'city' });
  if (bsActiveFilters.priceType) chips.push({ label: `⏱ ${bsActiveFilters.priceType}`, key: 'priceType' });
  if (bsActiveFilters.condition) chips.push({ label: `🏷 ${bsConditionLabel(bsActiveFilters.condition)}`, key: 'condition' });
  if (bsActiveFilters.priceMin > 0 || bsActiveFilters.priceMax < Infinity)
    chips.push({ label: `₹${bsActiveFilters.priceMin}–${bsActiveFilters.priceMax === Infinity ? '∞' : bsActiveFilters.priceMax}`, key: 'price' });
  el.innerHTML = chips.map(c =>
    `<button class="${cfg.activeChipClass}" onclick="bsRemoveFilter('${c.key}')">${c.label} ✕</button>`
  ).join('');
}

function bsRemoveFilter(key) {
  if (key === 'category') {
    bsActiveFilters.category = '';
    document.getElementById(cfg.filterCategoryId).value = '';
    bsResetCategoryDropdownUI();
  }
  if (key === 'city') {
    bsActiveFilters.city = '';
    document.getElementById(cfg.filterCityId).value = '';
    bsUserLat = null;
    bsUserLng = null;
  }
  if (key === 'priceType') { bsActiveFilters.priceType = ''; document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b => b.classList.remove('active')); }
  if (key === 'condition') { bsActiveFilters.condition = ''; document.getElementById(cfg.filterConditionId).value = ''; }
  if (key === 'price') {
    bsActiveFilters.priceMin = 0;
    bsActiveFilters.priceMax = Infinity;
    document.getElementById(cfg.filterPriceMinId).value = '';
    document.getElementById(cfg.filterPriceMaxId).value = '';
    bsResetPriceHint();
  }
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();
  bsResetPagination();
  const hasAny = bsActiveFilters.category || bsActiveFilters.city || bsActiveFilters.priceType ||
    bsActiveFilters.condition || bsActiveFilters.priceMin > 0 || bsActiveFilters.priceMax < Infinity ||
    document.getElementById(cfg.searchId).value.trim();
  if (!hasAny) onLoadHomepage(); else bsApplyFilters();
}

// ── Apply filters ─────────────────────────────────────────────
function bsApplyFilters() {
  const homeSection = document.getElementById('bsHomeSection');
  if (homeSection) homeSection.style.display = 'none';
  const grid = document.getElementById(cfg.productGridId);
  grid.style.display = 'grid';
  document.getElementById(cfg.productsTitleId).textContent =
    bsActiveFilters.category ||
    (document.getElementById(cfg.searchId).value.trim() ? 'Search Results' : 'All Products');
  bsResetPagination();
  onLoadProducts(true);
}

// ── Enter a category ──────────────────────────────────────────
function bsEnterCategory(cat) {
  bsActiveFilters.category = cat;
  document.getElementById(cfg.filterCategoryId).value = cat;
  document.getElementById(cfg.productsCountId).textContent = '';
  const homeSection = document.getElementById('bsHomeSection');
  if (homeSection) homeSection.style.display = 'none';
  document.getElementById(cfg.productGridId).style.display = 'grid';
  document.getElementById(cfg.productsTitleId).textContent = cat;
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();
  bsResetPagination();
  onLoadProducts(true);
}

// ── Navigate to a real, indexable /category/<slug> URL ─────────
// Used ONLY by index.js (public homepage), which passes this function's
// name ('bsNavigateToCategory') to bsRenderCatGrid() instead of
// 'bsEnterCategory'. This does NOT replace or modify bsEnterCategory —
// user/browse.js and vendor-browse.js still use that one, unchanged,
// so their category cards keep filtering in-place exactly as before.
// Slug logic matches Python's slugify() in seo_bp.py / generate_sitemap.py
// exactly, so the URL always resolves to the matching /category/<slug>
// backend route.
function bsNavigateToCategory(catName) {
  const slug = (catName || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  window.location.href = `/category/${slug}`;
}

// ── Filter sheet open/close ───────────────────────────────────
function bsOpenFilterSheet() {
  document.getElementById(cfg.filterSheetId).classList.add('open');
  document.getElementById(cfg.filterOverlayId).classList.add('open');
  document.getElementById('fabListBtn')?.classList.remove('visible'); // ← fix
}

function bsCloseFilterSheet() {
  document.getElementById(cfg.filterSheetId).classList.remove('open');
  document.getElementById(cfg.filterOverlayId).classList.remove('open');
  document.getElementById('fabListBtn')?.classList.add('visible'); // ← fix
  _destroyCityAutocomplete();
  bsSyncFilterSheetUI();
}

// ── Homepage shell ────────────────────────────────────────────
function bsRenderHomepageShell(skeletonCount = 8) {
  const grid = document.getElementById(cfg.productGridId);
  const countEl = document.getElementById(cfg.productsCountId);
  countEl.textContent = '';
  document.getElementById(cfg.productsTitleId).textContent =
    bsActiveTab === 'rent' ? 'Browse & Rent' :
      bsActiveTab === 'sell' ? 'Browse & Buy' : 'All Products';
  grid.style.display = 'none';

  let homeSection = document.getElementById('bsHomeSection');
  if (!homeSection) {
    homeSection = document.createElement('div');
    homeSection.id = 'bsHomeSection';
    grid.parentNode.insertBefore(homeSection, grid);
  }
  homeSection.style.display = 'block';
  homeSection.innerHTML = `
    <div id="bsCatCardGrid" class="cat-card-grid">
      ${Array(skeletonCount).fill(`
        <div class="cat-card skeleton-cat-card">
          <div class="skeleton-img" style="height:100%;width:100%;border-radius:var(--r-md);"></div>
        </div>`).join('')}
    </div>
    <div id="bsHomeProdSection">
      <div class="home-prod-title">Featured ${bsActiveTab === 'rent' ? 'Rentals' : 'Items to Buy'}</div>
      <div class="product-grid" id="bsHomeProdGrid">
        ${Array(skeletonCount).fill(bsSkeletonCardHTML()).join('')}
      </div>
    </div>`;

  return {
    homeSection,
    catGrid: document.getElementById('bsCatCardGrid'),
    homeProdGrid: document.getElementById('bsHomeProdGrid'),
  };
}

// ── Render category grid ──────────────────────────────────────
function bsRenderCatGrid(catGrid, categories, onCatClick) {
  if (!categories || categories.length === 0) {
    catGrid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:36px 20px;">
        <div style="font-size:48px;margin-bottom:12px;">🏪</div>
        <h3 style="margin:0 0 8px;font-family:var(--font-display);color:var(--text-main);">No categories live yet</h3>
        <p style="margin:0;color:var(--text-muted);font-size:14px;">Vendors are setting up - products will appear here soon.</p>
      </div>`;
    return;
  }

  bsPopulateCategoryDropdown(categories);

  const DESKTOP_VISIBLE = 16;
  const MOBILE_VISIBLE = 8;
  const isMobile = window.innerWidth < 768;
  const visibleCount = isMobile ? MOBILE_VISIBLE : DESKTOP_VISIBLE;

  const visible = categories.slice(0, visibleCount);
  const hidden = categories.slice(visibleCount);

  // Colors are no longer tied to specific category names. Instead,
  // each card gets a color from this palette based on its position
  // in the full category list (index % palette.length) — so whatever
  // categories happen to have live products, the colors just cycle
  // through in order. Nothing to keep in sync when categories change.
  const CAT_COLOR_PALETTE = [
    '#E8F4FD', '#FFF3E0', '#E8F5E9', '#FCE4EC',
    '#EDE7F6', '#E0F7FA', '#F3E5F5', '#FFF1E2',
  ];

  function catCardHTML(cat, idx) {
    const iconUrl = `https://api.iconify.design/${cat.icon.replace(':', '/')}.svg?height=56`;
    const bg = CAT_COLOR_PALETTE[idx % CAT_COLOR_PALETTE.length];
    return `
      <div class="cat-card" onclick="${onCatClick}('${cat.name.replace(/'/g, "\\'")}')">
        <div class="cat-card-icon-wrap" style="background:${bg};">
          <img src="${iconUrl}" alt="${cat.name}" width="44" height="44" loading="lazy">
        </div>
        <div class="cat-card-name">${cat.name}</div>
      </div>`;
  }

  catGrid.innerHTML = visible.map((cat, idx) => catCardHTML(cat, idx)).join('');

  if (hidden.length > 0) {
    const showMoreBtn = document.createElement('div');
    showMoreBtn.style.cssText = 'grid-column:1/-1;display:flex;justify-content:center;margin-top:12px;';
    showMoreBtn.innerHTML = `
      <button id="bsCatShowMore" style="
        padding:7px 20px;
        border:1.5px solid #333333;
        border-radius:20px;
        background:transparent;
        color:#333333;
        font-weight:500;
        font-size:13px;
        cursor:pointer;
        font-family:var(--font-display);
        transition:background 0.15s,color 0.15s;
      ">Show more ▾</button>`;
    catGrid.appendChild(showMoreBtn);

    let expanded = false;
    const hiddenHTML = hidden.map((cat, i) => catCardHTML(cat, visibleCount + i)).join('');
    let hiddenNodes = [];

    document.getElementById('bsCatShowMore').addEventListener('click', function () {
      if (!expanded) {
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = 'display:contents';
        tempDiv.innerHTML = hiddenHTML;
        hiddenNodes = [...tempDiv.children];
        hiddenNodes.forEach(n => catGrid.insertBefore(n, showMoreBtn));
        this.textContent = 'Show less ▴';
        expanded = true;
      } else {
        hiddenNodes.forEach(n => n.remove());
        hiddenNodes = [];
        this.textContent = 'Show more categories ▾';
        expanded = false;
      }
    });
  }
}

// ── Render homepage product grid ──────────────────────────────
function bsRenderHomeProdGrid(homeProdGrid, products) {
  if (products && products.length > 0) {
    homeProdGrid.innerHTML = products.map(p => onProductCardHTML(p)).join('');
    setTimeout(() => window.retranslateDynamic?.(), 600);
  } else {
    homeProdGrid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:36px 20px;">
        <div style="font-size:48px;margin-bottom:12px;">📦</div>
        <h3 style="margin:0 0 8px;font-family:var(--font-display);color:var(--text-main);">No products listed yet</h3>
        <p style="margin:0;color:var(--text-muted);font-size:14px;">Be the first! <a href="/vendor/signup" style="color:var(--brand);font-weight:600;text-decoration:none;">List your item →</a></p>
      </div>`;
  }
}

// ══════════════════════════════════════════════════════════════
//  CITY AUTOCOMPLETE  (Nominatim – area-level, India only)
// ══════════════════════════════════════════════════════════════

let _acDebounceTimer = null;
let _acDropdown = null;
let _acAbortCtrl = null;
let _acSelectedFromDropdown = false;

const _NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

/**
 * Format a Nominatim result into a readable area label.
 * Priority: suburb/neighbourhood → city/town/village → state.
 * Skips blank segments and avoids consecutive duplicates.
 */
function _formatNominatimLabel(item) {
  const a = item.address || {};

  const area = a.suburb || a.neighbourhood || a.quarter || a.residential || a.hamlet || '';
  const city = a.city || a.town || a.village || a.county || '';
  const state = a.state || '';

  // Build parts, skipping blanks and consecutive duplicates
  const raw = [area, city, state];
  const parts = [];
  for (const seg of raw) {
    if (!seg) continue;
    if (parts.length && parts[parts.length - 1] === seg) continue;
    parts.push(seg);
  }

  return parts.length
    ? parts.join(', ')
    : item.display_name.split(',').slice(0, 3).join(',').trim();
}

/** Inject dropdown styles once. */
function _ensureAcStyles() {
  if (document.getElementById('bs-ac-styles')) return;
  const style = document.createElement('style');
  style.id = 'bs-ac-styles';
  style.textContent = `
    .bs-ac-wrap { position: relative; }
    .bs-ac-dropdown {
      position: absolute;
      top: calc(100% + 4px);
      left: 0; right: 0;
      background: var(--c-surface, #fff);
      border: 1.5px solid var(--c-border, #e0e0e0);
      border-radius: var(--r-md, 10px);
      box-shadow: 0 8px 24px rgba(0,0,0,0.12);
      z-index: 9999;
      overflow: hidden;
      max-height: 260px;
      overflow-y: auto;
    }
    .bs-ac-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 11px 14px;
      cursor: pointer;
      font-size: 13.5px;
      color: var(--c-ink, #222);
      border-bottom: 1px solid var(--c-border-faint, #f0f0f0);
      transition: background 0.1s;
    }
    .bs-ac-item:last-child { border-bottom: none; }
    .bs-ac-item:hover, .bs-ac-item.focused {
      background: var(--c-surface-raised, #f5f5f5);
    }
    .bs-ac-item svg { flex-shrink: 0; opacity: 0.45; }
    .bs-ac-loading, .bs-ac-empty {
      padding: 12px 14px;
      font-size: 13px;
      color: var(--c-ink-faint, #999);
      text-align: center;
    }
  `;
  document.head.appendChild(style);
}

/** Wrap the city input in a relative-position container. */
function _ensureAcWrap() {
  const input = document.getElementById(cfg.filterCityId);
  if (!input) return null;
  if (input.parentElement.classList.contains('bs-ac-wrap')) return input;
  const wrap = document.createElement('div');
  wrap.className = 'bs-ac-wrap';
  wrap.style.cssText = 'position:relative;flex:1;';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  return input;
}

/** Remove dropdown from DOM and cancel any in-flight request. */
function _destroyCityAutocomplete() {
  _acDropdown?.remove();
  _acDropdown = null;
  _acAbortCtrl?.abort();
  _acAbortCtrl = null;
}

function _acShowLoading() {
  if (!_acDropdown) return;
  _acDropdown.innerHTML = `<div class="bs-ac-loading">Searching…</div>`;
}

/** Render deduplicated suggestion list. */
function _acRenderItems(items, input) {
  if (!_acDropdown) return;
  if (items.length === 0) {
    _acDropdown.innerHTML = `<div class="bs-ac-empty">No areas found. Try a different name.</div>`;
    return;
  }

  const pinIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;

  _acDropdown.innerHTML = items.map((item, i) => {
    const label = _formatNominatimLabel(item);
    return `<div class="bs-ac-item" data-idx="${i}" data-lat="${item.lat}" data-lng="${item.lon}" data-label="${label.replace(/"/g, '&quot;')}">
      ${pinIcon}
      <span>${label}</span>
    </div>`;
  }).join('');

  _acDropdown.querySelectorAll('.bs-ac-item').forEach(el => {
    el.addEventListener('mousedown', e => {
      e.preventDefault();
      const lat = parseFloat(el.dataset.lat);
      const lng = parseFloat(el.dataset.lng);
      const label = el.dataset.label;

      _acSelectedFromDropdown = true;
      input.value = label;
      bsUserLat = lat;
      bsUserLng = lng;

      _destroyCityAutocomplete();
    });
  });
}

/**
 * Fetch suggestions from Nominatim.
 * Wildcard suffix + dedup by formatted label, as before.
 */
async function _acFetch(query, input) {
  // Cancel any previous in-flight request
  _acAbortCtrl?.abort();
  _acAbortCtrl = new AbortController();

  _acShowLoading();

  try {
    // Append wildcard for partial/prefix matching
    const wildcardQuery = query.trim().endsWith('*') ? query.trim() : `${query.trim()}*`;

    const url = `${_NOMINATIM_URL}?q=${encodeURIComponent(wildcardQuery)}&countrycodes=in&addressdetails=1&limit=8&format=json&accept-language=en`;
    const res = await fetch(url, {
      signal: _acAbortCtrl.signal,
      headers: { 'Accept-Language': 'en' },
    });
    const data = await res.json();

    // Deduplicate by formatted label
    const seen = new Set();
    const deduped = data.filter(item => {
      const label = _formatNominatimLabel(item);
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });

    _acRenderItems(deduped, input);
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (_acDropdown) _acDropdown.innerHTML = `<div class="bs-ac-empty">Could not fetch suggestions.</div>`;
  }
}

/** Attach autocomplete to the city input. */
function _initCityAutocomplete() {
  _ensureAcStyles();
  const input = _ensureAcWrap();
  if (!input) return;

  input.setAttribute('autocomplete', 'off');

  input.addEventListener('input', () => {
    if (_acSelectedFromDropdown) {
      _acSelectedFromDropdown = false;
      return;
    }

    // BUG FIX: typing manually after a dropdown pick (or GPS fill)
    // must invalidate the previously stored coordinates — otherwise
    // "Apply" would filter by the old place's lat/lng while showing
    // whatever text the user just typed.
    bsUserLat = null;
    bsUserLng = null;

    clearTimeout(_acDebounceTimer);
    const q = input.value.trim();
    if (q.length < 2) { _destroyCityAutocomplete(); return; }

    if (!_acDropdown) {
      _acDropdown = document.createElement('div');
      _acDropdown.className = 'bs-ac-dropdown';
      input.parentElement.appendChild(_acDropdown);
    }

    // 350 ms debounce - fires _acFetch which appends the wildcard
    _acDebounceTimer = setTimeout(() => _acFetch(q, input), 350);
  });

  input.addEventListener('blur', () => {
    setTimeout(_destroyCityAutocomplete, 180);
  });

  input.addEventListener('keydown', e => {
    if (!_acDropdown) return;
    const items = _acDropdown.querySelectorAll('.bs-ac-item');
    const focused = _acDropdown.querySelector('.bs-ac-item.focused');
    let idx = focused ? parseInt(focused.dataset.idx) : -1;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focused?.classList.remove('focused');
      idx = Math.min(idx + 1, items.length - 1);
      items[idx]?.classList.add('focused');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focused?.classList.remove('focused');
      idx = Math.max(idx - 1, 0);
      items[idx]?.classList.add('focused');
    } else if (e.key === 'Enter' && focused) {
      e.preventDefault();
      const lat = parseFloat(focused.dataset.lat);
      const lng = parseFloat(focused.dataset.lng);
      const label = focused.dataset.label;
      _acSelectedFromDropdown = true;
      input.value = label;
      bsUserLat = lat;
      bsUserLng = lng;
      _destroyCityAutocomplete();
    } else if (e.key === 'Escape') {
      _destroyCityAutocomplete();
    }
  });
}

// ── Bind all filter-related events ────────────────────────────
function _bindFilterEvents() {
    document.getElementById(cfg.filterBtnId)?.addEventListener('click', () => {
    bsSyncFilterSheetUI();
    bsOpenFilterSheet();
    _initCityAutocomplete();
  });

  document.getElementById(cfg.filterOverlayId)?.addEventListener('click', bsCloseFilterSheet);

  document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll(cfg.priceTypeBtnSelector).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // ── GPS detect ───────────────────────────────────────────────
  document.getElementById(cfg.filterLocateBtnId)?.addEventListener('click', () => {
    if (!navigator.geolocation) { toastError('Your browser does not support location.'); return; }
    const btn = document.getElementById(cfg.filterLocateBtnId);
    btn.disabled = true; btn.style.opacity = '0.5';
    toastInfo('Looking for your location…');

    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude, longitude } = pos.coords;
      bsUserLat = latitude;
      bsUserLng = longitude;

      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&addressdetails=1&accept-language=en`,
          { headers: { 'Accept-Language': 'en' } }
        );
        const data = await res.json();
        const a = data.address || {};

        const area = a.suburb || a.neighbourhood || a.quarter || a.residential || '';
        const city = a.city || a.town || a.village || '';
        const state = a.state || '';

        const raw = [area, city, state];
        const parts = [];
        for (const seg of raw) {
          if (!seg) continue;
          if (parts.length && parts[parts.length - 1] === seg) continue;
          parts.push(seg);
        }

        const label = parts.join(', ');
        if (label) {
          // Mark as "from dropdown" so the input's own 'input' listener
          // doesn't immediately null out the coordinates we just set.
          _acSelectedFromDropdown = true;
          document.getElementById(cfg.filterCityId).value = label;
        } else {
          toastError("Couldn't determine your area.");
          bsUserLat = null;
          bsUserLng = null;
        }
      } catch {
        toastError('Location lookup failed.');
        // Coordinates are still saved - backend can use them for distance sorting.
      } finally {
        btn.disabled = false; btn.style.opacity = '1';
      }
    }, err => {
      const msgs = { 1: 'Location permission denied.', 2: 'Location unavailable.', 3: 'Request timed out.' };
      toastError(msgs[err.code] || 'Could not get your location.');
      btn.disabled = false; btn.style.opacity = '1';
    });
  });

  // ── Apply filters ─────────────────────────────────────────────
  document.getElementById(cfg.filterApplyBtnId)?.addEventListener('click', () => {
    let selectedType = document.querySelector(`${cfg.priceTypeBtnSelector}.active`)?.dataset.type || '';
    bsActiveFilters.category = document.getElementById(cfg.filterCategoryId).value;
    bsSyncAreaCategoryFilter(bsActiveFilters.category);
    if (bsAreaCategories.has(bsActiveFilters.category)) selectedType = '';
    bsActiveFilters.city = document.getElementById(cfg.filterCityId).value.trim();

    // Clear coords if city was cleared manually
    if (!bsActiveFilters.city) {
      bsUserLat = null;
      bsUserLng = null;
    }

    bsActiveFilters.priceMin = parseFloat(document.getElementById(cfg.filterPriceMinId).value) || 0;
    bsActiveFilters.priceMax = parseFloat(document.getElementById(cfg.filterPriceMaxId).value) || Infinity;
    bsResetPriceHint();
    if (bsActiveTab === 'rent') {
      bsActiveFilters.priceType = selectedType;
      bsActiveFilters.condition = '';
    } else {
      bsActiveFilters.condition = document.getElementById(cfg.filterConditionId).value;
      bsActiveFilters.priceType = '';
    }
    bsCloseFilterSheet();
    bsApplyFilters();
    bsRenderActiveFilterChips();
  });

  // ── Clear filters ─────────────────────────────────────────────
  document.getElementById(cfg.filterClearBtnId)?.addEventListener('click', () => {
    bsResetFilters(false);
    bsCloseFilterSheet();
    bsRenderActiveFilterChips();
    bsUpdateFilterBadge();
    bsResetPagination();
    onLoadHomepage();
  });

  // ── Search debounce ───────────────────────────────────────────
  let searchDebounceTimer = null;
  document.getElementById(cfg.searchId)?.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      const homeSection = document.getElementById('bsHomeSection');
      if (homeSection) homeSection.style.display = 'none';
      document.getElementById(cfg.productGridId).style.display = 'grid';
      document.getElementById(cfg.productsTitleId).textContent = 'Search Results';
      bsApplyFilters();
    }, 400);
  });
}