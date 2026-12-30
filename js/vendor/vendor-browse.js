/* ============================================================
   OLR INDIA – VENDOR BROWSE JS  (v4)
   Requires: browse.js, vendor-nav.js
   ============================================================ */

const VENDOR_BROWSE_RETURN_KEY = 'olr_vendor_browse_return';

function saveVendorBrowseState() {
  sessionStorage.setItem(VENDOR_BROWSE_RETURN_KEY, JSON.stringify({
    tab: bsActiveTab,
    filters: {
      ...bsActiveFilters,
      priceMax: Number.isFinite(bsActiveFilters.priceMax) ? bsActiveFilters.priceMax : null,
    },
    search: document.getElementById('vsSearchInput').value,
    userLat: bsUserLat,
    userLng: bsUserLng,
    page: bsCurrentPage,
    scrollY: window.scrollY,
  }));
}

function takeVendorBrowseReturnState() {
  const saved = sessionStorage.getItem(VENDOR_BROWSE_RETURN_KEY);
  sessionStorage.removeItem(VENDOR_BROWSE_RETURN_KEY);
  if (!saved) return null;

  try {
    const state = JSON.parse(saved);
    if (!state || !['all', 'rent', 'sell'].includes(state.tab) || !state.filters) return null;
    return state;
  } catch {
    return null;
  }
}

function restoreVendorBrowseControls(state) {
  bsActiveTab = state.tab;
  document.getElementById('tabAll').classList.toggle('active', state.tab === 'all');
  document.getElementById('tabRent').classList.toggle('active', state.tab === 'rent');
  document.getElementById('tabSell').classList.toggle('active', state.tab === 'sell');
  document.getElementById('vsFilterGroupPriceType').style.display = state.tab === 'rent' ? '' : 'none';
  document.getElementById('vsFilterGroupCondition').style.display = state.tab === 'sell' ? '' : 'none';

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

  document.getElementById('vsSearchInput').value = state.search || '';
  document.getElementById('vsFilterCity').value = bsActiveFilters.city;
  document.getElementById('vsFilterCondition').value = bsActiveFilters.condition;
  document.getElementById('vsFilterPriceMin').value = bsActiveFilters.priceMin || '';
  document.getElementById('vsFilterPriceMax').value =
    bsActiveFilters.priceMax < Infinity ? bsActiveFilters.priceMax : '';
  document.querySelectorAll('.price-type-btn').forEach(button => {
    button.classList.toggle('active', button.dataset.type === bsActiveFilters.priceType);
  });
}

async function restoreVendorBrowseState(state) {
  restoreVendorBrowseControls(state);
  await vsLoadHomepage();

  document.getElementById('filterCategory').value = bsActiveFilters.category;
  bsSyncAreaCategoryFilter(bsActiveFilters.category);
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();

  const hasAppliedFilters = Object.values(bsActiveFilters).some(value =>
    typeof value === 'string' ? value !== '' : value !== 0 && value !== Infinity
  ) || document.getElementById('vsSearchInput').value.trim();

  if (hasAppliedFilters) {
    const homeSection = document.getElementById('bsHomeSection');
    if (homeSection) homeSection.style.display = 'none';
    document.getElementById('vsProductGrid').style.display = 'grid';
    document.getElementById('vsProductsTitle').textContent =
      bsActiveFilters.category ||
      (document.getElementById('vsSearchInput').value.trim() ? 'Search Results' : 'All Products');
    bsResetPagination();
    await vsLoadProducts(true);
  }

  const targetPage = Math.max(1, Number(state.page) || 1);
  while (bsCurrentPage < targetPage && bsHasMore) {
    const previousPage = bsCurrentPage;
    await bsAppendNextBatch();
    if (bsCurrentPage === previousPage) break;
  }

  requestAnimationFrame(() => requestAnimationFrame(() =>
    window.scrollTo(0, Math.max(0, Number(state.scrollY) || 0))
  ));
}

// ── Vendor product card ───────────────────────────────────────
function vsProductCardHTML(p) {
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

// ── Load products (passed as callback) ────────────────────────
async function vsLoadProducts(reset = true) {
  if (reset) {
    bsCurrentPage = 1;
    document.getElementById('vsProductGrid').innerHTML =
      Array(20).fill(bsSkeletonCardHTML()).join('');
  }
  try {
    const res = await apiRequest(`/products/public?${bsBuildParams(bsCurrentPage, 20)}`, 'GET');
    if (!res.success) {
      document.getElementById('vsProductGrid').innerHTML =
        `<div class="grid-empty"><div style="font-size:40px">😕</div><p>Failed to load products.</p></div>`;
      return;
    }
    bsTotalProducts = res.total;
    bsHasMore       = res.has_more;
    bsRenderProducts(res.products);
    bsAttachSentinel();
    bsUpdateFilterBadge();
  } catch {
    document.getElementById('vsProductGrid').innerHTML =
      `<div class="grid-empty"><div style="font-size:40px">😕</div><p>Failed to load products.</p></div>`;
  }
}

// ── Load homepage (passed as callback) ────────────────────────
async function vsLoadHomepage() {
  const { catGrid, homeProdGrid } = bsRenderHomepageShell(8);

  const [catData, prodData] = await Promise.all([
    apiRequest(`/products/categories?listing_type=${bsActiveTab}`, 'GET').catch(() => null),
    apiRequest(`/products/public?page=1&per_page=20&listing_type=${bsActiveTab}`, 'GET').catch(() => null),
  ]);

  bsHasMore       = prodData?.has_more ?? false;
  bsTotalProducts = prodData?.total    ?? 0;
  bsCurrentPage   = 1;
  bsRenderCatGrid(catGrid, catData?.categories, 'bsEnterCategory');
  bsRenderHomeProdGrid(homeProdGrid, prodData?.products);

  if (bsHasMore) bsAttachSentinel();
}

// ── Tab switching (HTML onclick wrapper) ──────────────────────
function switchTab(tab) { bsSwitchTab(tab); }

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadVendorProfile();

  browseSharedInit(
    {
      tabAllId:  'tabAll',  
      // tabs
      tabRentId:               'tabRent',
      tabBuyId:                'tabSell',
      // filter sheet
      filterSheetId:           'vsFilterSheet',
      filterOverlayId:         'vsFilterOverlay',
      filterBtnId:             'vsFilterBtn',
      filterApplyBtnId:        'vsFilterApplyBtn',
      filterClearBtnId:        'vsFilterClearBtn',
      filterCountBadgeId:      'vsFilterCountBadge',
      filterGroupPriceTypeId:  'vsFilterGroupPriceType',
      filterGroupConditionId:  'vsFilterGroupCondition',
      // filter inputs
      filterCategoryId:        'filterCategory',
      filterCityId:            'vsFilterCity',
      filterConditionId:       'vsFilterCondition',
      filterPriceMinId:        'vsFilterPriceMin',
      filterPriceMaxId:        'vsFilterPriceMax',
      filterPriceHintId:       'vsFilterPriceHint',
      filterLocateBtnId:       'vsFilterLocateBtn',
      priceTypeBtnSelector:    '.price-type-btn',
      // active chips
      activeFiltersId:         'vsActiveFilters',
      activeChipClass:         'active-chip',
      // product grid
      productGridId:           'vsProductGrid',
      productsCountId:         'vsProductsCount',
      productsTitleId:         'vsProductsTitle',
      // search
      searchId:                'vsSearchInput',
    },
    {
      loadHomepage:    vsLoadHomepage,
      loadProducts:    vsLoadProducts,
      productCardHTML: vsProductCardHTML,
    }
  );

  const returnState = takeVendorBrowseReturnState();
  if (returnState) await restoreVendorBrowseState(returnState);
  else vsLoadHomepage();
});

window.addEventListener('pageshow', event => {
  if (event.persisted) sessionStorage.removeItem(VENDOR_BROWSE_RETURN_KEY);
});

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element) || event.target.closest('button')) return;
  const productLink = event.target.closest('a.product-card[href^="/product/"]');
  if (productLink) saveVendorBrowseState();
}, true);