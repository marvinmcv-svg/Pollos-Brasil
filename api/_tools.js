"use strict";
/*
 * BrasIA deterministic tools. The model proposes; this file validates and executes.
 * Every price, total, hour and id comes from public/js/data.js (the same catalog() the site and the DB seed use).
 */
const BRAND = require("../public/js/data.js");

const CAT = BRAND.catalog();
const CFG = BRAND.config;
const MONEY = (n) => `${CFG.currency} ${Number(n).toFixed(Number.isInteger(+n) ? 0 : 2)}`;
const OFFSET_MIN = -4 * 60; // America/La_Paz is UTC-4 all year (no DST)
const ALLERGEN_NOTE = "No tenemos información de alérgenos: consultá directamente con la sucursal antes de pedir.";
const MAX_LINES = 30, MAX_QTY = 50;
const STATUS_LABEL = {
  new: "Recibido", confirmed: "Confirmado", preparing: "Preparando", brasa: "En la brasa", ready: "Listo",
  out_for_delivery: "En camino", delivered: "Entregado", cancelled: "Cancelado",
};

/* ---------------- time helpers ---------------- */
function local(now) {
  const d = new Date((now instanceof Date ? now.getTime() : now) + OFFSET_MIN * 60000);
  return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10), hhmm: d.toISOString().slice(11, 16) };
}
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
const fmtMin = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
function branchWindow(b) { const o = toMin(b.open); let c = toMin(b.close); if (c <= o) c += 1440; return [o, c]; }
function openAt(b, min) { const [o, c] = branchWindow(b); return (min >= o && min < c) || (min + 1440 >= o && min + 1440 < c); }
function branchStatus(b, now) {
  const { min } = local(now); const [o, c] = branchWindow(b);
  const m = min < o && min + 1440 < c ? min + 1440 : min;
  if (m >= o && m < c) return c - m <= 30 ? { state: "closing_soon", closes_at: fmtMin(c), minutes_left: c - m } : { state: "open", closes_at: fmtMin(c) };
  return { state: "closed", opens_at: b.open };
}

/* ---------------- text helpers ---------------- */
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();
const words = (s) => norm(s).split(" ").filter(Boolean);
function hash(s) { // cyrb53: small deterministic hash, enough for a confirmation token
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/* ---------------- search index ---------------- */
// Local words, English and slang → menu words. Multi-word keys are consumed first.
const SYN = {
  "sin carne": "meatfree", "no meat": "meatfree", "vegetariano": "meatfree", "vegetariana": "meatfree", vegetarian: "meatfree", veggie: "meatfree", vegano: "meatfree", vegan: "meatfree",
  "hot sauce": "aji", "papas fritas": "papa", "french fries": "papa", "medio pollo": "medio", "pollo entero": "entero", "cuarto de pollo": "cuarto",
  chicken: "pollo", pollito: "pollo", broaster: "pollo", brasa: "pollo",
  presa: "cuarto", quarter: "cuarto", pechuga: "pecho", breast: "pecho", muslo: "pierna", pata: "pierna", leg: "pierna", thigh: "pierna",
  half: "medio", mitad: "medio", whole: "entero", completo: "entero", familiar: "entero",
  burger: "hamburguesa", hamburguesas: "hamburguesa", hambur: "hamburguesa", burguer: "hamburguesa",
  fries: "papa", papas: "papa", papitas: "papa", rice: "arroz", noodles: "fideo", pasta: "fideo", spaghetti: "fideo", tallarin: "fideo", fideos: "fideo",
  banana: "platano", plantain: "platano", guineo: "platano", platanos: "platano",
  soda: "bebida", refresco: "bebida", gaseosa: "bebida", drink: "bebida", drinks: "bebida", bebidas: "bebida", tomar: "bebida",
  coke: "coca", cocacola: "coca", chili: "aji", picante: "aji", llajua: "aji", salsa: "aji",
  kids: "cajita", nino: "cajita", ninos: "cajita", peques: "cajita", infantil: "cajita", juguete: "cajita",
  combo: "combo", promo: "promo", oferta: "promo", ofertas: "promo", jueves: "jueves", viernes: "viernes",
};
const SYN_MULTI = Object.keys(SYN).filter((k) => k.includes(" ")).sort((a, b) => b.length - a.length);
const KIND_RANK = { main: 0, combo: 1, promo: 1, drink: 2, side: 3, sauce: 3 };
const MEAT_FREE = (it) => ["side", "sauce", "drink"].includes(it.kind);
const MEAT_WORDS = new Set(["pollo", "carne", "carnes", "meat"]);

const INDEX = Object.values(CAT).map((it) => {
  const extra = [];
  if (it.kind === "drink") extra.push("bebida", "2l", "litros");
  if (it.cat === "pollos" || it.kind === "combo" || it.kind === "promo") extra.push("pollo");
  if (it.id.startsWith("hamb") || it.id === "cajita-feliz") extra.push("hamburguesa");
  if (it.kind === "combo") extra.push("combo", "jueves", "promo");
  if (it.kind === "promo") extra.push("promo", "viernes");
  if (/cuarto/.test(it.id)) extra.push("cuarto");
  if (MEAT_FREE(it)) extra.push("meatfree");
  return { it, name: words(it.name), desc: words(it.desc), extra };
});

function parseQuery(q) {
  let s = " " + norm(q) + " ";
  const drop = new Set();
  s = s.replace(/\b(?:sin|without|no)\s+([a-z0-9ñ]+)/g, (m, w) => {
    const key = (m.trim().split(" ")[0] + " " + w);
    if (SYN[key]) return " " + SYN[key] + " ";
    drop.add(SYN[w] || w); return " ";
  });
  for (const k of SYN_MULTI) s = s.replace(new RegExp(`\\b${k}\\b`, "g"), " " + SYN[k] + " ");
  const STOP = new Set(["de", "la", "el", "los", "las", "un", "una", "con", "y", "a", "al", "quiero", "me", "da", "dame", "algo", "que", "hay", "tienen", "the", "some", "i", "want", "por", "favor", "para", "mi", "en"]);
  const terms = words(s).filter((w) => !STOP.has(w)).map((w) => SYN[w] || w);
  return { terms: [...new Set(terms)], drop };
}
const wordHit = (term, list) => list.some((w) => w === term || (term.length >= 3 && w.startsWith(term)));

function search(query, limit = 6) {
  const { terms, drop } = parseQuery(query);
  if (!terms.length && !drop.size) return [];
  const wantsMeatFree = terms.includes("meatfree") || [...drop].some((d) => MEAT_WORDS.has(d));
  const scored = [];
  for (const row of INDEX) {
    let score = 0;
    for (const t of terms) {
      if (t === "meatfree") continue;
      if (wordHit(t, row.name)) score += 3; else if (wordHit(t, row.extra)) score += 2; else if (wordHit(t, row.desc)) score += 1;
    }
    if (wantsMeatFree) { if (MEAT_FREE(row.it)) score += row.it.kind === "drink" ? 2 : 3; else score -= 5; }
    for (const d of drop) if (wordHit(d, row.name) || wordHit(d, row.extra) || wordHit(d, row.desc)) score -= 6;
    if (score > 0) scored.push({ row, score });
  }
  scored.sort((a, b) => b.score - a.score || KIND_RANK[a.row.it.kind] - KIND_RANK[b.row.it.kind] || a.row.it.sort - b.row.it.sort);
  return scored.slice(0, limit).map((s) => s.row.it);
}

/* ---------------- resolving items ---------------- */
function resolve(ref) {
  if (!ref) return { none: true };
  const r = String(ref).trim();
  if (CAT[r]) return { item: CAT[r] };
  const n = norm(r);
  const exact = Object.values(CAT).find((it) => norm(it.name) === n);
  if (exact) return { item: exact };
  const hits = search(r, 4);
  if (!hits.length) return { none: true };
  // "coca 2 litros", "cuarto pecho": narrow by every term matching the name
  const { terms } = parseQuery(r);
  const strict = hits.filter((it) => terms.every((t) => wordHit(t, words(it.name)) || wordHit(t, INDEX.find((x) => x.it === it).extra)));
  if (strict.length === 1) return { item: strict[0] };
  if (hits.length === 1) return { item: hits[0] };
  const top = hits.filter((h, i, a) => i === 0 || h.kind === a[0].kind);
  if (top.length === 1) return { item: top[0] };
  return { options: top.slice(0, 4) };
}
// Size switch: the chicken comes as cuarto / medio / entero. Drinks only come in 2 litros.
const SIZES = { cuarto: "cuarto-pecho", medio: "medio", entero: "entero" };
function applySize(item, size) {
  if (!size) return { item };
  const s = norm(size);
  if (item.cat === "pollos") {
    const key = Object.keys(SIZES).find((k) => s.includes(k));
    if (!key) return { error: `El pollo viene en cuarto, medio o entero.` };
    if (key === "cuarto" && /cuarto/.test(item.id)) return { item };
    return { item: CAT[SIZES[key]] };
  }
  if (item.kind === "drink") return /2|dos/.test(s) ? { item } : { error: `${item.name} viene solo en botella de 2 litros.` };
  return { error: `${item.name} viene en un solo tamaño.` };
}

/* ---------------- cart helpers ---------------- */
const cartLines = (cart) => Object.entries(cart || {}).filter(([id, q]) => CAT[id] && q > 0).map(([id, q]) => ({ id, name: CAT[id].name, qty: q, price: CAT[id].price, total: CAT[id].price * q }));
const cartTotal = (cart) => cartLines(cart).reduce((s, l) => s + l.total, 0);
const cartView = (cart) => { const lines = cartLines(cart); return { lines: lines.map((l) => ({ id: l.id, name: l.name, qty: l.qty, total: MONEY(l.total) })), total: MONEY(cartTotal(cart)), total_number: cartTotal(cart), empty: !lines.length }; };
const todayDeal = (now) => { const d = local(now).day; return BRAND.weekly.find((w) => w.day === d) || null; };
const availableToday = (it, now) => it.day == null || it.day === local(now).day;
const dayName = (d) => BRAND.dayNames[d];

// Match a deal's parts against the cart. A drink part can be filled by any 2 L drink.
function matchParts(deal, cart) {
  const left = { ...cart }; const used = {}; const missing = [];
  for (const p of deal.parts || []) {
    let id = left[p] > 0 ? p : null;
    if (!id && CAT[p].kind === "drink") id = Object.keys(left).find((k) => left[k] > 0 && CAT[k] && CAT[k].kind === "drink") || null;
    if (id) { left[id]--; used[id] = (used[id] || 0) + 1; } else missing.push(p);
  }
  return { used, missing, usedValue: Object.entries(used).reduce((s, [id, q]) => s + CAT[id].price * q, 0) };
}
const dealParts = () => [...BRAND.combos, ...BRAND.promos].map((d) => ({ ...d, kind: CAT[d.id].kind }));
function separately(d) { return (d.parts || []).reduce((s, p) => s + CAT[p].price, 0); }

function dealHints(state, now) {
  const cart = state.cart || {}; const total = cartTotal(cart); const hints = [];
  for (const d of dealParts()) {
    if (!availableToday(d, now) || !d.parts) continue;
    const m = matchParts(d, cart);
    if (d.kind === "combo") {
      if (!m.missing.length) hints.push({ type: "switch_to_combo", combo_id: d.id, combo: d.name, price: MONEY(d.price), total_now: MONEY(total), total_if_accepted: MONEY(total - m.usedValue + d.price) });
      else if (m.missing.length === 1 && CAT[m.missing[0]].kind === "drink" && Object.keys(m.used).length) {
        const after = total - m.usedValue + d.price;
        hints.push({ type: "almost_combo", combo_id: d.id, combo: d.name, missing: CAT[m.missing[0]].name + " (o cualquier soda 2 L)", total_now: MONEY(total), total_if_accepted: MONEY(after),
          note: after <= total ? `Con el combo pagás ${MONEY(total - after)} menos y además te llevás la soda.` : `Por ${MONEY(after - total)} más te llevás también la soda.` });
      }
    } else if (d.kind === "promo") {
      const cuartos = Object.keys(cart).filter((id) => /^cuarto-/.test(id) && cart[id] > 0);
      if (cuartos.length) {
        const q = cuartos.reduce((s, id) => s + cart[id], 0); const val = cuartos.reduce((s, id) => s + CAT[id].price * cart[id], 0);
        hints.push({ type: "promo_of_the_day", promo_id: d.id, promo: d.name, price: MONEY(d.price), applies_to: cuartos.map((id) => CAT[id].name), total_now: MONEY(total), total_if_accepted: MONEY(total - val + d.price * q) });
      }
    }
  }
  if (BRAND.special) hints.push({ type: "special", name: BRAND.special.name });
  return hints;
}

/* ---------------- state ---------------- */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BRANCH = (id) => BRAND.branches.find((b) => b.id === id) || null;
function findBranch(name) {
  if (!name) return null; if (BRANCH(name)) return BRANCH(name);
  const n = norm(name);
  return BRAND.branches.find((b) => norm(b.name).includes(n) || n.includes(norm(b.name)) || norm(b.id.replace(/-/g, " ")).includes(n) || (b.aliases || []).some((a) => norm(a) === n)) || null;
}
function normPhone(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith(CFG.phonePrefix) && d.length === CFG.phoneDigits + CFG.phonePrefix.length) d = d.slice(CFG.phonePrefix.length);
  return d.length === CFG.phoneDigits && /^[67]/.test(d) ? d : null;
}
function cleanCart(c) {
  const out = {}; let n = 0;
  for (const [id, q] of Object.entries(c || {})) { if (!CAT[id] || n >= MAX_LINES) continue; const v = Math.max(0, Math.min(MAX_QTY, Math.floor(+q || 0))); if (v) { out[id] = v; n++; } }
  return out;
}
const str = (v, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
function sanitizeState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const o = s.order && typeof s.order === "object" ? s.order : {};
  const order = {};
  if (["delivery", "pickup"].includes(o.service)) order.service = o.service;
  if (BRANCH(o.branch)) order.branch = o.branch;
  for (const k of ["address", "reference", "name", "notes", "payment"]) if (str(o[k])) order[k] = str(o[k]);
  if (o.when === "asap" || /^([01]\d|2[0-3]):[0-5]\d$/.test(o.when || "")) order.when = o.when;
  if (normPhone(o.phone)) order.phone = normPhone(o.phone);
  if (o.location && isFinite(o.location.lat) && isFinite(o.location.lng) && Math.abs(o.location.lat) <= 90 && Math.abs(o.location.lng) <= 180)
    order.location = { lat: +(+o.location.lat).toFixed(6), lng: +(+o.location.lng).toFixed(6) };
  const history = (Array.isArray(s.history) ? s.history : []).slice(0, 3).map((h) => ({
    id: str(h && h.id, 60), at: +h.at || 0, branch: BRANCH(h && h.branch) ? h.branch : null, service: ["delivery", "pickup"].includes(h && h.service) ? h.service : null,
    cart: cleanCart(h && h.cart), track: h && UUID.test(h.track || "") ? h.track : null, code: str(h && h.code, 20) || null,
  })).filter((h) => Object.keys(h.cart).length || h.track);
  const stage = ["browsing", "awaiting_confirmation", "placed"].includes(s.stage) ? s.stage : "browsing";
  const out = { cart: cleanCart(s.cart), prevCart: s.prevCart ? cleanCart(s.prevCart) : null, order, stage, token: typeof s.token === "string" && /^[a-z0-9]{4,16}$/.test(s.token) ? s.token : null,
    upsold: !!s.upsold, newsShown: !!s.newsShown, history };
  if (s.placed && typeof s.placed === "object" && typeof s.placed.token === "string") {
    const p = s.placed;
    out.placed = { token: p.token.slice(0, 16), code: str(p.code, 20), url: typeof p.url === "string" && p.url.startsWith("https://wa.me/") ? p.url.slice(0, 3000) : null,
      track: UUID.test(p.track || "") ? p.track : null, total: +p.total || 0, branch: BRANCH(p.branch) ? p.branch : null };
  }
  if (out.stage === "awaiting_confirmation" && (!out.token || out.token !== orderToken(out))) { out.stage = "browsing"; out.token = null; }
  return out;
}
const orderToken = (state) => hash(JSON.stringify([Object.entries(state.cart).sort(), state.order.service, state.order.branch, state.order.address || "", state.order.reference || "", state.order.location || null, state.order.when, state.order.name, state.order.phone, state.order.notes || ""]));
function touchCart(state, next) { state.prevCart = { ...state.cart }; state.cart = cleanCart(next); if (state.stage !== "placed") { state.stage = "browsing"; state.token = null; } }

/* ---------------- order details ---------------- */
function missingDetails(state) {
  const o = state.order; const miss = [];
  if (!cartLines(state.cart).length) miss.push("productos");
  if (!o.service) miss.push("service (delivery o recoger)");
  if (!o.branch) miss.push("branch (sucursal)");
  if (o.service === "delivery" && !o.address && !o.location) miss.push("address (dirección o ubicación)");
  if (!o.when) miss.push("when (lo antes posible o una hora)");
  if (!o.name) miss.push("name (nombre)");
  if (!o.phone) miss.push("phone (WhatsApp, 8 dígitos)");
  return miss;
}
function timeProblem(state, now) {
  const o = state.order; const b = BRANCH(o.branch); if (!b || !o.when) return null;
  const { min } = local(now);
  if (o.when === "asap") { const st = branchStatus(b, now); return st.state === "closed" ? `${b.name} está cerrada ahora; abre a las ${b.open}. Podés programar el pedido para después de esa hora.` : null; }
  let t = toMin(o.when); const [op, cl] = branchWindow(b);
  if (t < op && t + 1440 < cl) t += 1440; // a time after midnight, before a late close
  if (t < op || t >= cl) return `${b.name} atiende de ${b.open} a ${b.close}; a las ${o.when} está cerrada.`;
  if (t < min) return `Las ${o.when} ya pasaron. Decime una hora más tarde o "lo antes posible".`;
  return null;
}
function dayProblem(state, now) {
  const bad = cartLines(state.cart).filter((l) => !availableToday(CAT[l.id], now));
  return bad.length ? bad.map((l) => `${l.name} es solo los ${dayName(CAT[l.id].day).toLowerCase()}`).join("; ") : null;
}
function waMessage(state, code, trackUrl) {
  const o = state.order; const b = BRANCH(o.branch); const L = [];
  L.push(`¡Hola ${BRAND.name}${b ? " " + b.name : ""}! 🍗`);
  L.push(o.service === "delivery" ? "Quiero hacer un pedido para *delivery*:" : "Quiero hacer un pedido para *recoger*:");
  cartLines(state.cart).forEach((l) => L.push(`• ${l.qty}× ${l.name} — ${MONEY(l.total)}`));
  L.push(`*Total: ${MONEY(cartTotal(state.cart))}*`);
  if (o.service === "delivery") {
    L.push(`🛵 Dirección: ${o.address || "-"}${o.reference ? ` (${o.reference})` : ""}`);
    if (o.location) L.push(`📍 Ubicación: https://maps.google.com/?q=${o.location.lat},${o.location.lng}`);
  }
  L.push(`⏰ ${o.when && o.when !== "asap" ? "Para las " + o.when : "Lo antes posible"}`);
  L.push(`👤 ${o.name}${o.phone ? " · " + o.phone : ""}`);
  if (o.payment) L.push(`💳 Pago: ${o.payment}`);
  if (o.notes) L.push(`📝 ${o.notes}`);
  if (code) L.push(`\nPedido *${code}* (por ${BRAND.ai})`);
  if (trackUrl) L.push(`Seguí tu pedido: ${trackUrl}`);
  return L.join("\n");
}
const waUrl = (num, text) => `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
const trackUrl = (site, token) => `${site || ""}${CFG.trackPath}?t=${token}`;
function readback(state) {
  const o = state.order; const b = BRANCH(o.branch);
  const L = cartLines(state.cart).map((l) => `${l.qty}× ${l.name} — ${MONEY(l.total)}`);
  L.push(`Total: ${MONEY(cartTotal(state.cart))}`);
  L.push(o.service === "delivery" ? `Delivery desde ${b.name} a: ${o.address || "tu ubicación 📍"}${o.reference ? ` (${o.reference})` : ""}${o.address && o.location ? " + pin 📍" : ""}` : `Recoger en ${b.name}`);
  if (o.service === "delivery") L.push("El costo del delivery te lo confirma la sucursal por WhatsApp.");
  L.push(`Hora: ${o.when === "asap" ? "lo antes posible" : o.when}`);
  L.push(`A nombre de: ${o.name} · ${o.phone}`);
  if (o.payment) L.push(`Pago: ${o.payment}`);
  if (o.notes) L.push(`Nota: ${o.notes}`);
  return L.join("\n");
}

/* ---------------- tool definitions ---------------- */
const S = (props, required = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const TOOLS = [
  { name: "search_menu", description: "Busca en el menú por nombre, ingrediente o tipo (acepta sinónimos, inglés y 'sin X').", input_schema: S({ query: { type: "string" } }, ["query"]) },
  { name: "get_item_details", description: "Precio, descripción y promos que incluyen un producto. Siempre avisa que no hay info de alérgenos.", input_schema: S({ item: { type: "string", description: "id o nombre" } }, ["item"]) },
  { name: "get_whats_new", description: "Lo destacado, los combos y la promo de hoy.", input_schema: S({}) },
  { name: "get_branches", description: "Sucursales: horario, si está abierta ahora, WhatsApp, dirección y mapa.", input_schema: S({ name: { type: "string" } }) },
  { name: "get_deals", description: "Promo de hoy, combos con ahorro y sugerencias según el carrito. Citá total_if_accepted tal cual.", input_schema: S({}) },
  { name: "cart_add", description: "Agrega productos al carrito por id o nombre. size opcional (cuarto/medio/entero).", input_schema: S({ items: { type: "array", items: S({ item: { type: "string" }, qty: { type: "integer", minimum: 1, maximum: 50 }, size: { type: "string" } }, ["item"]) } }, ["items"]) },
  { name: "cart_remove", description: "Quita un producto del carrito.", input_schema: S({ item: { type: "string" } }, ["item"]) },
  { name: "cart_set_qty", description: "Cambia la cantidad de un producto del carrito (0 lo quita).", input_schema: S({ item: { type: "string" }, qty: { type: "integer", minimum: 0, maximum: 50 } }, ["item", "qty"]) },
  { name: "cart_clear", description: "Vacía el carrito.", input_schema: S({}) },
  { name: "cart_view", description: "Muestra el carrito con el total.", input_schema: S({}) },
  { name: "cart_undo", description: "Deshace el último cambio del carrito.", input_schema: S({}) },
  { name: "cart_swap_to_combo", description: "Cambia las partes del carrito por el combo o la promo del día (si hoy aplica).", input_schema: S({ combo_id: { type: "string" } }, ["combo_id"]) },
  { name: "suggest_upsell", description: "Una sola sugerencia por conversación: completar combo, una bebida o una porción.", input_schema: S({}) },
  { name: "get_my_orders", description: "Lo de siempre: los últimos 3 pedidos de este dispositivo.", input_schema: S({}) },
  { name: "reorder", description: "Carga en el carrito un pedido anterior (index 0 = el último).", input_schema: S({ index: { type: "integer", minimum: 0, maximum: 2 } }, ["index"]) },
  { name: "set_order_details", description: "Guarda los datos del pedido y devuelve lo que falta. when = 'asap' o 'HH:MM'. phone = WhatsApp boliviano de 8 dígitos.", input_schema: S({
    service: { type: "string", enum: ["delivery", "pickup"] }, branch: { type: "string" }, address: { type: "string" }, reference: { type: "string" }, when: { type: "string" },
    name: { type: "string" }, phone: { type: "string" }, payment: { type: "string" }, notes: { type: "string" } }) },
  { name: "request_location", description: "Muestra el botón para compartir la ubicación (Entrega con Pin).", input_schema: S({}) },
  { name: "prepare_order", description: "Revisa que todo esté completo y arma el resumen para confirmar. Después terminá el turno y esperá el sí.", input_schema: S({}) },
  { name: "place_order", description: "Registra el pedido SOLO después de un sí explícito del cliente al resumen.", input_schema: S({ token: { type: "string" } }, ["token"]) },
  { name: "get_order_status", description: "Sigue tu Pollo: estado real del último pedido.", input_schema: S({}) },
  { name: "handoff_to_human", description: "Link de WhatsApp a una persona de la sucursal (quejas, reembolsos, eventos grandes, alergias serias).", input_schema: S({ reason: { type: "string" }, summary: { type: "string" } }, ["reason"]) },
  { name: "show_options", description: "Muestra 2 a 4 botones de respuesta rápida.", input_schema: S({ options: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 } }, ["options"]) },
  { name: "log_miss", description: "Registra algo que el cliente buscó y no tenemos.", input_schema: S({ text: { type: "string" }, reason: { type: "string" } }, ["text"]) },
];
const openaiTools = () => TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));

/* ---------------- execution ---------------- */
const brief = (it) => ({ id: it.id, name: it.name, price: MONEY(it.price), kind: it.kind, ...(it.day != null ? { only_on: dayName(it.day) } : {}) });
const log = (o) => { try { console.log(JSON.stringify(o)); } catch {} };

/**
 * Run one tool. ctx = { state, now, site, events: [], confirmed: bool, tokenAtStart, backend? }
 * Returns a JSON-able result for the model; pushes UI events onto ctx.events; mutates ctx.state.
 */
async function runTool(name, args, ctx) {
  args = args && typeof args === "object" ? args : {};
  const state = ctx.state; const now = ctx.now || new Date(); const ev = (e) => ctx.events.push(e);
  const cartEvent = () => ev({ type: "cart", cart: { ...state.cart } });
  switch (name) {
    case "search_menu": {
      const r = search(args.query, 6);
      if (!r.length) log({ evt: "brasia_miss", q: str(args.query, 100), reason: "no_results" });
      return { results: r.map(brief), ...(r.length ? {} : { note: "Sin resultados. Ofrecé ver el menú o algo parecido." }) };
    }
    case "get_item_details": {
      const r = resolve(args.item);
      if (r.options) return { ambiguous: true, options: r.options.map(brief) };
      if (!r.item) return { error: "No encontré ese producto en el menú." };
      const it = r.item;
      const deals = dealParts().filter((d) => (d.parts || []).includes(it.id)).map((d) => ({ id: d.id, name: d.name, price: MONEY(d.price), day: d.day != null ? dayName(d.day) : null }));
      return { ...brief(it), description: it.desc, ...(it.kind === "combo" ? { separately: MONEY(separately(it)), saving: MONEY(separately(it) - it.price) } : {}), included_in: deals, allergens: ALLERGEN_NOTE };
    }
    case "get_whats_new": {
      state.newsShown = true; const t = todayDeal(now);
      return { featured: BRAND.featured.map((id) => CAT[id]).filter(Boolean).map(brief), combos: BRAND.combos.map((c) => ({ ...brief(CAT[c.id]), detail: c.note })),
        today: t ? { name: t.title, price: MONEY(t.price), detail: t.desc } : null, coming: "Pronto abrimos la quinta sucursal (todavía sin fecha ni dirección)." };
    }
    case "get_branches": {
      const list = args.name ? [findBranch(args.name)].filter(Boolean) : BRAND.branches;
      if (!list.length) return { error: `No tenemos una sucursal con ese nombre. Sucursales: ${BRAND.branches.map((b) => b.name).join(", ")}.` };
      return { now: local(now).hhmm, branches: list.map((b) => ({ id: b.id, name: b.name, hours: `${b.open} a ${b.close}`, status: branchStatus(b, now), address: b.address })) };
    }
    case "get_deals": {
      const t = todayDeal(now); const d = local(now).day;
      return {
        today: dayName(d),
        promo_today: t ? { id: t.id, name: t.title, price: MONEY(t.price), detail: t.desc } : null,
        weekly: BRAND.weekly.map((w) => ({ day: dayName(w.day), id: w.id, name: w.title, price: MONEY(w.price) })),
        combos: BRAND.combos.map((c) => ({ id: c.id, name: c.name, price: MONEY(c.price), separately: MONEY(separately(c)), saving: MONEY(separately(c) - c.price), only_on: dayName(c.day), available_today: availableToday(c, now) })),
        hints: dealHints(state, now),
      };
    }
    case "cart_add": {
      const next = { ...state.cart }; const added = []; const problems = []; let opts = null;
      for (const raw of (Array.isArray(args.items) ? args.items : []).slice(0, 10)) {
        const r = resolve(raw && raw.item);
        if (r.options) { opts = r.options; problems.push(`"${str(raw.item, 40)}" puede ser varias cosas`); continue; }
        if (!r.item) { problems.push(`No tenemos "${str(raw && raw.item, 40)}"`); log({ evt: "brasia_miss", q: str(raw && raw.item, 100), reason: "cart_add" }); continue; }
        const sz = applySize(r.item, raw.size);
        if (sz.error) { problems.push(sz.error); continue; }
        const it = sz.item;
        if (!availableToday(it, now)) { problems.push(`${it.name} es solo los ${dayName(it.day).toLowerCase()}; hoy es ${dayName(local(now).day).toLowerCase()}.`); continue; }
        if (!next[it.id] && Object.keys(next).length >= MAX_LINES) { problems.push("El pedido llegó al máximo de productos distintos."); break; }
        const q = Math.max(1, Math.min(MAX_QTY, Math.floor(+raw.qty || 1)));
        next[it.id] = Math.min(MAX_QTY, (next[it.id] || 0) + q); added.push(`${q}× ${it.name}`);
      }
      if (added.length) { touchCart(state, next); cartEvent(); }
      if (opts) ev({ type: "options", options: opts.map((o) => o.name).slice(0, 4) });
      return { added, problems, ...(opts ? { options: opts.map(brief) } : {}), cart: cartView(state.cart) };
    }
    case "cart_remove": case "cart_set_qty": {
      const r = resolve(args.item); const it = r.item && state.cart[r.item.id] ? r.item : Object.values(CAT).find((x) => state.cart[x.id] && r.options && r.options.includes(x));
      if (!it) return { error: "Ese producto no está en el carrito.", cart: cartView(state.cart) };
      const next = { ...state.cart };
      const q = name === "cart_remove" ? 0 : Math.max(0, Math.min(MAX_QTY, Math.floor(+args.qty || 0)));
      if (q) next[it.id] = q; else delete next[it.id];
      touchCart(state, next); cartEvent(); return { ok: true, cart: cartView(state.cart) };
    }
    case "cart_clear": touchCart(state, {}); cartEvent(); return { ok: true, cart: cartView(state.cart) };
    case "cart_view": return cartView(state.cart);
    case "cart_undo": {
      if (!state.prevCart) return { error: "No hay nada para deshacer." };
      const prev = state.prevCart; touchCart(state, prev); state.prevCart = null; cartEvent(); return { ok: true, cart: cartView(state.cart) };
    }
    case "cart_swap_to_combo": {
      const d = dealParts().find((x) => x.id === args.combo_id);
      if (!d) return { error: "Ese combo no existe." };
      if (!availableToday(d, now)) return { error: `${d.name} es solo los ${dayName(d.day).toLowerCase()}.` };
      const next = { ...state.cart };
      if (d.kind === "promo") {
        const cuartos = Object.keys(next).filter((id) => /^cuarto-/.test(id)); const q = cuartos.reduce((s, id) => s + next[id], 0);
        if (!q) return { error: "No hay cuartos de pollo en el carrito para cambiar por la promo." };
        cuartos.forEach((id) => delete next[id]); next[d.id] = (next[d.id] || 0) + q;
      } else {
        const m = matchParts(d, next);
        if (m.missing.length > 1 || (m.missing.length === 1 && CAT[m.missing[0]].kind !== "drink")) return { error: "Faltan partes del combo en el carrito.", missing: m.missing.map((id) => CAT[id].name) };
        for (const [id, q] of Object.entries(m.used)) { next[id] -= q; if (next[id] <= 0) delete next[id]; }
        next[d.id] = (next[d.id] || 0) + 1;
      }
      touchCart(state, next); cartEvent(); return { ok: true, cart: cartView(state.cart) };
    }
    case "suggest_upsell": {
      if (state.upsold) return { none: true, note: "Ya sugeriste algo en esta conversación." };
      const lines = cartLines(state.cart); if (!lines.length) return { none: true };
      state.upsold = true;
      const combo = dealHints(state, now).find((h) => h.type === "switch_to_combo" || h.type === "almost_combo" || h.type === "promo_of_the_day");
      if (combo) return { suggestion: combo };
      const hasDrink = lines.some((l) => CAT[l.id].kind === "drink" || CAT[l.id].kind === "combo");
      const hasMain = lines.some((l) => ["main", "promo"].includes(CAT[l.id].kind));
      if (hasMain && !hasDrink) return { suggestion: { type: "drink", item: brief(CAT["coca-2l"]), alternatives: BRAND.drinks.map((d) => d.name) } };
      if (hasMain && !state.cart["porcion-aji"]) return { suggestion: { type: "addon", item: brief(CAT["porcion-aji"]), note: "Ají extra para acompañar." } };
      return { none: true };
    }
    case "get_my_orders": return { orders: state.history.map((h, i) => ({ index: i, code: h.code, branch: h.branch && BRANCH(h.branch).name, service: h.service, items: cartView(h.cart).lines, total: cartView(h.cart).total })) };
    case "reorder": {
      const h = state.history[Math.floor(+args.index || 0)];
      if (!h || !Object.keys(h.cart).length) return { error: "No encontré ese pedido anterior." };
      const next = {}; const skipped = [];
      for (const [id, q] of Object.entries(h.cart)) { if (availableToday(CAT[id], now)) next[id] = q; else skipped.push(`${CAT[id].name} (solo ${dayName(CAT[id].day).toLowerCase()})`); }
      touchCart(state, next); if (h.branch) state.order.branch = h.branch; if (h.service) state.order.service = h.service;
      cartEvent(); return { ok: true, cart: cartView(state.cart), branch: h.branch && BRANCH(h.branch).name, service: h.service, skipped };
    }
    case "set_order_details": {
      const o = state.order; const errors = [];
      if (args.service) { if (["delivery", "pickup"].includes(args.service)) o.service = args.service; else errors.push("service: delivery o pickup"); }
      if (args.branch) { const b = findBranch(args.branch); if (b) o.branch = b.id; else errors.push(`No existe la sucursal "${str(args.branch, 40)}". Opciones: ${BRAND.branches.map((x) => x.name).join(", ")}.`); }
      for (const k of ["address", "reference", "name", "notes", "payment"]) if (args[k] != null && str(args[k])) o[k] = str(args[k]);
      if (args.when) {
        const w = norm(args.when);
        if (/^(asap|ya|ahora|lo antes posible|cuanto antes)$/.test(w)) o.when = "asap";
        else { const m = String(args.when).match(/^(\d{1,2})[:.h](\d{2})$/) || String(args.when).match(/^(\d{1,2})$/);
          if (m) { const hh = +m[1], mm = +(m[2] || 0); if (hh < 24 && mm < 60) o.when = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; else errors.push("Hora inválida."); }
          else errors.push("when: 'asap' o 'HH:MM'."); }
      }
      if (args.phone) { const p = normPhone(args.phone); if (p) o.phone = p; else errors.push("El WhatsApp tiene que ser un número boliviano de 8 dígitos que empiece con 6 o 7."); }
      const tp = timeProblem(state, now); if (tp) errors.push(tp);
      if (state.stage === "awaiting_confirmation") { state.stage = "browsing"; state.token = null; }
      return { saved: { ...o }, errors, missing: missingDetails(state) };
    }
    case "request_location": ev({ type: "location" }); return { ok: true, note: "Apareció el botón para compartir la ubicación." };
    case "prepare_order": {
      const miss = missingDetails(state); if (miss.length) return { ready: false, missing: miss };
      const problem = timeProblem(state, now) || dayProblem(state, now); if (problem) return { ready: false, problem };
      state.token = orderToken(state); state.stage = "awaiting_confirmation";
      const summary = readback(state); ev({ type: "readback", summary });
      return { ready: true, token: state.token, summary, instruction: "Mostrá el resumen, preguntá si confirma y terminá el turno. No digas 'confirmado' todavía." };
    }
    case "place_order": {
      if (state.placed && state.placed.token === args.token && state.placed.url) {
        ev({ type: "order", id: state.placed.code, url: state.placed.url, track: state.placed.track ? trackUrl(ctx.site, state.placed.track) : null, branch: BRANCH(state.placed.branch).name, total: state.placed.total });
        return { ok: true, already_placed: true, code: state.placed.code };
      }
      if (!ctx.confirmed || !ctx.tokenAtStart || args.token !== ctx.tokenAtStart || state.token !== ctx.tokenAtStart || orderToken(state) !== ctx.tokenAtStart)
        return { error: "not_confirmed", note: "Todavía no hay un sí del cliente al resumen actual. Mostralo con prepare_order y esperá su respuesta." };
      const problem = timeProblem(state, now) || dayProblem(state, now); if (problem) { state.stage = "browsing"; state.token = null; return { error: problem }; }
      const o = state.order; const b = BRANCH(o.branch); const token = state.token;
      let code = "PB-" + token.slice(-5).toUpperCase().padStart(5, "0"), track = null, total = cartTotal(state.cart);
      const payload = {
        client_ref: `brasia-${token}-${o.phone}`, channel: "brasia", store: o.branch, service: o.service, customer_name: o.name, customer_phone: o.phone,
        address: o.address || null, reference: o.reference || null, lat: o.location ? o.location.lat : null, lng: o.location ? o.location.lng : null,
        scheduled_for: o.when && o.when !== "asap" ? o.when : null, notes: [o.notes, o.payment ? "Pago: " + o.payment : ""].filter(Boolean).join(" · ") || null,
        items: cartLines(state.cart).map((l) => ({ id: l.id, qty: l.qty })),
      };
      if (ctx.backend) {
        const res = await ctx.backend.placeOrder(payload).catch((e) => ({ ok: false, unreachable: true, error: String(e && e.message) }));
        if (res && res.ok) { code = res.code || code; track = UUID.test(res.tracking_token || "") ? res.tracking_token : null; total = +res.total || total; }
        else if (res && res.business) { state.stage = "browsing"; state.token = null; return { error: "backend_rejected", reason: res.reason || res.error, note: "Explicale el motivo en palabras simples y ofrecé una alternativa." }; }
        else log({ evt: "brasia_backend_down", error: res && res.error });
      }
      const url = waUrl(b.whatsapp, waMessage(state, code, track ? trackUrl(ctx.site, track) : null));
      const entry = { id: code, at: (now instanceof Date ? now : new Date(now)).getTime(), branch: o.branch, service: o.service, cart: { ...state.cart }, track, code };
      state.placed = { token, code, url, track, total, branch: o.branch };
      state.stage = "placed"; state.history = [entry, ...state.history.filter((h) => h.id !== code)].slice(0, 3);
      ev({ type: "order", id: code, url, track: track ? trackUrl(ctx.site, track) : null, branch: b.name, total, entry });
      return { ok: true, code, total: MONEY(total), branch: b.name, note: "El pedido está listo: decile que toque el botón verde para enviarlo por WhatsApp a la sucursal." + (track ? " También puede seguirlo con el botón 📍." : "") };
    }
    case "get_order_status": {
      const last = (state.placed && state.placed.track ? { track: state.placed.track, code: state.placed.code, branch: state.placed.branch } : null) || state.history.find((h) => h.track) || state.history[0];
      if (!last) return { error: "No encontré pedidos tuyos en este dispositivo." };
      const b = BRANCH(last.branch);
      if (b) ev({ type: "handoff", url: waUrl(b.whatsapp, `Hola ${BRAND.name} ${b.name}, consulto por mi pedido ${last.code || ""}`.trim()), to: b.name });
      if (!last.track) return { code: last.code, status: "unknown", note: "Este pedido no tiene seguimiento en línea; consultá a la sucursal con el botón." };
      ev({ type: "track", url: trackUrl(ctx.site, last.track), code: last.code });
      if (!ctx.backend) return { code: last.code, status: "unknown" };
      const r = await ctx.backend.trackOrder(last.track).catch(() => null);
      if (!r || !r.ok) return { code: last.code, status: "unknown", note: "No pude consultar el estado ahora; el botón de seguimiento lo muestra en vivo." };
      return { code: r.code || last.code, status: r.status, status_label: STATUS_LABEL[r.status] || r.status, updated_at: r.updated_at || null, eta: r.eta || null };
    }
    case "handoff_to_human": {
      const b = BRANCH(state.order.branch); const num = b ? b.whatsapp : CFG.callCenter;
      const text = `Hola ${BRAND.name}${b ? " " + b.name : ""}. ${str(args.reason, 200)}${args.summary ? " — " + str(args.summary, 600) : ""}`;
      ev({ type: "handoff", url: waUrl(num, text), to: b ? b.name : BRAND.name });
      return { ok: true, to: b ? b.name : BRAND.name, note: "Apareció el botón para hablar con una persona por WhatsApp." };
    }
    case "show_options": {
      const o = (Array.isArray(args.options) ? args.options : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 4);
      if (o.length >= 2) ev({ type: "options", options: o });
      return { ok: o.length >= 2 };
    }
    case "log_miss": log({ evt: "brasia_miss", q: str(args.text, 200), reason: str(args.reason, 100) }); return { ok: true };
    default: return { error: `Herramienta desconocida: ${name}` };
  }
}

/* ---------------- confirmation detection ---------------- */
function isYes(text) {
  const t = norm(text); if (!t || t.length > 60) return false;
  if (/\b(no|pero|cambia|cambiar|cambio|quita|quitar|saca|sacar|agrega|agregar|anade|mas|espera|mejor|aguanta|but|change|remove|add|wait|better)\b/.test(t)) return false;
  return /\b(si|sii+|sip|dale|ok|okay|okey|listo|confirmo|confirmar|confirma|de una|claro|perfecto|va|vale|correcto|eso|exacto|yes|yep|sure|go ahead|confirm|mandalo|manda|envia|envialo|hacelo|esta bien|todo bien)\b/.test(t);
}

module.exports = { BRAND, CAT, TOOLS, openaiTools, runTool, sanitizeState, isYes, search, resolve, local, branchStatus, cartView, cartTotal, dealHints, orderToken, todayDeal, MONEY, STATUS_LABEL };
