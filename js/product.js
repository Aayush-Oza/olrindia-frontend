/* ── Helpers ─────────────────────────────────────────────── */
function isLoggedIn() {
  return !!(sessionStorage.getItem('olr_user') || sessionStorage.getItem('olr_vendor'));
}
function getSlug() {
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'product') return parts[1];
  return new URLSearchParams(window.location.search).get('slug') || '';
}

/* ── Gallery ─────────────────────────────────────────────── */
let images = [];
let current = 0;

function showImage(idx) {
  if (!images.length) return;
  idx = Math.max(0, Math.min(images.length - 1, idx));
  current = idx;

  const main = document.getElementById('galleryMain');
  if (getComputedStyle(main).position === 'static') main.style.position = 'relative';

  let pic = main.querySelector('.g-pic');
  if (!pic) {
    pic = document.createElement('div');
    pic.className = 'g-pic';
    pic.style.cssText = 'position:absolute;inset:0;background-size:contain;background-position:center;background-repeat:no-repeat;-webkit-touch-callout:none;user-select:none;';
    document.getElementById('galleryPlaceholder').style.display = 'none';
    main.insertBefore(pic, main.firstChild);
  }
  pic.style.backgroundImage = `url('${images[idx]}')`;

  document.getElementById('gPrev').classList.toggle('hidden', idx === 0);
  document.getElementById('gNext').classList.toggle('hidden', idx === images.length - 1);

  document.querySelectorAll('.g-dot').forEach((d, i) => d.classList.toggle('active', i === idx));
  document.querySelectorAll('.g-thumb').forEach((t, i) => t.classList.toggle('active', i === idx));
}

function buildGallery(imgs) {
  images = imgs;
  if (!imgs.length) return;

  const dotsEl = document.getElementById('galleryDots');
  if (imgs.length > 1) {
    dotsEl.innerHTML = imgs.map((_, i) =>
      `<div class="g-dot${i === 0 ? ' active' : ''}" onclick="showImage(${i})"></div>`
    ).join('');
  }

  const thumbsEl = document.getElementById('galleryThumbs');
  if (imgs.length > 1) {
    thumbsEl.innerHTML = imgs.map((url, i) => `
  <div class="g-thumb${i === 0 ? ' active' : ''}" onclick="showImage(${i})"
       style="background-image:url('${url}');background-size:cover;background-position:center;"></div>`).join('');
  }

  document.getElementById('gPrev').addEventListener('click', () => showImage(current - 1));
  document.getElementById('gNext').addEventListener('click', () => showImage(current + 1));

  showImage(0);
}

/* ── CTA ─────────────────────────────────────────────────── */
function renderCTA(loggedIn) {
  const chatBtn = loggedIn
    ? `<button class="btn btn-primary" onclick="startChat()" style="width:100%;padding:13px;font-size:15px;">💬 Chat with vendor</button>`
    : `<div class="cta-locked">
        <div class="cta-locked-icon">🔒</div>
        <p>Log in to chat with the vendor about this product.</p>
        <div class="cta-locked-btns">
          <a href="#" onclick="goToLoginWithReturn('login');return false;" class="btn btn-primary">Log in</a>
        </div>
      </div>`;
  document.getElementById('ctaSection').innerHTML = chatBtn;
}

let currentProduct = null;
let currentVendor = null;
let isWished = false;
const relatedWishedIds = new Set();

function toggleProductWish() {
  if (!isLoggedIn()) { window.location.href = '/user/login'; return; }
  const isVendorAcct = !!sessionStorage.getItem('olr_vendor');
  if (isVendorAcct) {
    toastError("Vendors can't use wishlist. Log in with a user account.");
    return;
  }
  if (!currentProduct) return;
  doToggleWish();
}

function goToLoginWithReturn(page) {
  sessionStorage.setItem('olr_return_after_login', window.location.href);
  window.location.href = `/user/${page}`;
}

async function doToggleWish() {
  const btn = document.getElementById('pWishBtn');
  const icon = document.getElementById('pWishIcon');
  if (isWished) {
    const res = await apiRequest(`/auth/user/wishlist/${currentProduct.id}`, 'DELETE');
    toastInfo(res.success ? 'Removed from wishlist.' : 'Removed from wishlist.');
    isWished = false;
    btn.classList.remove('active');
    icon.setAttribute('fill', 'none');
  } else {
    const res = await apiRequest('/auth/user/wishlist', 'POST', { product_id: currentProduct.id });
    toastSuccess(res.success ? 'Added to wishlist!' : 'Added to wishlist!');
    isWished = true;
    btn.classList.add('active');
    icon.setAttribute('fill', '#e53935');
  }
}

async function loadWishStatus() {
  if (!isLoggedIn() || sessionStorage.getItem('olr_vendor')) return;
  const res = await apiRequest('/auth/user/wishlist', 'GET');
  if (res.success && res.wishlist.some(w => w.product_id === currentProduct.id)) {
    isWished = true;
    document.getElementById('pWishBtn').classList.add('active');
    document.getElementById('pWishIcon').setAttribute('fill', '#e53935');
  }
}

/* ── Chat disclaimer ─────────────────────────────────────── */
let chatDisclaimerSeen = false;

function showChatDisclaimer(onProceed) {
  document.getElementById('chatDisclaimerModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'chatDisclaimerModal';
  modal.style.cssText = `
    position:fixed;inset:0;background:rgba(0,0,0,0.65);
    z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;
  `;

  modal.innerHTML = `
    <div style="
      background:#fff;border-radius:14px;padding:32px 28px 28px;
      max-width:420px;width:100%;
      border-top:4px solid #b91c1c;
    ">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style="flex-shrink:0;">
          <path d="M12 2L2 20h20L12 2Z" stroke="#b91c1c" stroke-width="2" stroke-linejoin="round"/>
          <path d="M12 9v5" stroke="#b91c1c" stroke-width="2" stroke-linecap="round"/>
          <circle cx="12" cy="17" r="1" fill="#b91c1c"/>
        </svg>
        <span style="font-size:16px;font-weight:700;color:#111;font-family:'Poppins',sans-serif;letter-spacing:-.01em;">
          Important Notice
        </span>
      </div>

      <p style="font-size:13.5px;color:#374151;line-height:1.75;margin:0 0 14px;font-family:'Inter',sans-serif;">
        OLR India is strictly a platform for connecting buyers and vendors.
        <strong style="color:#111;">We are not a party to any transaction</strong> - financial or otherwise -
        that takes place between you and the vendor.
      </p>
      <p style="font-size:13.5px;color:#374151;line-height:1.75;margin:0 0 20px;font-family:'Inter',sans-serif;">
        All payments, rentals, and purchase agreements are
        <strong style="color:#111;">solely your responsibility.</strong>
        OLR India holds no liability for any disputes, losses, fraud, or damages arising
        from transactions conducted outside this platform.
      </p>

      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 14px;margin-bottom:22px;">
        <p style="font-size:12.5px;color:#7f1d1d;margin:0;line-height:1.6;font-family:'Inter',sans-serif;">
          ⚠ Do the financial transaction very carefully. OLR India is not responsible for any financial transactions between vendor and customer.
        </p>
      </div>

      <button id="chatDisclaimerOk" style="
        width:100%;padding:13px;
        background:#111;color:#fff;
        border:none;border-radius:9px;
        font-size:14.5px;font-weight:600;
        cursor:pointer;font-family:'Poppins',sans-serif;
        letter-spacing:.01em;
      ">I Understand, Proceed to Chat</button>
    </div>
  `;

  document.body.appendChild(modal);

  document.getElementById('chatDisclaimerOk').addEventListener('click', async () => {
    modal.remove();
    chatDisclaimerSeen = true;
    apiRequest('/auth/user/chat-disclaimer-seen', 'POST').catch(() => { });
    if (onProceed) onProceed();
  });
}

/* ── Start chat ──────────────────────────────────────────── */
async function startChat() {
  if (!isLoggedIn()) { openLoginPopup(); return; }

  const isVendorAcct = !!sessionStorage.getItem('olr_vendor');
  if (isVendorAcct) {
    toastError("Vendors can't chat as a buyer. Log in with a user account.");
    return;
  }

  // 1. Fetch profile
  const profileRes = await apiRequest('/auth/user/profile', 'GET');

  // 2. Profile complete check
  if (profileRes.success && !profileRes.user.profile_complete) {
    openProfileCompleteModal(() => startChat());
    return;
  }
  
  // ── DISCLAIMER DISABLED - uncomment below 3 lines to enable chat disclaimer popup ──
  // 3. Disclaimer check (first time only - local flag prevents double-show)
  //if (!chatDisclaimerSeen && profileRes.success && !profileRes.user.chat_disclaimer_seen) {
    //showChatDisclaimer(() => startChat());
    //return;
  //}

  // 4. Open chat
  const account = getSessionAccount('user');
  if (!account || !currentProduct || !currentVendor) {
    toastError('Something went wrong. Please refresh and try again.');
    return;
  }

  toastInfo('Setting up chat…');

  const ok = await initChatAuth('user');
  if (!ok) return;

  const convId = await getOrCreateConversation({
    userId: account.id,
    vendorId: currentVendor.id,
    productId: currentProduct.id,
    userName: account.name,
    userPhoto: account.profile_photo || null,
    vendorName: currentVendor.name,
    vendorPhoto: currentVendor.profile_photo || null,
    productName: currentProduct.name,
  });

  if (window.innerWidth >= 768) {
    window.location.href = `/user/chat?conv=${convId}`;
    return;
  }
  openChatOverlay();
  openThread(convId);
}

function openLoginPopup(intent) {
  const title = document.getElementById('loginPopupTitle');
  const text = document.getElementById('loginPopupText');
  if (intent === 'wishlist') {
    title.textContent = 'Login to save to wishlist';
    text.textContent = 'Create a free account or log in to save this product and find it later.';
  } else {
    title.textContent = 'Login to chat with vendor';
    text.textContent = 'Create a free account or log in to contact this vendor and enquire about the product.';
  }
  document.getElementById('loginOverlay').classList.add('open');
}
function closeLoginPopup() { document.getElementById('loginOverlay').classList.remove('open'); }
document.getElementById('loginOverlay').addEventListener('click', function (e) {
  if (e.target === this) closeLoginPopup();
});

/* ── Share ───────────────────────────────────────────────── */
function shareProduct() {
  const url = `${window.location.origin}/product/${getSlug()}`;
  const title = document.getElementById('infoName').textContent || 'Check this on OLR India';
  if (navigator.share) {
    navigator.share({ title, text: title, url }).catch(() => { });
    return;
  }
  navigator.clipboard.writeText(url).then(() => toastSuccess('Link copied!')).catch(() => {
    const inp = document.createElement('input');
    inp.value = url; document.body.appendChild(inp);
    inp.select(); document.execCommand('copy');
    document.body.removeChild(inp);
    toastSuccess('Link copied!');
  });
}

/* ── Render listing type chip ────────────────────────────── */
function renderListingChip(listingType) {
  const isRent = listingType !== 'sell';
  const chip = document.getElementById('listingTypeChip');
  if (!chip) return;
  chip.style.cssText = '';
  chip.innerHTML = isRent
    ? `<span style="
        display:inline-flex;align-items:center;
        background:#EAF3FF;color:#1d4ed8;
        border:1.5px solid #bfdbfe;
        font-size:12.5px;font-weight:700;
        padding:5px 14px;border-radius:999px;
        font-family:var(--font-display);letter-spacing:.03em;
        text-transform:uppercase;
      ">For Rent</span>`
    : `<span style="
        display:inline-flex;align-items:center;
        background:#f0fdf4;color:#15803d;
        border:1.5px solid #bbf7d0;
        font-size:12.5px;font-weight:700;
        padding:5px 14px;border-radius:999px;
        font-family:var(--font-display);letter-spacing:.03em;
        text-transform:uppercase;
      ">For Sale</span>`;
}

/* ── Render pricing rows ─────────────────────────────────── */
function renderPricing(p) {
  let ph = '';
  if (p.category === 'Properties' || p.category === 'Warehouse & Storage') {
        if (p.area_value && p.area_unit) {
      ph += priceRow('Area', `${p.area_value} ${p.area_unit}`);
    }
    if (p.price_per_area) {
      ph += priceRow(`Per ${p.area_unit || 'unit'}`, `₹${p.price_per_area}`);
    }
    if (p.total_price) {
      ph += priceRow('Total price', `₹${p.total_price}`);
    }

    // Fallback for listings created before area-pricing existed on this
    // category - they only have the old sell/rent fields populated.
    if (!p.total_price && !p.price_per_area) {
      if (p.listing_type === 'sell') {
        if (p.selling_price) ph += priceRow('Selling price', `₹${p.selling_price}`);
        if (p.condition) ph += priceRow('Condition', p.condition);
      } else {
        if (p.rent_per_hour) ph += priceRow('Per hour', `₹${p.rent_per_hour}`);
        if (p.rent_per_km) ph += priceRow('Per km', `₹${p.rent_per_km}`);
        if (p.rent_per_day) ph += priceRow('Per day', `₹${p.rent_per_day}`);
        if (p.rent_per_month) ph += priceRow('Per month', `₹${p.rent_per_month}`);
        if (p.security_deposit) ph += priceRow('Security deposit', `₹${p.security_deposit}`, true);
      }
    }
  } else if (p.listing_type === 'sell') {
    if (p.selling_price) ph += priceRow('Selling price', `₹${p.selling_price}`);
    if (p.condition) ph += priceRow('Condition', p.condition);
  } else {
    if (p.rent_per_hour) ph += priceRow('Per hour', `₹${p.rent_per_hour}`);
    if (p.rent_per_km) ph += priceRow('Per km', `₹${p.rent_per_km}`);
    if (p.rent_per_day) ph += priceRow('Per day', `₹${p.rent_per_day}`);
    if (p.rent_per_month) ph += priceRow('Per month', `₹${p.rent_per_month}`);
    if (p.security_deposit) ph += priceRow('Security deposit', `₹${p.security_deposit}`, true);
  }
  document.getElementById('priceRows').innerHTML = ph;
}

/* ── Render vendor store button ──────────────────────────── */
function renderVendorStoreBtn(vendorId, vendorName, storeSlug) {
  const el = document.getElementById('vendorStoreBtn');
  if (!el) return;
  if (!storeSlug) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <a
      href="/store/${storeSlug}"
      style="
        display:inline-flex;align-items:center;gap:7px;
        margin-top:10px;padding:9px 18px;
        border-radius:999px;border:1.5px solid var(--c-border);
        background:transparent;font-size:13px;font-weight:600;
        font-family:var(--font-display);color:var(--c-ink-soft);
        cursor:pointer;text-decoration:none;transition:all .15s ease;
      "
      onmouseover="this.style.borderColor='var(--c-blue)';this.style.color='var(--c-blue)';"
      onmouseout="this.style.borderColor='var(--c-border)';this.style.color='var(--c-ink-soft)';"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
          stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
        <polyline points="9 22 9 12 15 12 15 22"
          stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
      Visit ${vendorName ? vendorName.split(' ')[0] : 'Vendor'}'s Store
    </a>
  `;
}

/* ── Related products ────────────────────────────────────── */
async function loadRelatedProducts(category, listingType, excludeId) {
  const section = document.getElementById('relatedProductsSection');
  if (!section) return;
  try {
    await loadRelatedWishStatus();
    const res = await apiRequest(
      `/products/public?category=${encodeURIComponent(category)}&listing_type=${listingType}&per_page=5`,
      'GET'
    );
    if (!res.success || !res.products || !res.products.length) {
      section.style.display = 'none';
      return;
    }
    const related = res.products.filter(p => p.id !== excludeId).slice(0, 4);
    if (!related.length) { section.style.display = 'none'; return; }

    const typeLabel = listingType === 'sell' ? 'For Sale' : 'For Rent';
    section.innerHTML = `
      <div style="max-width:1180px;margin:0 auto;padding:32px 20px 48px;">
        <h2 style="font-size:17px;font-weight:700;color:var(--c-ink);font-family:var(--font-display);margin:0 0 16px;">
          Related ${typeLabel} Listings
        </h2>
        <div class="product-grid" id="relatedGrid">
          ${related.map(p => buildRelatedCard(p, listingType)).join('')}
        </div>
      </div>
    `;
  } catch (e) {
    section.style.display = 'none';
  }
}

async function loadRelatedWishStatus() {
  if (!isLoggedIn() || sessionStorage.getItem('olr_vendor')) return;
  const res = await apiRequest('/auth/user/wishlist', 'GET');
  if (res.success) {
    res.wishlist.forEach(w => relatedWishedIds.add(w.product_id));
  }
}

async function toggleRelatedWish(btn, productId) {
  if (!isLoggedIn()) { window.location.href = '/user/login'; return; }
  if (sessionStorage.getItem('olr_vendor')) {
    toastError("Vendors can't use wishlist. Log in with a user account.");
    return;
  }

  const wasWished = relatedWishedIds.has(productId);

  // optimistic update
  if (wasWished) {
    relatedWishedIds.delete(productId);
    btn.classList.remove('active');
    btn.textContent = '♡';
  } else {
    relatedWishedIds.add(productId);
    btn.classList.add('active');
    btn.textContent = '♥';
  }

  try {
    if (wasWished) {
      const res = await apiRequest(`/auth/user/wishlist/${productId}`, 'DELETE');
      toastInfo(res.success ? 'Removed from wishlist.' : 'Removed from wishlist.');
    } else {
      const res = await apiRequest('/auth/user/wishlist', 'POST', { product_id: productId });
      toastSuccess(res.success ? 'Added to wishlist!' : 'Added to wishlist!');
    }
  } catch {
    // rollback on failure
    if (wasWished) {
      relatedWishedIds.add(productId);
      btn.classList.add('active');
      btn.textContent = '♥';
    } else {
      relatedWishedIds.delete(productId);
      btn.classList.remove('active');
      btn.textContent = '♡';
    }
    toastError('Failed to update wishlist.');
  }
}

function buildRelatedCard(p, listingType) {
  const imgHtml = p.image1
    ? `<div class="product-img" style="background-image:url('${p.image1}')"></div>`
    : `<div class="product-img-placeholder"></div>`;

  const badgeHtml = p.vendor_badge === 'featured'
    ? `<span class="vendor-badge badge-premium">★ Top Vendor</span>`
    : p.vendor_badge === 'verified'
      ? `<span class="vendor-badge badge-growth">✓ Verified</span>`
      : '';

  const conditionTag = (listingType === 'sell' && p.condition)
    ? `<span class="product-condition">${bsConditionLabel(p.condition)}</span>`
    : '';

  const distanceTag = (p.distance_km != null)
    ? `<span class="product-distance">${p.distance_km} km away</span>`
    : '';

  const wished = relatedWishedIds.has(p.id);
  const showWishBtn = !sessionStorage.getItem('olr_vendor') && !isAdminView;

  const wishBtnHtml = showWishBtn
    ? `<button class="product-wish-btn ${wished ? 'active' : ''}"
         onclick="event.preventDefault();event.stopPropagation();toggleRelatedWish(this,${p.id})"
         title="Save to wishlist">${wished ? '♥' : '♡'}</button>`
    : '';

  return `
    <a class="product-card" href="/product/${p.share_slug}">
      ${imgHtml}${badgeHtml}
      ${wishBtnHtml}
      <div class="product-body">
        <div class="product-cat">${p.category || ''}</div>
        <div class="product-title">${p.name}</div>
        <div class="product-bottom">
          <div class="product-price">${bsBuildPriceLabel(p)}</div>
          <div class="product-loc">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Z" stroke="currentColor" stroke-width="2"/></svg>
            ${p.city || p.vendor_city || ''}
          </div>
        </div>
        <div class="listing-type-chip ${listingType === 'sell' ? 'chip-sell' : 'chip-rent'}">
          ${listingType === 'sell' ? 'FOR SALE' : 'FOR RENT'}
        </div>
      </div>
    </a>`;
}

/* ── Load product ────────────────────────────────────────── */
async function loadProduct() {
  const slug = getSlug();
  if (!slug) { showError('Invalid product link.'); return; }
  try {
    isAdminView = await checkAdminView();

    const res = isAdminView
      ? await apiRequest(`/auth/admin/products/slug/${slug}`, 'GET')
      : await apiRequest(`/products/public/${slug}`, 'GET');

    if (!res.success) { showError(res.message || 'Product not found.'); return; }
    const p = res.product;
    const v = res.vendor;
    currentProduct = p;
    currentVendor = v;

    const listingType = p.listing_type || 'rent';

    // ── Dynamic SEO ──
    const productUrl = `https://olrindia.com/product/${p.share_slug}`;
    const cityText = p.city || 'India';
    const categoryText = p.category || 'Product';
    const typeWord = listingType === 'sell' ? 'Sale' : 'Rent';
    const productTitle = `${p.name} for ${typeWord} in ${cityText} – OLR India`;
    const productDesc = p.description
      ? `${p.description.slice(0, 130)}… ${listingType === 'sell' ? 'Buy' : 'Rent'} ${p.name} in ${cityText} from a trusted local vendor on OLR India. No middleman.`
      : `${listingType === 'sell' ? 'Buy' : 'Rent'} ${p.name} in ${cityText} from a trusted local vendor on OLR India. ${categoryText} available - no middleman, direct chat.`;
    const productImg = (p.images && p.images[0]) ? p.images[0] : 'https://olrindia.com/assets/og-banner.jpg';
    const productKeywords = `${p.name} ${listingType === 'sell' ? 'for sale' : 'on rent'}, ${p.name} in ${cityText}, ${categoryText} ${cityText}, OLR India`;

    document.title = productTitle;
    document.getElementById('metaDesc').setAttribute('content', productDesc);
    document.getElementById('metaKeywords').setAttribute('content', productKeywords);
    document.getElementById('metaCanonical').setAttribute('href', productUrl);
    document.getElementById('ogTitle').setAttribute('content', productTitle);
    document.getElementById('ogDesc').setAttribute('content', productDesc);
    document.getElementById('ogImage').setAttribute('content', productImg);
    document.getElementById('ogImageAlt').setAttribute('content', `${p.name} for ${typeWord} in ${cityText} – OLR India`);
    document.getElementById('ogUrl').setAttribute('content', productUrl);
    document.getElementById('twTitle').setAttribute('content', productTitle);
    document.getElementById('twDesc').setAttribute('content', productDesc);
    document.getElementById('twImage').setAttribute('content', productImg);
    document.getElementById('twImageAlt').setAttribute('content', `${p.name} for ${typeWord} – OLR India`);

    // ── Schema ──
    const rentPriceSpecifications = [
      [p.rent_per_hour, 'per hour'],
      [p.rent_per_day, 'per day'],
      [p.rent_per_month, 'per month'],
      [p.rent_per_km, 'per km'],
    ].filter(([price]) => price).map(([price, unitText]) => ({
      "@type": "UnitPriceSpecification",
      "price": price,
      "priceCurrency": "INR",
      "unitText": unitText,
    }));

        const schemaOffers = (p.total_price || p.price_per_area)
      ? {
        "@type": "Offer",
        "priceCurrency": "INR",
        "price": p.total_price ?? p.price_per_area ?? undefined,
        ...(p.price_per_area ? {
          "priceSpecification": {
            "@type": "UnitPriceSpecification",
            "price": p.price_per_area,
            "priceCurrency": "INR",
            "unitText": `per ${p.area_unit || 'unit'}`
          }
        } : {}),
        "availability": "https://schema.org/InStock",
        "areaServed": { "@type": "City", "name": cityText },
        "seller": {
          "@type": "Organization",
          "name": p.vendor_name || "OLR India Vendor",
          "member": { "@id": "https://olrindia.com/#organization" }
        }
      }
      : listingType === 'sell'
      ? {
        "@type": "Offer",
        "priceCurrency": "INR",
        "price": p.selling_price ?? undefined,
        "availability": "https://schema.org/InStock",
        "itemCondition": p.condition === 'New'
          ? "https://schema.org/NewCondition"
          : "https://schema.org/UsedCondition",
        "areaServed": { "@type": "City", "name": cityText },
        "seller": {
          "@type": "Organization",
          "name": p.vendor_name || "OLR India Vendor",
          "member": { "@id": "https://olrindia.com/#organization" }
        }
      }
      : {
        "@type": "Offer",
        "priceCurrency": "INR",
        "price": rentPriceSpecifications[0]?.price,
        "priceSpecification": rentPriceSpecifications,
        "availability": "https://schema.org/InStock",
        "areaServed": { "@type": "City", "name": cityText },
        "seller": {
          "@type": "Organization",
          "name": p.vendor_name || "OLR India Vendor",
          "member": { "@id": "https://olrindia.com/#organization" }
        }
      };

    document.getElementById('productSchema').textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      "name": p.name,
      "description": p.description || `${p.name} available for ${listingType === 'sell' ? 'sale' : 'rent'} in ${cityText} on OLR India`,
      "image": p.images || [],
      "url": productUrl,
      "category": p.category || "Product",
      "brand": { "@type": "Brand", "name": "OLR India" },
      ...((p.category === 'Properties' || p.category === 'Warehouse & Storage') &&
        p.area_value && p.area_unit ? {
          "additionalProperty": [{
            "@type": "PropertyValue",
            "name": "Area",
            "value": p.area_value,
            "unitText": p.area_unit
          }]
        } : {}),
      "offers": schemaOffers
    });

    // ── Gallery ──
    buildGallery(p.images || []);

    // ── Listing type chip ──
    renderListingChip(listingType);

    // ── Info ──
    document.getElementById('infoCat').textContent =
      p.category + (p.subcategory ? ' · ' + p.subcategory : '');
    document.getElementById('infoName').textContent = p.name;

    if (p.description) {
      document.getElementById('infoDesc').textContent = p.description;
    } else {
      document.getElementById('infoDescSection').style.display = 'none';
    }

    renderPricing(p);

    document.getElementById('infoLocation').textContent =
      [p.area, p.city, p.state, p.pincode].filter(Boolean).join(', ');

    // ── Vendor ──
    const av = document.getElementById('vendorAvatar');
    if (v.profile_photo) {
      av.innerHTML = `<img src="${v.profile_photo}" alt="${v.name}">`;
    } else {
      av.textContent = getInitials(v.name);
    }
    const vendorBadgeHtml = v.badge === 'featured'
      ? `<span style="display:inline-flex;align-items:center;gap:3px;background:#FFF8E1;color:#F59E0B;font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;margin-left:6px;">★ Top Vendor</span>`
      : v.badge === 'verified'
        ? `<span style="display:inline-flex;align-items:center;gap:3px;background:#e6f4ea;color:#1a7f37;font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;margin-left:6px;">✓ Verified</span>`
        : '';
    document.getElementById('vendorName').innerHTML = v.name + vendorBadgeHtml;
    document.getElementById('vendorSub').textContent =
      v.city ? `Based in ${v.city}` : 'OLR India Vendor';

    renderVendorStoreBtn(v.id, v.name, v.store_slug);

    document.getElementById('infoViews').textContent =
      (p.click_count || 0) > 0
        ? `${p.click_count} ${p.click_count === 1 ? 'person has' : 'people have'} viewed this listing`
        : 'Be the first to view this listing';

    if (isAdminView && res.admin_meta) renderAdminDetails(res.admin_meta);

    if (isAdminView) {
      renderAdminCTA();
      hideAdminChrome();
    } else if (sessionStorage.getItem('olr_vendor')) {
      hideVendorChrome();
    } else {
      renderCTA(isLoggedIn());
      loadWishStatus();
    }

    // ── View count ──
    const isVendorSession = !!sessionStorage.getItem('olr_vendor');
    const sessionVendor = JSON.parse(sessionStorage.getItem('olr_vendor') || 'null');
    const isOwner = sessionVendor?.id === currentVendor?.id;
    const viewKey = `olr_view_${p.id}`;
    const lastViewed = localStorage.getItem(viewKey);
    const cooldown = 24 * 60 * 60 * 1000;

    if (
      !isVendorSession &&
      !isOwner &&
      (!lastViewed || Date.now() - parseInt(lastViewed) > cooldown)
    ) {
      apiRequest(`/auth/vendor/products/${p.id}/click`, 'POST').catch(() => { });
      localStorage.setItem(viewKey, Date.now().toString());
    }

    document.getElementById('pageLoader').style.display = 'none';
    document.getElementById('pageContent').style.display = 'block';

    if (!isAdminView) loadRelatedProducts(p.category, listingType, p.id);

  } catch (err) {
    showError('Failed to load product. Please try again.');
  }
}

function priceRow(label, val, isDeposit = false) {
  return `<div class="price-row">
    <span class="price-row-label">${label}</span>
    <span class="price-row-val${isDeposit ? ' deposit' : ''}">${val}</span>
  </div>`;
}

function showError(msg) {
  document.getElementById('pageLoader').innerHTML = `
    <div style="font-size:40px;margin-bottom:12px;">😕</div>
    <h3 style="color:var(--c-ink);margin-bottom:6px;">Something went wrong</h3>
    <p>${msg}</p>
    <a href="/" style="margin-top:16px;display:inline-flex;padding:10px 22px;
      background:var(--grad-brand);color:#fff;border-radius:var(--r-md);
      font-weight:600;text-decoration:none;font-family:var(--font-display);">
      Back to home
    </a>`;
}

function openProfileCompleteModal(onSuccess) {
  document.getElementById('profileCompleteModal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'profileCompleteModal';
  modal.style.cssText = `
    position:fixed;inset:0;background:rgba(0,0,0,0.5);
    z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;
  `;
  modal.innerHTML = `
    <div style="background:#fff;border-radius:16px;padding:28px 24px;max-width:400px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.2);">
      <div style="font-size:32px;text-align:center;margin-bottom:12px;">👤</div>
      <h3 style="margin:0 0 8px;font-size:18px;font-weight:700;text-align:center;font-family:'Poppins',sans-serif;">Complete your profile</h3>
      <p style="margin:0 0 20px;font-size:13.5px;color:#6b7280;text-align:center;line-height:1.5;">
        Add your mobile and city so vendors can reach you back.
      </p>
      <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:20px;">
        <input id="pcMobile" type="tel" maxlength="10" placeholder="Mobile number (10 digits)"
          style="padding:11px 14px;border:1.5px solid #e5e7eb;border-radius:10px;font-size:14px;outline:none;font-family:'Inter',sans-serif;">
        <input id="pcPincode" type="text" maxlength="6" placeholder="Pincode (optional - auto fills city)"
          style="padding:11px 14px;border:1.5px solid #e5e7eb;border-radius:10px;font-size:14px;outline:none;font-family:'Inter',sans-serif;">
        <input id="pcCity" type="text" placeholder="City"
          style="padding:11px 14px;border:1.5px solid #e5e7eb;border-radius:10px;font-size:14px;outline:none;font-family:'Inter',sans-serif;">
      </div>
      <button id="pcSaveBtn" style="width:100%;padding:13px;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;border:none;border-radius:10px;font-size:15px;font-weight:600;cursor:pointer;font-family:'Poppins',sans-serif;margin-bottom:10px;">
        Save &amp; continue to chat
      </button>
      <button onclick="document.getElementById('profileCompleteModal').remove()"
        style="width:100%;padding:10px;background:none;border:none;color:#9ca3af;font-size:13px;cursor:pointer;">
        Maybe later
      </button>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById('pcPincode').addEventListener('input', async function () {
    if (this.value.length !== 6) return;
    try {
      const r = await fetch(`https://api.postalpincode.in/pincode/${this.value}`);
      const d = await r.json();
      if (d[0].Status === 'Success') {
        const po = d[0].PostOffice[0];
        document.getElementById('pcCity').value = po.District || po.Block || '';
      }
    } catch { }
  });

  document.getElementById('pcSaveBtn').addEventListener('click', async () => {
    const mobile = document.getElementById('pcMobile').value.trim();
    const city = document.getElementById('pcCity').value.trim();
    const pincode = document.getElementById('pcPincode').value.trim();
    if (!mobile || !city) { toastError('Please fill in mobile and city.'); return; }
    if (mobile.length !== 10) { toastError('Mobile must be 10 digits.'); return; }
    const res = await apiRequest('/auth/user/profile', 'PUT', { mobile, city, pincode });
    if (res.success) {
      document.getElementById('profileCompleteModal').remove();
      toastSuccess('Profile saved!');
      if (onSuccess) onSuccess();
    } else {
      toastError(res.message || 'Failed to save. Please try again.');
    }
  });

  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
}

function hideAdminChrome() {
  const wishBtn = document.getElementById('pWishBtn');
  if (wishBtn) wishBtn.style.display = 'none';
}

function hideVendorChrome() {
  const wishBtn = document.getElementById('pWishBtn');
  if (wishBtn) wishBtn.style.display = 'none';
  document.getElementById('ctaSection').innerHTML = `
    <div class="cta-locked">
      <div class="cta-locked-icon">🏪</div>
      <p>You're viewing this as a vendor account. Log in with a user account to chat or save this listing.</p>
    </div>`;
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted && currentProduct) {
    loadWishStatus();
    refreshRelatedWishButtons();
  }
});

async function refreshRelatedWishButtons() {
  if (!isLoggedIn() || sessionStorage.getItem('olr_vendor')) return;
  relatedWishedIds.clear();
  const res = await apiRequest('/auth/user/wishlist', 'GET');
  if (res.success) res.wishlist.forEach(w => relatedWishedIds.add(w.product_id));

  document.querySelectorAll('#relatedGrid .product-wish-btn').forEach(btn => {
    const match = btn.getAttribute('onclick')?.match(/toggleRelatedWish\(this,(\d+)\)/);
    if (!match) return;
    const pid = parseInt(match[1]);
    const wished = relatedWishedIds.has(pid);
    btn.classList.toggle('active', wished);
    btn.textContent = wished ? '♥' : '♡';
  });
}

/* ── Admin ───────────────────────────────────────────────── */
let isAdminView = false;

async function checkAdminView() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('admin') !== '1') return false;
  const res = await apiRequest('/auth/admin/profile', 'GET');
  return !!res.success;
}

function renderAdminCTA() {
  document.getElementById('ctaSection').innerHTML = `
    <button class="btn btn-primary" id="adminRemoveBtn"
      style="width:100%;padding:13px;font-size:15px;background:var(--c-error);">
      Remove this listing
    </button>
  `;
  document.getElementById('adminRemoveBtn').addEventListener('click', openAdminRemoveModal);
}

function openAdminRemoveModal() {
  document.getElementById('adminRemoveReasonInput').value = '';
  document.getElementById('adminRemoveModal').classList.add('is-open');
}
function closeAdminRemoveModal() {
  document.getElementById('adminRemoveModal').classList.remove('is-open');
}

function renderAdminDetails(adminMeta) {
  document.getElementById('adminDetailsSection').style.display = 'block';
  document.getElementById('adminStatusBadge').innerHTML = adminMeta.active
    ? `<span class="admin-badge admin-badge-live">Live</span>`
    : `<span class="admin-badge admin-badge-inactive">Inactive</span>`;
  document.getElementById('adminReviewedBadge').innerHTML = adminMeta.reviewed
    ? `<span class="admin-badge admin-badge-live">Viewed</span>`
    : `<span class="admin-badge admin-badge-flag">Unviewed</span>`;
  document.getElementById('adminClicksValue').textContent = adminMeta.clicks;
  document.getElementById('adminCreatedValue').textContent = adminMeta.created_at;
  document.getElementById('adminVendorPlanValue').textContent =
    adminMeta.vendor_plan.charAt(0).toUpperCase() + adminMeta.vendor_plan.slice(1);
  document.getElementById('adminVendorStatusBadge').innerHTML = adminMeta.vendor_active
    ? `<span class="admin-badge admin-badge-live">Active</span>`
    : `<span class="admin-badge admin-badge-suspended">Suspended</span>`;
  document.getElementById('adminVendorStrikesValue').textContent =
    adminMeta.vendor_strike_count > 0 ? `${adminMeta.vendor_strike_count} / 3` : 'None';
  document.getElementById('adminVendorEmailValue').textContent = adminMeta.vendor_email;
  document.getElementById('adminVendorMobileValue').textContent = adminMeta.vendor_mobile;
}

document.getElementById('adminRemoveCancel')?.addEventListener('click', closeAdminRemoveModal);

document.getElementById('adminRemoveConfirm')?.addEventListener('click', async () => {
  const reason = document.getElementById('adminRemoveReasonInput').value.trim();
  if (!reason) { toastError('Please explain why this listing is being removed.'); return; }
  if (!currentProduct) return;
  const res = await apiRequest(`/auth/admin/products/${currentProduct.id}/remove`, 'POST', { reason });
  closeAdminRemoveModal();
  if (res.success) {
    toastSuccess(
      res.auto_suspended
        ? 'Product removed. Vendor reached 3 strikes and was auto-suspended.'
        : `Product removed. Vendor now has ${res.strike_count} strike(s).`
    );
    setTimeout(() => { window.location.href = '/admin/products'; }, 1600);
  } else {
    toastError(res.message || 'Failed to remove product.');
  }
});

/* ── Swipe ───────────────────────────────────────────────── */
let touchStartX = 0;
document.getElementById('galleryMain').addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
}, { passive: true });
document.getElementById('galleryMain').addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(dx) > 40) dx < 0 ? showImage(current + 1) : showImage(current - 1);
}, { passive: true });

/* ── Keyboard ────────────────────────────────────────────── */
document.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') showImage(current - 1);
  if (e.key === 'ArrowRight') showImage(current + 1);
  if (e.key === 'Escape') closeLoginPopup();
});
['galleryMain', 'galleryThumbs'].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  ['contextmenu', 'dragstart', 'dblclick', 'selectstart'].forEach(ev =>
    el.addEventListener(ev, e => e.preventDefault())
  );
});

loadProduct();