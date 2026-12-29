/* ============================================================
   OLR INDIA - ADMIN OVERVIEW PAGE JS
   Requires: admin-nav.js
   ============================================================ */

async function loadStats() {
  const res = await apiRequest('/auth/admin/stats', 'GET');
  if (!res.success) return;
  const s = res.stats;

  // ── Totals ────────────────────────────────────────────────
  document.getElementById('statUsers').textContent          = s.total_users;
  document.getElementById('statVerifiedUsers').textContent  = s.verified_users;
  document.getElementById('statVendors').textContent        = s.total_vendors;
  document.getElementById('statProducts').textContent       = s.total_products;
  document.getElementById('statActiveProducts').textContent = s.active_products;
  document.getElementById('statInactiveProducts').textContent = s.inactive_products;

  // ── Rent vs Sell ──────────────────────────────────────────
  document.getElementById('statRentProducts').textContent       = s.rent_products;
  document.getElementById('statSellProducts').textContent       = s.sell_products;
  document.getElementById('statActiveRentProducts').textContent = s.active_rent_products;
  document.getElementById('statActiveSellProducts').textContent = s.active_sell_products;

  // ── Vendors ───────────────────────────────────────────────
  document.getElementById('statVerifiedVendors').textContent  = s.verified_vendors;
  document.getElementById('statFlagged').textContent          = s.flagged_vendors;
  document.getElementById('statSuspended').textContent        = s.suspended_vendors;

  // ── Vendors by Plan ───────────────────────────────────────
  document.getElementById('statPlanFree').textContent           = s.vendors_by_plan.free;
  document.getElementById('statPlanStarter').textContent        = s.vendors_by_plan.starter;
  document.getElementById('statPlanGrowth').textContent         = s.vendors_by_plan.growth;
  document.getElementById('statPlanPremium').textContent        = s.vendors_by_plan.premium;
  document.getElementById('statPlanStarterYearly').textContent  = s.vendors_by_plan.starter_yearly;
  document.getElementById('statPlanGrowthYearly').textContent   = s.vendors_by_plan.growth_yearly;
  document.getElementById('statPlanPremiumYearly').textContent  = s.vendors_by_plan.premium_yearly;

  // ── Moderation ────────────────────────────────────────────
  document.getElementById('statUnreviewed').textContent    = s.unreviewed_products;
  document.getElementById('statAdminRemoved').textContent  = s.admin_removed_products;

  // ── This Month ────────────────────────────────────────────
  document.getElementById('statNewUsers').textContent    = s.new_users_this_month;
  document.getElementById('statNewVendors').textContent  = s.new_vendors_this_month;
  document.getElementById('statNewProducts').textContent = s.new_products_this_month;
}

document.addEventListener('DOMContentLoaded', () => {
  loadAdminProfile();
  loadStats();
});