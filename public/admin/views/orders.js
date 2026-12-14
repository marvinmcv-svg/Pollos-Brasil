// Live kanban board per store: realtime + refetch on reconnect/visibility + 60 s safety poll, beep and badge for new orders
import { sb, state, $, $$, esc, money, time, mins, STATUS, NEXT_LABEL, CHANNEL, SERVICE, storeSelect, bindStoreFilter, myStore, channel, beep, can, empty, loading, today } from "../lib.js";
import { openOrder, nextStatus, advance } from "./order-actions.js";

const COLS = [["new", ["new"]], ["confirmed", ["confirmed"]], ["brasa", ["preparing", "brasa"]], ["ready", ["ready"]], ["out_for_delivery", ["out_for_delivery"]]];
export default async function (el) {
  let orders = [], known = null, showClosed = false, timer, poll, debounce;
  el.innerHTML = `<div class="head"><h1>Pedidos</h1><div class="head__tools">${storeSelect()}<button class="btn btn--ghost btn--sm" id="closed">Ver cerrados de hoy</button>${"Notification" in window && Notification.permission === "default" ? `<button class="btn btn--ghost btn--sm" id="notif">🔔 Activar avisos</button>` : ""}</div></div><div id="board">${loading()}</div>`;
  bindStoreFilter(el, load);
  $("#closed", el).addEventListener("click", (e) => { showClosed = !showClosed; e.target.textContent = showClosed ? "Ver tablero" : "Ver cerrados de hoy"; render(); });
  const nb = $("#notif", el); if (nb) nb.addEventListener("click", () => Notification.requestPermission().then(() => nb.remove()));

  async function load() {
    const store = myStore(); const since = new Date(Date.now() - 36 * 3600e3).toISOString();
    let q = sb.from("orders").select("id, code, order_no, status, service, channel, store_id, created_at, scheduled_for, total, customer_name, possible_duplicate, rider_id, business_day, order_items(name, qty)").gte("created_at", since).order("created_at", { ascending: true }).limit(400);
    if (store) q = q.eq("store_id", store);
    const { data, error } = await q; if (error) { $("#board", el).innerHTML = empty("No se pudieron cargar los pedidos."); return; }
    orders = data || [];
    const ids = new Set(orders.map((o) => o.id));
    if (known) { const fresh = orders.filter((o) => !known.has(o.id) && o.status === "new"); if (fresh.length) { beep(); fresh.forEach((o) => (o._fresh = true)); if (document.hidden && "Notification" in window && Notification.permission === "granted") new Notification("Nuevo pedido · Pollo Brasil", { body: fresh.map((o) => `${o.code} · ${money(o.total)}`).join("\n"), icon: "/assets/brand/icon-192.png" }); } }
    known = ids; render();
  }
  function ageColor(o) { const m = mins(o.created_at); return m < 10 ? "#128a3c" : m < 20 ? "#d97706" : "#9f1239"; }
  function cardHtml(o) {
    const nx = nextStatus(o);
    return `<article class="ocard ${o._fresh ? "fresh" : ""}" data-id="${o.id}" style="--age:${ageColor(o)}">
      <div class="ocard__top"><span class="ocard__no">#${esc(o.order_no || "")}</span><span class="ocard__age">${mins(o.created_at)} min</span></div>
      <div class="muted" style="font-size:.85rem">${esc(o.code)} · ${esc(o.customer_name || "")}</div>
      <div class="ocard__meta"><span class="tag">${SERVICE[o.service]}</span><span class="tag">${CHANNEL[o.channel]}</span>${o.scheduled_for ? `<span class="tag tag--warn">⏰ ${time(o.scheduled_for)}</span>` : ""}${o.possible_duplicate ? `<span class="tag tag--warn">⚠ duplicado?</span>` : ""}${!myStore() ? `<span class="tag">${esc((state.stores.find((s) => s.id === o.store_id) || {}).name || "")}</span>` : ""}</div>
      <ul>${(o.order_items || []).map((i) => `<li>${i.qty}× ${esc(i.name)}</li>`).join("")}</ul>
      <div style="display:flex;justify-content:space-between;font-weight:800"><span>Total</span><span>${money(o.total)}</span></div>
      ${nx ? `<button class="btn btn--sm" data-adv="${nx}">${esc(NEXT_LABEL[nx] || STATUS[nx].label)}</button>` : ""}
    </article>`;
  }
  function render() {
    const open = orders.filter((o) => !["delivered", "cancelled"].includes(o.status));
    const newCount = open.filter((o) => o.status === "new").length;
    const badge = document.getElementById("new-badge"); if (badge) { badge.hidden = !newCount; badge.textContent = newCount; }
    document.title = (newCount ? `(${newCount}) ` : "") + "Pedidos · Pollo Brasil";
    if (showClosed) {
      const closed = orders.filter((o) => ["delivered", "cancelled"].includes(o.status) && o.business_day === today()).reverse();
      $("#board", el).innerHTML = closed.length ? `<div class="card table-wrap"><table><thead><tr><th>#</th><th>Código</th><th>Cliente</th><th>Estado</th><th>Total</th><th>Hora</th></tr></thead><tbody>${closed.map((o) => `<tr class="click" data-id="${o.id}"><td>${esc(o.order_no)}</td><td>${esc(o.code)}</td><td>${esc(o.customer_name || "")}</td><td>${STATUS[o.status].label}</td><td>${money(o.total)}</td><td>${time(o.created_at)}</td></tr>`).join("")}</tbody></table></div>` : empty("Todavía no hay pedidos cerrados hoy.");
      return;
    }
    let cols = COLS;
    if (can("rider")) cols = COLS.filter(([k]) => ["ready", "out_for_delivery"].includes(k));
    if (can("kitchen")) cols = COLS.filter(([k]) => k !== "out_for_delivery");
    const list = can("rider") ? open.filter((o) => o.service === "delivery") : open;
    $("#board", el).innerHTML = `<div class="board">${cols.map(([k, sts]) => { const os = list.filter((o) => sts.includes(o.status)); return `<section class="col"><h3>${STATUS[k].label}<span class="n">${os.length}</span></h3>${os.map(cardHtml).join("") || `<p class="muted" style="text-align:center;font-size:.85rem">—</p>`}</section>`; }).join("")}</div>`;
  }
  el.addEventListener("click", async (e) => {
    const adv = e.target.closest("[data-adv]");
    if (adv) { e.stopPropagation(); const o = orders.find((x) => x.id === adv.closest("[data-id]").dataset.id); adv.disabled = true; if (await advance(o, adv.dataset.adv)) load(); else adv.disabled = false; return; }
    const c = e.target.closest("[data-id]"); if (c) openOrder(c.dataset.id, load);
  });
  const refetch = () => { clearTimeout(debounce); debounce = setTimeout(load, 300); };
  channel("orders", (ch) => ch.on("postgres_changes", { event: "*", schema: "public", table: "orders", ...(myStore() ? { filter: `store_id=eq.${myStore()}` } : {}) }, refetch)
    .on("system", {}, (p) => { if (p && p.status === "ok") refetch(); }));
  const vis = () => { if (!document.hidden) load(); };
  document.addEventListener("visibilitychange", vis); window.addEventListener("online", load);
  timer = setInterval(render, 30000); poll = setInterval(load, 60000);
  await load();
  return { destroy() { clearInterval(timer); clearInterval(poll); clearTimeout(debounce); document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", load); } };
}
