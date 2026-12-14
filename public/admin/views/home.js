// Today: KPIs, live counts per status, store status, latest orders
import { sb, state, $, esc, money, time, STATUS, pill, storeSelect, bindStoreFilter, myStore, channel, rpc, today, storeStatus, empty, loading } from "../lib.js";
import { openOrder } from "./order-actions.js";

export default async function (el) {
  el.innerHTML = `<div class="head"><h1>Hoy</h1><div class="head__tools">${storeSelect()}</div></div><div id="body">${loading()}</div>`;
  bindStoreFilter(el, load);
  let t;
  async function load() {
    const store = myStore() || null; const d = today();
    const [rep, ords, stores] = await Promise.all([
      rpc("report_summary", { p_from: d, p_to: d, p_store: store }).catch(() => null),
      (() => { let q = sb.from("orders").select("id, code, order_no, status, total, customer_name, created_at, store_id, service").eq("business_day", d).order("created_at", { ascending: false }).limit(200); return store ? q.eq("store_id", store) : q; })(),
      sb.from("stores").select("*").order("sort"),
    ]);
    if (stores.data) state.stores = stores.data;
    const os = ords.data || []; const r = rep || {};
    const counts = Object.keys(STATUS).map((s) => [s, os.filter((o) => o.status === s).length]);
    $("#body", el).innerHTML = `
      <div class="kpis">
        <div class="kpi"><span>Pedidos</span><b>${r.orders ?? 0}</b></div>
        <div class="kpi"><span>Ventas</span><b>${money(r.revenue)}</b></div>
        <div class="kpi"><span>Ticket promedio</span><b>${money(r.avg_ticket)}</b></div>
        <div class="kpi ${r.cancelled_pct > 3 ? "bad" : "good"}"><span>Cancelados</span><b>${r.cancelled ?? 0}</b><small>${r.cancelled_pct ?? 0}%</small></div>
      </div>
      <div class="cols-2">
        <div class="card"><h2 style="margin-bottom:10px">Últimos pedidos</h2>${os.length ? `<div class="table-wrap"><table><tbody>${os.slice(0, 12).map((o) => `<tr class="click" data-id="${o.id}"><td><b>#${esc(o.order_no)}</b> ${esc(o.code)}</td><td>${esc(o.customer_name || "")}</td><td>${pill(o.status)}</td><td style="text-align:right">${money(o.total)}</td><td class="muted">${time(o.created_at)}</td></tr>`).join("")}</tbody></table></div>` : empty("Todavía no hay pedidos hoy.")}</div>
        <div class="grid">
          <div class="card"><h2 style="margin-bottom:10px">En curso</h2><div class="seg">${counts.filter(([, n]) => n).map(([s, n]) => `<span class="pill" style="--c:${STATUS[s].color}">${STATUS[s].label}: ${n}</span>`).join("") || '<span class="muted">Sin pedidos</span>'}</div><p style="margin:12px 0 0"><a href="#/pedidos">Abrir tablero →</a></p></div>
          <div class="card"><h2 style="margin-bottom:10px">Sucursales</h2><table><tbody>${state.stores.map((s) => { const st = storeStatus(s); return `<tr><td>${esc(s.name)}</td><td><span class="pill" style="--c:${st.k === "open" ? "#128a3c" : st.k === "paused" ? "#d97706" : "#6b7280"}">${esc(st.t)}</span></td></tr>`; }).join("")}</tbody></table></div>
        </div>
      </div>`;
  }
  el.addEventListener("click", (e) => { const r = e.target.closest("[data-id]"); if (r) openOrder(r.dataset.id, load); });
  channel("home", (ch) => ch.on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => { clearTimeout(t); t = setTimeout(load, 500); })
    .on("postgres_changes", { event: "*", schema: "public", table: "stores" }, () => { clearTimeout(t); t = setTimeout(load, 500); }));
  const poll = setInterval(load, 60000);
  await load();
  return { destroy() { clearInterval(poll); clearTimeout(t); } };
}
