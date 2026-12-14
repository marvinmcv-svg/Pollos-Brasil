"use strict";
// Calls the public, security-definer RPCs with the publishable key (no secrets). 6 s timeout.
const CFG = require("../public/js/config.js");
const BUSINESS = /^(sold_out|store_closed|store_paused|delivery_unavailable|pickup_unavailable|invalid_phone|missing_address|missing_name|promo_not_today|empty_cart|unknown_item|unknown_store|too_many_items|bad_schedule|rate_limited|customer_blocked)/;
const REASONS = {
  sold_out: "se agotó uno de los productos", store_closed: "la sucursal está cerrada a esa hora", store_paused: "la sucursal pausó los pedidos en línea por un rato",
  delivery_unavailable: "esa sucursal no está haciendo delivery ahora (podés recoger)", pickup_unavailable: "esa sucursal no está tomando pedidos para recoger ahora",
  invalid_phone: "el número de WhatsApp no es válido", missing_address: "falta la dirección del delivery", missing_name: "falta el nombre", promo_not_today: "una promo del carrito no es de hoy",
  customer_blocked: "no se pudo registrar desde este número; que escriba directo a la sucursal por WhatsApp", bad_schedule: "la hora elegida no es válida",
  empty_cart: "el pedido está vacío", unknown_item: "hay un producto que ya no está en el menú", unknown_store: "esa sucursal no existe", too_many_items: "el pedido tiene demasiados productos",
  rate_limited: "se hicieron muchos pedidos seguidos desde ese número; esperá un ratito",
};
async function rpc(name, body, ms = 6000, fetchImpl = fetch) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchImpl(`${CFG.supabaseUrl}/rest/v1/rpc/${name}`, { method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json", apikey: CFG.supabaseKey }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const msg = String(j.message || "").trim(); const m = msg.match(BUSINESS); return { ok: false, error: msg, business: !!m, reason: m ? REASONS[m[1]] : null }; }
    return j;
  } finally { clearTimeout(t); }
}
const backend = (fetchImpl) => ({
  placeOrder: (payload) => rpc("place_order", { payload }, 6000, fetchImpl),
  trackOrder: (token) => rpc("track_order", { p_token: token }, 6000, fetchImpl),
});
module.exports = { backend, rpc, REASONS, configured: !!(CFG.supabaseUrl && CFG.supabaseKey) };
