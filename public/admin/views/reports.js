// Reports: date range + branch, KPI tiles vs targets, daily revenue + hourly charts, mixes, top items, cancel reasons, CSV
import { sb, state, $, esc, money, today, storeSelect, bindStoreFilter, myStore, storeName, CHANNEL, SERVICE, rpc, csv, toast, errMsg, loading, empty, STATUS, PAY } from "../lib.js";

// Operating targets (master prompt §13). Tiles turn amber/red when a target is missed.
const T = { prep: 20, door: 30, delivery: 45, late: 10, cancel: 3 };
const shift = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const tone = (v, target, invert) => v == null ? "" : (invert ? v <= target : v <= target) ? "good" : v <= target * 1.25 ? "warn" : "bad";

function lineChart(rows, key) {
  if (rows.length < 2) return '<p class="muted">Se necesita más de un día para la curva.</p>';
  const W = 640, H = 180, P = 28, max = Math.max(...rows.map((r) => +r[key])) || 1;
  const x = (i) => P + (i * (W - 2 * P)) / (rows.length - 1), y = (v) => H - P - (v / max) * (H - 2 * P);
  const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(+r[key]).toFixed(1)}`).join(" ");
  const step = Math.ceil(rows.length / 7);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas por día">
    <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="#e5dccb"/>
    <polygon points="${P},${H - P} ${pts} ${W - P},${H - P}" fill="rgba(18,138,60,.12)"/>
    <polyline points="${pts}" fill="none" stroke="#128a3c" stroke-width="2.5" stroke-linejoin="round"/>
    ${rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(+r[key])}" r="3" fill="#128a3c"><title>${r.day}: ${money(r[key])} · ${r.orders} pedidos</title></circle>${i % step === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${r.day.slice(5)}</text>` : ""}`).join("")}
    <text x="${P}" y="14">${money(max)}</text></svg>`;
}
function hourChart(rows) {
  const by = Object.fromEntries(rows.map((r) => [r.hour, r.orders])); const hrs = Array.from({ length: 24 }, (_, h) => (h + 10) % 24).filter((h) => h >= 10 || h <= 3 || by[h]);
  const W = 640, H = 160, P = 22, max = Math.max(1, ...Object.values(by)), bw = (W - 2 * P) / hrs.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pedidos por hora">${hrs.map((h, i) => { const v = by[h] || 0, bh = (v / max) * (H - 2 * P);
    return `<rect x="${P + i * bw + 2}" y="${H - P - bh}" width="${bw - 4}" height="${bh}" rx="3" fill="${v === max ? "#f0480f" : "#128a3c"}"><title>${h}:00 · ${v} pedidos</title></rect><text x="${P + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${h}</text>`; }).join("")}</svg>`;
}
const bars = (rows, label, val, fmt = (v) => v) => { const max = Math.max(1, ...rows.map((r) => +val(r)));
  return rows.length ? `<div class="bars">${rows.map((r) => `<div class="bar"><span>${esc(label(r))}</span><i style="width:${(100 * val(r)) / max}%"></i><b style="text-align:right">${fmt(val(r))}</b></div>`).join("")}</div>` : '<p class="muted">Sin datos</p>'; };

export default async function (el) {
  const d = today();
  el.innerHTML = `<div class="head"><h1>Reportes</h1><div class="head__tools">
    <div class="seg" id="quick"><button data-r="0">Hoy</button><button data-r="1">Ayer</button><button data-r="7" aria-pressed="true">7 días</button><button data-r="30">30 días</button></div>
    <input class="input input--sm" type="date" id="from" value="${shift(d, -6)}"><input class="input input--sm" type="date" id="to" value="${d}">
    ${storeSelect()}<button class="btn btn--ghost btn--sm" id="csv">Pedidos CSV</button></div></div><div id="rep">${loading()}</div>`;
  bindStoreFilter(el, load);
  async function load() {
    const from = $("#from", el).value, to = $("#to", el).value, store = myStore() || null;
    $("#rep", el).innerHTML = loading();
    let r; try { r = await rpc("report_summary", { p_from: from, p_to: to, p_store: store }); } catch (e) { $("#rep", el).innerHTML = empty(errMsg(e)); return; }
    $("#rep", el).innerHTML = `
      <div class="kpis">
        <div class="kpi"><span>Ventas</span><b>${money(r.revenue)}</b><small>${r.orders} pedido${r.orders == 1 ? "" : "s"}</small></div>
        <div class="kpi"><span>Ticket promedio</span><b>${money(r.avg_ticket)}</b></div>
        <div class="kpi"><span>Clientes</span><b>${r.customers}</b><small>${r.new_customers} nuevo${r.new_customers == 1 ? "" : "s"}</small></div>
        <div class="kpi ${tone(+r.cancelled_pct, T.cancel)}"><span>Cancelados</span><b>${r.cancelled_pct}%</b><small>Meta ≤ ${T.cancel}% · ${r.cancelled} pedidos</small></div>
        <div class="kpi ${tone(r.avg_prep_min, T.prep)}"><span>Preparación</span><b>${r.avg_prep_min ?? "—"} min</b><small>Meta ≤ ${T.prep} min</small></div>
        <div class="kpi ${tone(r.avg_door_min, T.door)}"><span>Pedido → salida</span><b>${r.avg_door_min ?? "—"} min</b><small>Meta ≤ ${T.door} min</small></div>
        <div class="kpi ${tone(r.avg_delivery_min, T.delivery)}"><span>Delivery total</span><b>${r.avg_delivery_min ?? "—"} min</b><small>Meta ≤ ${T.delivery} min</small></div>
        <div class="kpi ${tone(+r.late_pct, T.late)}"><span>Tarde (&gt; 45 min)</span><b>${r.late_pct}%</b><small>Meta ≤ ${T.late}%</small></div>
      </div>
      <div class="cols-2">
        <div class="card"><h2 style="margin-bottom:8px">Ventas por día</h2>${lineChart(r.by_day, "revenue")}</div>
        <div class="card"><h2 style="margin-bottom:8px">Pedidos por hora</h2>${hourChart(r.by_hour)}</div>
      </div>
      <div class="cols-2" style="margin-top:16px">
        <div class="card"><h2 style="margin-bottom:8px">Más vendidos</h2>${bars(r.top_items, (x) => x.item, (x) => x.qty, (v) => `${v} u.`)}</div>
        <div class="grid">
          ${store ? "" : `<div class="card"><h2 style="margin-bottom:8px">Por sucursal</h2>${bars(r.by_store, (x) => storeName(x.store), (x) => x.revenue, money)}</div>`}
          <div class="card"><h2 style="margin-bottom:8px">Por canal</h2>${bars(r.by_channel, (x) => CHANNEL[x.channel] || x.channel, (x) => x.orders, (v) => `${v}`)}</div>
          <div class="card"><h2 style="margin-bottom:8px">Por servicio</h2>${bars(r.by_service, (x) => SERVICE[x.service] || x.service, (x) => x.orders, (v) => `${v}`)}</div>
          <div class="card"><h2 style="margin-bottom:8px">Motivos de cancelación</h2>${bars(r.cancel_reasons, (x) => x.reason, (x) => x.count, (v) => `${v}`)}</div>
        </div>
      </div>`;
  }
  $("#quick", el).addEventListener("click", (e) => {
    const b = e.target.closest("[data-r]"); if (!b) return; const n = +b.dataset.r;
    $("#to", el).value = n === 1 ? shift(d, -1) : d; $("#from", el).value = n === 0 ? d : n === 1 ? shift(d, -1) : shift(d, -(n - 1));
    el.querySelectorAll("#quick button").forEach((x) => x.setAttribute("aria-pressed", x === b)); load();
  });
  ["from", "to"].forEach((id) => $("#" + id, el).addEventListener("change", () => { el.querySelectorAll("#quick button").forEach((x) => x.setAttribute("aria-pressed", "false")); load(); }));
  $("#csv", el).addEventListener("click", async () => {
    const store = myStore();
    let q = sb.from("orders").select("order_no, code, business_day, created_at, store_id, channel, service, status, customer_name, customer_phone, subtotal, delivery_fee, discount, total, payment_method, payment_status, cancel_reason")
      .gte("business_day", $("#from", el).value).lte("business_day", $("#to", el).value).order("created_at").limit(10000);
    if (store) q = q.eq("store_id", store);
    const { data, error } = await q; if (error) return toast(errMsg(error), "bad");
    csv(`pedidos_${$("#from", el).value}_${$("#to", el).value}`, data.map((o) => ({ ...o, store_id: storeName(o.store_id), channel: CHANNEL[o.channel], service: SERVICE[o.service], status: STATUS[o.status]?.label || o.status, payment_method: PAY[o.payment_method] || "" })));
  });
  await load();
}
