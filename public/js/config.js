/* Public backend config (safe to ship: the publishable key is limited by row-level security). */
(function (root, factory) {
  const C = factory();
  if (typeof module === "object" && module.exports) module.exports = C;
  else root.POLLO_CONFIG = C;
})(typeof self !== "undefined" ? self : this, function () {
  return {
    supabaseUrl: "https://fjzuwpzyspgyksqlmkki.supabase.co",
    supabaseKey: "sb_publishable_Z2vJcHwgxoBaUSoD-Jt3uw_xAJD6fgg",
    // Empty = use the page's own origin (works on workers.dev and on a custom domain)
    siteUrl: "",
  };
});
