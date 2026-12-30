/* ============================================================
   OLR INDIA - USER BROWSE JS  (v4)
   Page-specific only. Shared browse logic → js/shared/browse.js
   ============================================================ */

const wishedIds = new Set();
const wishedSlugs = new Map();
const USER_BROWSE_RETURN_KEY = 'olr_user_browse_return';

function saveUserBrowseState() {
  sessionStorage.setItem(USER_BROWSE_RETURN_KEY, JSON.stringify({
    tab: bsActiveTab,
    filters: {
      ...bsActiveFilters,
      priceMax: Number.isFinite(bsActiveFilters.priceMax) ? bsActiveFilters.priceMax : null,
    },
    search: document.getElementById('searchInput').value,
    userLat: bsUserLat,
    userLng: bsUserLng,
    page: bsCurrentPage,
    scrollY: window.scrollY,
  }));
}

function takeUserBrowseReturnState() {
  const saved = sessionStorage.getItem(USER_BROWSE_RETURN_KEY);
  sessionStorage.removeItem(USER_BROWSE_RETURN_KEY);
  if (!saved) return null;

  try {
    const state = JSON.parse(saved);
    if (!state || !['all', 'rent', 'sell'].includes(state.tab) || !state.filters) return null;
    return state;
  } catch {
    return null;
  }
}

function restoreUserBrowseControls(state) {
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

async function restoreUserBrowseState(state) {
  restoreUserBrowseControls(state);
  await loadHomepage();

  document.getElementById('filterCategory').value = bsActiveFilters.category;
  bsSyncAreaCategoryFilter(bsActiveFilters.category);
  bsRenderActiveFilterChips();
  bsUpdateFilterBadge();

  const hasAppliedFilters = Object.values(bsActiveFilters).some(value =>
    typeof value === 'string' ? value !== '' : value !== 0 && value !== Infinity
  ) || document.getElementById('searchInput').value.trim();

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

  requestAnimationFrame(() => requestAnimationFrame(() =>
    window.scrollTo(0, Math.max(0, Number(state.scrollY) || 0))
  ));
}

// ── Product card HTML ─────────────────────────────────────────
function productCardHTML(p) {
  if (p.id && p.share_slug) wishedSlugs.set(p.id, p.share_slug);
  const img = p.image1
    ? `<div class="product-img" style="background-image:url('${p.image1}')"></div>`
    : `<div class="product-img-placeholder"></div>`;
  const price = bsBuildPriceLabel(p);
  const wished = wishedIds.has(p.id);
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
    <button class="product-wish-btn ${wished ? 'active' : ''}" onclick="event.preventDefault();event.stopPropagation();toggleWish(this,${p.id})" title="Save to wishlist">${wished ? '♥' : '♡'}</button>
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
    grid.innerHTML = Array(20).fill(bsSkeletonCardHTML()).join('');
  }
  try {
    const res = await apiRequest(`/products/public?${bsBuildParams(bsCurrentPage, 20)}`, 'GET');
    if (!res.success) { grid.innerHTML = `<div class="grid-empty"><div style="font-size:40px">😕</div><p>Failed to load products.</p></div>`; return; }
    bsTotalProducts = res.total;
    bsHasMore = res.has_more;
    bsRenderProducts(res.products);
    bsUpdateFilterBadge();
    bsAttachSentinel();
  } catch {
    grid.innerHTML = `<div class="grid-empty"><div style="font-size:40px">😕</div><p>Failed to load products. Please refresh.</p></div>`;
  }
}

// ── Load homepage (passed to browseSharedInit) ────────────────
async function loadHomepage() {
  const { catGrid, homeProdGrid } = bsRenderHomepageShell();

  const [catData, prodData] = await Promise.all([
    apiRequest(`/products/categories?listing_type=${bsActiveTab}`, 'GET').catch(() => null),
    apiRequest(`/products/public?page=1&per_page=20&listing_type=${bsActiveTab}`, 'GET').catch(() => null),
  ]);

  bsHasMore = prodData?.has_more ?? false;
  bsTotalProducts = prodData?.total ?? 0;
  bsCurrentPage = 1;
  bsRenderCatGrid(catGrid, catData?.categories, 'bsEnterCategory');
  bsRenderHomeProdGrid(homeProdGrid, prodData?.products);
  if (bsHasMore) bsAttachSentinel();
}

// ── Wishlist ──────────────────────────────────────────────────
async function toggleWish(btn, productId) {
  const isWished = wishedIds.has(productId);
  if (isWished) { wishedIds.delete(productId); toastSuccess('Removed from wishlist'); }
  else { wishedIds.add(productId); toastSuccess('Added to wishlist'); }
  document.querySelectorAll('.product-wish-btn').forEach(b => {
    const match = b.getAttribute('onclick')?.match(/toggleWish\(this,(\d+)\)/);
    if (match && parseInt(match[1]) === productId) { b.classList.toggle('active', !isWished); b.textContent = isWished ? '♡' : '♥'; }
  });
  updateWishlistBadge();
  try {
    if (isWished) await apiRequest(`/auth/user/wishlist/${productId}`, 'DELETE');
    else await apiRequest('/auth/user/wishlist', 'POST', { product_id: productId });
  } catch {
    if (isWished) wishedIds.add(productId); else wishedIds.delete(productId);
    document.querySelectorAll('.product-wish-btn').forEach(b => {
      const match = b.getAttribute('onclick')?.match(/toggleWish\(this,(\d+)\)/);
      if (match && parseInt(match[1]) === productId) { b.classList.toggle('active', isWished); b.textContent = isWished ? '♥' : '♡'; }
    });
    updateWishlistBadge(); toastError('Failed to update wishlist.');
  }
}

function updateWishlistBadge() {
  ['wishlistCount', 'wishlistCountMobile'].forEach(id => {
    const badge = document.getElementById(id);
    if (!badge) return;
    badge.style.display = wishedIds.size > 0 ? 'inline' : 'none';
    badge.textContent = wishedIds.size;
  });
}

async function loadWishlist() {
  const res = await apiRequest('/auth/user/wishlist', 'GET');
  if (!res.success) return;
  wishedIds.clear(); wishedSlugs.clear();
  res.wishlist.forEach(i => { wishedIds.add(i.product_id); if (i.share_slug) wishedSlugs.set(i.product_id, i.share_slug); });
  updateWishlistBadge();
}

// ── Tab switching (HTML onclick wrapper) ──────────────────────
function switchTab(tab) { bsSwitchTab(tab); }

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  browseSharedInit({
    tabAllId: 'tabAll',
    tabRentId: 'tabRent',
    tabBuyId: 'tabSell',
    filterGroupPriceTypeId: 'filterGroupPriceType',
    filterGroupConditionId: 'filterGroupCondition',
    filterCategoryId: 'filterCategory',
    filterCityId: 'filterCity',
    filterConditionId: 'filterCondition',
    filterPriceMinId: 'filterPriceMin',
    filterPriceMaxId: 'filterPriceMax',
    filterPriceHintId: 'filterPriceHint',
    filterBtnId: 'filterBtn',
    filterOverlayId: 'filterOverlay',
    filterSheetId: 'filterSheet',
    filterApplyBtnId: 'filterApplyBtn',
    filterClearBtnId: 'filterClearBtn',
    filterLocateBtnId: 'filterLocateBtn',
    filterCountBadgeId: 'filterCountBadge',
    activeFiltersId: 'activeFilters',
    activeChipClass: 'active-chip',
    priceTypeBtnSelector: '.price-type-btn',
    searchId: 'searchInput',
    productGridId: 'productGrid',
    productsCountId: 'productsCount',
    productsTitleId: 'productsTitle',
  }, {
    loadHomepage: loadHomepage,
    loadProducts: loadProducts,
    productCardHTML: productCardHTML,
  });

  loadNavUser();
  const returnState = takeUserBrowseReturnState();
  if (returnState) {
    await loadWishlist().catch(err => console.error('Wishlist load failed:', err));
    await restoreUserBrowseState(returnState);
  } else {
    loadHomepage();
    loadWishlist().catch(err => console.error('Wishlist load failed:', err));

    const urlParams = new URLSearchParams(window.location.search);
    const catParam = urlParams.get('category');
    if (catParam) bsEnterCategory(catParam);
  }
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    sessionStorage.removeItem(USER_BROWSE_RETURN_KEY);
    loadWishlist().catch(() => { });
  }
});

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element) || event.target.closest('button')) return;
  const productLink = event.target.closest('a.product-card[href^="/product/"]');
  if (productLink) saveUserBrowseState();
}, true);