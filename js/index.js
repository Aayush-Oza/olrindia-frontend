/* ============================================================
   OLR INDIA - INDEX PAGE JS  (v4)
   Page-specific only. Shared browse logic → js/shared/browse.js
   ============================================================ */

const PAGE_INITIAL = 20;
const PAGE_MORE    = 20;
const INDEX_BROWSE_RETURN_KEY = 'olr_index_browse_return';

function saveIndexBrowseState() {
  const priceMax = bsActiveFilters.priceMax;
  sessionStorage.setItem(INDEX_BROWSE_RETURN_KEY, JSON.stringify({
    tab: bsActiveTab,
    filters: {
      ...bsActiveFilters,
      priceMax: Number.isFinite(priceMax) ? priceMax : null,
    },
    search: document.getElementById('searchInput').value,
    userLat: bsUserLat,
    userLng: bsUserLng,
    page: bsCurrentPage,
    scrollY: window.scrollY,
  }));
}

function takeIndexBrowseReturnState() {
  const saved = sessionStorage.getItem(INDEX_BROWSE_RETURN_KEY);
  sessionStorage.removeItem(INDEX_BROWSE_RETURN_KEY);
  if (!saved) return null;

  try {
    const state = JSON.parse(saved);
    if (!state || !['all', 'rent', 'sell'].includes(state.tab) || !state.filters) return null;
    return state;
  } catch {
    return null;
  }
}

function restoreIndexBrowseControls(state) {
  bsActiveTab = state.tab;
  document.getElementById('tabAll').classList.toggle('active', state.tab === 'all');
  document.getElementById('tabRent').classList.toggle('active', state.tab === 'rent');
  document.getElementById('tabSell').classList.toggle('active', state.tab === 'sell');
  document.getElementById('filterGroupPriceType').style.display = state.tab === 'rent' ? '' : 'none';
  document.getElementById('filterGroupCondition').style.display = state.tab === 'sell' ? '' : 'none';

  bsActiveFilters = {
    category: state.filters.category || '',
    city: state.filters.city || '',
    priceType: state.filters.priceType || '',
    condition: state.filters.condition || '',
    priceMin: Number(state.filters.priceMin) || 0,
    priceMax: state.filters.priceMax == null ? Infinity : Number(state.filters.priceMax),
  };
  bsUserLat = Number.isFinite(state.userLat) ? state.userLat : null;
  bsUserLng = Number.isFinite(state.userLng) ? state.userLng : null;

  document.getElementById('searchInput').value = state.search || '';
  document.getElementById('filterCity').value = bsActiveFilters.city;
  document.getElementById('filterCondition').value = bsActiveFilters.condition;
  document.getElementById('filterPriceMin').value = bsActiveFilters.priceMin || '';
  document.getElementById('filterPriceMax').value =
    bsActiveFilters.priceMax < Infinity ? bsActiveFilters.priceMax : '';
  document.querySelectorAll('.price-type-btn').forEach(button => {
    button.classList.toggle('active', button.dataset.type === bsActiveFilters.priceType);
  });
}

async function restoreIndexBrowseState(state) {
  const targetY = Math.max(0, Number(state.scrollY) || 0);
  try {
    restoreIndexBrowseControls(state);

    const hasAppliedFilters = Object.values(bsActiveFilters).some(value =>
      typeof value === 'string' ? value !== '' : value !== 0 && value !== Infinity
    ) || document.getElementById('searchInput').value.trim();
    await loadHomepage(Boolean(hasAppliedFilters));

    const categorySelect = document.getElementById('filterCategory');
    categorySelect.value = bsActiveFilters.category;
    bsSyncAreaCategoryFilter(bsActiveFilters.category);
    bsRenderActiveFilterChips();
    bsUpdateFilterBadge();

    if (hasAppliedFilters) {
      const homeSection = document.getElementById('bsHomeSection');
      if (homeSection) homeSection.style.display = 'none';
      document.getElementById('productGrid').style.display = 'grid';
      document.getElementById('productsTitle').textContent =
        bsActiveFilters.category ||
        (document.getElementById('searchInput').value.trim() ? 'Search Results' : 'All Products');
      bsResetPagination();
      await loadProducts(true);
    }

    const targetPage = Math.max(1, Number(state.page) || 1);
    while (bsCurrentPage < targetPage && bsHasMore) {
      const previousPage = bsCurrentPage;
      await bsAppendNextBatch();
      if (bsCurrentPage === previousPage) break;
    }
  } finally {
    window.scrollTo(0, targetY);
    history.scrollRestoration = 'auto';
    requestAnimationFrame(() =>
      document.documentElement.classList.remove('index-browse-restoring')
    );
  }
}

// ── Product card HTML ─────────────────────────────────────────
function productCardHTML(p) {
  const img = p.image1
  ? `<div class="product-img" style="background-image:url('${p.image1}')"></div>`
  : `<div class="product-img-placeholder"></div>`;

  const price = bsBuildPriceLabel(p);

  const badge = p.vendor_badge === 'featured'
    ? `<span class="vendor-badge badge-premium">★ Top Vendor</span>`
    : p.vendor_badge === 'verified'
      ? `<span class="vendor-badge badge-growth">✓ Verified</span>`
      : '';
  const conditionTag = (p.listing_type === 'sell' && p.condition)
    ? `<span class="product-condition">${bsConditionLabel(p.condition)}</span>`
    : '';
  const distanceTag = (p.distance_km != null)
    ? `<span class="product-distance">${p.distance_km} km away</span>`
    : '';

  return `
  <a class="product-card" href="/product/${p.share_slug}">
    ${img}${badge}
    <button class="product-wish-btn" onclick="event.preventDefault();event.stopPropagation();handleWish(this,${p.id})" title="Save to wishlist">♡</button>
    <div class="product-body">
      <div class="product-cat">${p.category || ''}${conditionTag}${distanceTag}</div>
      <div class="product-title">${p.name}</div>
      <div class="product-bottom">
        <div class="product-price">${price}</div>
        <div class="product-loc">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Z" stroke="currentColor" stroke-width="2"/></svg>
          ${p.city || ''}
        </div>
      </div>
      ${bsActiveTab === 'all'
        ? `<div class="listing-type-chip ${p.listing_type === 'sell' ? 'chip-sell' : 'chip-rent'}">
             ${p.listing_type === 'sell' ? 'FOR SALE' : 'FOR RENT'}
           </div>`
        : ''}
    </div>
    </a>`;
}

// ── Load products (passed to browseSharedInit) ────────────────
async function loadProducts(reset = true) {
  const grid = document.getElementById('productGrid');
  grid.style.display = 'grid';
  if (reset) {
    bsCurrentPage = 1;
    grid.innerHTML = Array(PAGE_INITIAL).fill(bsSkeletonCardHTML()).join('');
  }
  try {
    const data = await apiRequest(`/products/public?${bsBuildParams(bsCurrentPage, PAGE_INITIAL)}`, 'GET');
    if (data.success) {
      bsTotalProducts = data.total;
      bsHasMore       = data.has_more;
      bsRenderProducts(data.products);
      bsUpdateFilterBadge();
      bsAttachSentinel();
    }
  } catch {
    grid.innerHTML = `<div class="grid-empty"><div style="font-size:40px">😕</div><p>Failed to load products. Please refresh.</p></div>`;
  }
}

// ── Load homepage (passed to browseSharedInit) ────────────────
async function loadHomepage(skipFeaturedProducts = false) {
  const { catGrid, homeProdGrid, homeSection } = bsRenderHomepageShell();
  if (skipFeaturedProducts) {
    homeSection.style.display = 'none';
    document.getElementById('productGrid').style.display = 'grid';
    document.getElementById('productsTitle').textContent =
      bsActiveFilters.category ||
      (document.getElementById('searchInput').value.trim() ? 'Search Results' : 'All Products');
  }

  const [catData, prodData] = await Promise.all([
    apiRequest(`/products/categories?listing_type=${bsActiveTab}`, 'GET').catch(() => null),
    skipFeaturedProducts
      ? Promise.resolve(null)
      : apiRequest(`/products/public?page=1&per_page=${PAGE_INITIAL}&listing_type=${bsActiveTab}`, 'GET').catch(() => null),
  ]);

  bsRenderCatGrid(catGrid, catData?.categories, 'bsEnterCategory');
  setTimeout(() => window.retranslateDynamic?.(), 600);
  if (skipFeaturedProducts) return;

  bsHasMore       = prodData?.has_more ?? false;
  bsTotalProducts = prodData?.total    ?? 0;
  bsCurrentPage   = 1;
  bsRenderHomeProdGrid(homeProdGrid, prodData?.products);
  if (bsHasMore) bsAttachSentinel();
}

// ── Wishlist (public: prompt login) ───────────────────────────
function handleWish(btn, productId) {
  if (!sessionStorage.getItem('olr_user')) { openAuthModal(); return; }
  btn.classList.toggle('active');
  btn.textContent = btn.classList.contains('active') ? '♥' : '♡';
}

document.getElementById('navWishBtn').addEventListener('click', () => {
  if (!sessionStorage.getItem('olr_user')) { window.location.href = '/user/login'; return; }
  window.location.href = '/user/browse';
});

// ── Auth modal ────────────────────────────────────────────────
function openAuthModal() {
  document.getElementById('authOverlay').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeAuthModal() {
  document.getElementById('authOverlay').classList.remove('open');
  document.body.style.overflow = '';
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeAuthModal(); bsCloseFilterSheet(); }
});

// ── Tab switching (public page wrapper) ───────────────────────
function switchTab(tab) { bsSwitchTab(tab); }

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  browseSharedInit({
    tabAllId:  'tabAll', 
    tabRentId:               'tabRent',
    tabBuyId:                'tabSell',
    filterGroupPriceTypeId:  'filterGroupPriceType',
    filterGroupConditionId:  'filterGroupCondition',
    filterCategoryId:        'filterCategory',
    filterCityId:            'filterCity',
    filterConditionId:       'filterCondition',
    filterPriceMinId:        'filterPriceMin',
    filterPriceMaxId:        'filterPriceMax',
    filterPriceHintId:       'filterPriceHint',
    filterBtnId:             'filterBtn',
    filterOverlayId:         'filterOverlay',
    filterSheetId:           'filterSheet',
    filterApplyBtnId:        'filterApplyBtn',
    filterClearBtnId:        'filterClearBtn',
    filterLocateBtnId:       'filterLocateBtn',
    filterCountBadgeId:      'filterCountBadge',
    activeFiltersId:         'activeFilters',
    activeChipClass:         'active-chip',
    priceTypeBtnSelector:    '.price-type-btn',
    searchId:                'searchInput',
    productGridId:           'productGrid',
    productsCountId:         'productsCount',
    productsTitleId:         'productsTitle',
  }, {
    loadHomepage:    loadHomepage,
    loadProducts:    loadProducts,
    productCardHTML: productCardHTML,
  });
  // ── List Item Button visibility ───────────────────────────────
(function initListBtn() {
  const hasSess = sessionStorage.getItem('olr_user') || sessionStorage.getItem('olr_vendor');
  if (hasSess) return; // session exists → show nothing

  // show both, CSS handles which one is visible per screen
  document.getElementById('fabListBtn')?.classList.add('visible');
  document.getElementById('navListBtn')?.classList.add('visible');
})();
  const returnState = takeIndexBrowseReturnState();
  if (returnState) {
    restoreIndexBrowseState(returnState);
  } else {
    document.documentElement.classList.remove('index-browse-restoring');
    loadHomepage();
  }

  // Someone arriving here from a Google search result for
  // /category/<slug> (pure URL, no ?query) is served this exact file
  // by the backend (seo_bp.py), with one small variable injected into
  // <head> telling us which category to show. Applies it using the
  // EXISTING bsEnterCategory() — same as a manual filter pick.
  // Unrelated to category card clicks, which are unchanged.
  if (!returnState && window.__OLR_CATEGORY__) {
    bsEnterCategory(window.__OLR_CATEGORY__);
  }
});

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('button')) return;
  const productLink = event.target.closest('a.product-card[href^="/product/"]');
  if (productLink) saveIndexBrowseState();
}, true);

window.addEventListener('pageshow', event => {
  if (event.persisted) sessionStorage.removeItem(INDEX_BROWSE_RETURN_KEY);
});