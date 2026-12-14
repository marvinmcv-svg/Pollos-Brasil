// Pollo Brasil backoffice · shared library (Supabase client, state, formatters, UI helpers)
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const CFG = window.POLLO_CONFIG;
export const BRAND = window.POLLO;
export const sb = createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
export const state = { user: null, staff: null, stores: [], menu: [], reasons: [], storeFilter: localStorage.getItem("pb_admin_store") || "" };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const money = (n) => `Bs ${Number(n || 0).toLocaleString("es-BO", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const TZ = "America/La_Paz";
export const time = (iso) => iso ? new Date(iso).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }) : "";
export const dateTime = (iso) => iso ? new Date(iso).toLocaleString("es-BO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }) : "";
export const today = () => new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10); // business day (UTC-4, 04:00 cutoff)
export const ago = (iso) => { const m = Math.floor((Date.now() - new Date(iso)) / 60000); return m < 1 ? "ahora" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export const mins = (iso) => Math.floor((Date.now() - new Date(iso)) / 60000);

export const STATUS = {
  new: { label: "Nuevo", color: "#f0480f" }, confirmed: { label: "Confirmado", color: "#1f3c9c" }, preparing: { label: "Preparando", color: "#7a4cc2" },
  brasa: { label: "En la brasa", color: "#d97706" }, ready: { label: "Listo", color: "#128a3c" }, out_for_delivery: { label: "En camino", color: "#0e7490" },
  delivered: { label: "Entregado", color: "#4b5563" }, cancelled: { label: "Cancelado", color: "#9f1239" },
};
export const FLOW = { delivery: ["new", "confirmed", "brasa", "ready", "out_for_delivery", "delivered"], pickup: ["new", "confirmed", "brasa", "ready", "delivered"], dine_in: ["new", "confirmed", "brasa", "ready", "delivered"] };
export const NEXT_LABEL = { confirmed: "Confirmar", preparing: "Empezar", brasa: "A la brasa 🔥", ready: "¡Listo!", out_for_delivery: "Despachar 🛵", delivered: "Entregar" };
export const CHANNEL = { web: "Web", brasia: "BrasIA", whatsapp: "WhatsApp", phone: "Teléfono", walk_in: "Mostrador", pedidosya: "PedidosYa" };
export const SERVICE = { delivery: "Delivery", pickup: "Recoger", dine_in: "En local" };
export const ROLE = { owner: "Dueño", admin: "Admin", manager: "Encargado", cashier: "Cajero", kitchen: "Cocina", rider: "Repartidor" };
export const PAY = { cash: "Efectivo", qr: "QR", card: "Tarjeta", pedidosya: "PedidosYa", other: "Otro" };
export const pill = (s) => `<span class="pill" style="--c:${STATUS[s] ? STATUS[s].color : "#555"}">${esc(STATUS[s] ? STATUS[s].label : s)}</span>`;
export const storeName = (id) => (state.stores.find((s) => s.id === id) || {}).name || id || "Todas";
export const isAdmin = () => state.staff && ["owner", "admin"].includes(state.staff.role);
export const isMgr = () => state.staff && ["owner", "admin", "manager"].includes(state.staff.role);
export const can = (...roles) => state.staff && roles.includes(state.staff.role);
export const myStore = () => (isAdmin() ? state.storeFilter || "" : state.staff.store_id);

const ERR = {
  not_staff: "Tu usuario no tiene acceso.", forbidden: "No tenés permiso para esto.", forbidden_store: "Ese pedido es de otra sucursal.",
  role_forbidden: "Tu rol no puede hacer ese cambio.", reopen_needs_manager: "Solo un encargado puede reabrir un pedido cerrado.",
  cancel_needs_manager: "Ya empezó la preparación: solo un encargado puede cancelar.", recall_needs_manager: "Volver atrás requiere un encargado.",
  cancel_reason_required: "Elegí un motivo de cancelación.", cancel_note_required: "Escribí una nota para 'Otro motivo'.", not_delivery: "Ese pedido no es delivery.",
  only_owner: "Solo el dueño puede hacer eso.", weak_password: "La contraseña necesita al menos 8 caracteres.", bad_email: "Email inválido.",
  email_taken: "Ese email ya tiene un usuario.", store_required: "Elegí una sucursal para ese rol.", cannot_demote_self: "No podés quitarte permisos a vos mismo.",
  invalid_phone: "Teléfono inválido (8 dígitos).", missing_address: "Falta la dirección.", empty_cart: "Agregá productos.", unknown_store: "Elegí una sucursal.",
  promo_not_today: "Una promo no es de hoy.", bad_schedule: "Hora inválida.", "Invalid login credentials": "Email o contraseña incorrectos.",
};
export function errMsg(e) {
  const m = String((e && (e.message || e.error_description || e.error)) || e || "").trim();
  if (m.startsWith("sold_out:")) return `Agotado: ${m.slice(9)}`;
  if (m.startsWith("unknown_item")) return "Un producto ya no existe en el menú.";
  return ERR[m] || (m.includes("Failed to fetch") ? "Sin conexión. Reintentá." : m || "Algo salió mal.");
}
export async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; }

/* ---------- UI ---------- */
export function toast(msg, kind = "") {
  const t = document.createElement("div"); t.className = "toast " + kind; t.textContent = msg; $("#toasts").appendChild(t);
  setTimeout(() => t.classList.add("out"), 3200); setTimeout(() => t.remove(), 3700);
}
let openLayer = null;
function layer(cls, html, onClose) {
  closeLayer();
  const wrap = document.createElement("div"); wrap.className = "layer " + cls;
  wrap.innerHTML = `<div class="layer__bg" data-close></div><div class="layer__panel" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap); openLayer = { el: wrap, onClose };
  wrap.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeLayer(); });
  requestAnimationFrame(() => wrap.classList.add("open"));
  const f = wrap.querySelector("input, select, textarea, button:not([data-close])"); if (f) setTimeout(() => f.focus(), 60);
  return wrap.querySelector(".layer__panel");
}
export function closeLayer() { if (!openLayer) return; const { el, onClose } = openLayer; openLayer = null; el.remove(); if (onClose) onClose(); }
export const modal = (html, onClose) => layer("modal", html, onClose);
export const drawer = (html, onClose) => layer("drawer", html, onClose);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLayer(); });
export function confirmBox(text, okLabel = "Confirmar") {
  return new Promise((res) => {
    const p = modal(`<h3>${esc(text)}</h3><div class="actions"><button class="btn btn--ghost" data-close>Cancelar</button><button class="btn" data-ok>${esc(okLabel)}</button></div>`, () => res(false));
    p.querySelector("[data-ok]").addEventListener("click", () => { openLayer.onClose = null; closeLayer(); res(true); });
  });
}
export const empty = (t) => `<div class="empty">${esc(t)}</div>`;
export const loading = () => `<div class="empty"><span class="spin"></span></div>`;

/* ---------- beep (unlocked on first tap) ---------- */
let actx = null;
document.addEventListener("pointerdown", () => { if (!actx) try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }, { once: true });
export function beep() {
  if (!actx) return;
  [0, 0.22].forEach((t) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = "triangle"; o.frequency.value = 880 + t * 800;
    g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.4, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.18);
    o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.2); });
}

/* ---------- CSV ---------- */
export function csv(name, rows) {
  if (!rows.length) return toast("No hay datos para exportar");
  const cols = Object.keys(rows[0]);
  const q = (v) => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })); a.download = `${name}-${today()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- realtime channels, cleaned per route ---------- */
const channels = new Set();
export function channel(name, setup) { const ch = setup(sb.channel(name + "-" + Math.random().toString(36).slice(2))); ch.subscribe(); channels.add(ch); return ch; }
export function cleanupChannels() { for (const ch of channels) sb.removeChannel(ch); channels.clear(); }

export function storeSelect(id = "store-filter", withAll = true, value = myStore()) {
  if (!isAdmin()) return `<span class="pill" style="--c:#128a3c">${esc(storeName(state.staff.store_id))}</span>`;
  return `<select id="${id}" class="input input--sm">${withAll ? `<option value="">Todas las sucursales</option>` : ""}${state.stores.map((s) => `<option value="${esc(s.id)}" ${s.id === value ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
}
export function bindStoreFilter(root, onChange) {
  const sel = $("#store-filter", root); if (!sel) return;
  sel.addEventListener("change", () => { state.storeFilter = sel.value; localStorage.setItem("pb_admin_store", sel.value); onChange(); });
}
export function storeStatus(s) {
  if (!s.active) return { k: "off", t: "Inactiva" };
  if (s.is_paused && (!s.paused_until || new Date(s.paused_until) > new Date())) return { k: "paused", t: "Pausada" + (s.paused_until ? ` hasta ${time(s.paused_until)}` : "") };
  const lp = new Date(Date.now() - 4 * 3600e3); const m = lp.getUTCHours() * 60 + lp.getUTCMinutes();
  const toM = (t) => { const [h, mm] = String(t).split(":").map(Number); return h * 60 + mm; };
  let o = toM(s.open_time), c = toM(s.close_time); if (c <= o) c += 1440;
  const open = (m >= o && m < c) || (m + 1440 >= o && m + 1440 < c);
  return open ? { k: "open", t: "Abierta" } : { k: "closed", t: `Cerrada · abre ${String(s.open_time).slice(0, 5)}` };
}
