#!/usr/bin/env node
// Live checks against Supabase. Public part needs no secrets; staff part runs only with passwords:
//   node tests/backend.e2e.js [ownerEmail ownerPw]
// Creates test orders (client_ref "e2e-…", customer name "E2E Test"); cancel/clean them from /admin or SQL afterwards.
"use strict";
const CFG = require("../public/js/config.js");
const B = require("../public/js/data.js");
const H = { "Content-Type": "application/json", apikey: CFG.supabaseKey };
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };
const rpc = async (name, body, headers = H) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const get = async (path, headers = H) => { const r = await fetch(`${CFG.supabaseUrl}/rest/v1/${path}`, { headers }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const dow = new Date(Date.now() - 4 * 3600e3 - 4 * 3600e3).getUTCDay(); // business day in La Paz
const promoNotToday = Object.values(B.catalog()).find((i) => i.day != null && i.day !== dow);
const ref = () => "e2e-" + Math.random().toString(36).slice(2);
const base = (extra = {}) => ({ client_ref: ref(), channel: "web", store: "santos-dumont", service: "pickup", customer_name: "E2E Test", customer_phone: "70000001", items: [{ id: "medio", qty: 1 }, { id: "coca-2l", qty: 1 }], ...extra });

(async () => {
  const menu = await get("menu_items?select=id,price&id=eq.medio");
  ok(menu.status === 200 && menu.body[0] && +menu.body[0].price === 65, "anon can read the public menu");
  for (const t of ["orders", "customers", "order_items", "staff", "audit_log"]) {
    const r = await get(`${t}?select=*&limit=1`);
    ok(r.status === 401 || r.status === 403 || (Array.isArray(r.body) && r.body.length === 0), `anon cannot read ${t} (${r.status})`);
  }
  const p = base({ items: [{ id: "medio", qty: 1, price: 1, unit_price: 1 }, { id: "coca-2l", qty: 1 }] });
  const placed = await rpc("place_order", { payload: p });
  const now = new Date(); const lp = (now.getUTCHours() + 20) % 24;
  if (placed.status !== 200 && /store_closed/.test(placed.body.message || "")) { console.log(`(stores closed now, ${lp}h in La Paz: skipping order checks)`); }
  else {
    ok(placed.status === 200 && placed.body.ok && /^PB-[A-Z2-9]{5}$/.test(placed.body.code), `place_order works (${placed.body.code || placed.body.message})`);
    ok(+placed.body.total === 87, "server prices from menu_items (client price ignored)");
    const again = await rpc("place_order", { payload: p });
    ok(again.body.duplicate === true && again.body.code === placed.body.code, "idempotent on client_ref");
    const tr = await rpc("track_order", { p_token: placed.body.tracking_token });
    ok(tr.body.ok && tr.body.status === "new" && tr.body.first_name === "E2E" && !("customer_phone" in tr.body) && !("address" in tr.body), "track_order: status, first name only, no phone/address");
    const bad = await rpc("track_order", { p_token: "00000000-0000-4000-8000-000000000000" });
    ok(bad.body.ok === false, "track_order unknown token → not_found");
    const promo = await rpc("place_order", { payload: base({ items: [{ id: promoNotToday.id, qty: 1 }] }) });
    ok(/promo_not_today/.test(promo.body.message || ""), `day-restricted promo refused on the wrong day (${promoNotToday.id})`);
    const ph = await rpc("place_order", { payload: base({ customer_phone: "12345" }) });
    ok(/invalid_phone/.test(ph.body.message || ""), "invalid phone refused");
    const ad = await rpc("place_order", { payload: base({ service: "delivery" }) });
    ok(/missing_address/.test(ad.body.message || ""), "delivery without address refused");
    const ch = await rpc("place_order", { payload: base({ channel: "pedidosya" }) });
    ok(/bad_channel/.test(ch.body.message || ""), "public cannot use staff channels");
    const it = await rpc("place_order", { payload: base({ items: [{ id: "caviar", qty: 1 }] }) });
    ok(/unknown_item/.test(it.body.message || ""), "unknown item refused");
  }
  const st = await rpc("set_order_status", { p_order: "00000000-0000-4000-8000-000000000000", p_status: "ready" });
  ok(st.status >= 400, "anon cannot change order status");
  console.log(fails ? `\n${fails} check(s) failed` : "\nAll public checks passed");
  process.exit(fails ? 1 : 0);
})();
