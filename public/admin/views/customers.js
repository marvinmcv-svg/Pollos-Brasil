// CRM: segments, search, filters, CSV, profile with history, favourite items, addresses and editable fields
import { sb, state, $, $$, esc, money, dateTime, storeName, toast, errMsg, drawer, csv, empty, loading, pill } from "../lib.js";
import { openOrder } from "./order-actions.js";

const DAY = 86400e3;
function segment(c, vipMin) {
  const days = c.last_order_at ? (Date.now() - new Date(c.last_order_at)) / DAY : null;
  if (!c.orders_count) return "none";
  if (+c.total_spent >= vipMin) return "vip";
  if (days > 60) return "lost";
  if (c.orders_count >= 3 && days < 30) return "frequent";
  if (c.orders_count >= 2 && days >= 30) return "risk";
  if (c.orders_count === 1) return "new";
  return "occasional";
}
const SEG = { vip: "VIP", frequent: "Frecuente", risk: "En riesgo", new: "Nuevo", occasional: "Ocasional", lost: "Perdido", none: "Sin pedidos" };
const SEGC = { vip: "#d97706", frequent: "#128a3c", risk: "#f0480f", new: "#1f3c9c", occasional: "#6b7280", lost: "#9f1239", none: "#9ca3af" };

export default async function (el) {
  let all = [], seg = "", q = "", sort = "last";
  el.innerHTML = `<div class="head"><h1>Clientes</h1><div class="head__tools"><input class="input input--sm" id="q" placeholder="Nombre o teléfono"><select class="input input--sm" id="sort"><option value="last">Último pedido</option><option value="spent">Más gastado</option><option value="count">Más pedidos</option></select><button class="btn btn--ghost btn--sm" id="csv">Exportar CSV</button></div></div>
    <div class="seg" id="segs" style="margin-bottom:12px"></div><div id="list">${loading()}</div>`;
  const { data, error } = await sb.from("customers").select("*").order("last_order_at", { ascending: false, nullsFirst: false }).limit(5000);
  if (error) { $("#list", el).innerHTML = empty(errMsg(error)); return; }
  all = data || [];
  const spent = all.map((c) => +c.total_spent).sort((a, b) => b - a);
  const vipMin = Math.max(500, spent[Math.floor(spent.length * 0.1)] || 0); // VIP: top 10% or ≥ Bs 500
  all.forEach((c) => (c._seg = segment(c, vipMin)));
  function render() {
    const counts = {}; all.forEach((c) => (counts[c._seg] = (counts[c._seg] || 0) + 1));
    $("#segs", el).innerHTML = `<button aria-pressed="${!seg}" data-seg="">Todos (${all.length})</button>` + Object.keys(SEG).map((k) => `<button aria-pressed="${seg === k}" data-seg="${k}">${SEG[k]} (${counts[k] || 0})</button>`).join("");
    const nq = q.toLowerCase();
    let list = all.filter((c) => (!seg || c._seg === seg) && (!nq || (c.name || "").toLowerCase().includes(nq) || c.phone.includes(nq.replace(/\D/g, "") || "~")));
    list = list.sort((a, b) => sort === "spent" ? b.total_spent - a.total_spent : sort === "count" ? b.orders_count - a.orders_count : String(b.last_order_at || "").localeCompare(String(a.last_order_at || "")));
    $("#list", el).innerHTML = list.length ? `<div class="card table-wrap"><table><thead><tr><th>Cliente</th><th>Teléfono</th><th>Segmento</th><th>Pedidos</th><th>Gastado</th><th>Último</th><th>Sucursal</th></tr></thead><tbody>${list.slice(0, 300).map((c) => `<tr class="click" data-c="${c.id}"><td>${esc(c.name || "—")}${c.blocked ? ' <span class="tag tag--warn">bloqueado</span>' : ""}</td><td>${esc(c.phone)}</td><td><span class="pill" style="--c:${SEGC[c._seg]}">${SEG[c._seg]}</span></td><td>${c.orders_count}</td><td>${money(c.total_spent)}</td><td class="muted">${dateTime(c.last_order_at)}</td><td>${esc(storeName(c.preferred_store))}</td></tr>`).join("")}</tbody></table></div>` : empty("Sin clientes en este filtro.");
    el._list = list;
  }
  $("#q", el).addEventListener("input", (e) => { q = e.target.value; render(); });
  $("#sort", el).addEventListener("change", (e) => { sort = e.target.value; render(); });
  $("#csv", el).addEventListener("click", () => csv("clientes", el._list.map((c) => ({ nombre: c.name, telefono: c.phone, segmento: SEG[c._seg], pedidos: c.orders_count, gastado: c.total_spent, ultimo: c.last_order_at, sucursal: storeName(c.preferred_store), marketing: c.marketing_opt_in, tags: (c.tags || []).join(" ") }))));
  el.addEventListener("click", (e) => { const s = e.target.closest("[data-seg]"); if (s) { seg = s.dataset.seg; render(); return; } const r = e.target.closest("[data-c]"); if (r) profile(all.find((c) => c.id === r.dataset.c)); });

  async function profile(c) {
    const p = drawer(`<button class="x" data-close>×</button>${loading()}`);
    const [{ data: orders }, { data: addrs }] = await Promise.all([
      sb.from("orders").select("id, code, status, total, created_at, store_id, order_items(name, qty)").eq("customer_id", c.id).order("created_at", { ascending: false }).limit(50),
      sb.from("customer_addresses").select("*").eq("customer_id", c.id).order("last_used_at", { ascending: false }),
    ]);
    const fav = {}; (orders || []).filter((o) => o.status !== "cancelled").forEach((o) => o.order_items.forEach((i) => (fav[i.name] = (fav[i.name] || 0) + i.qty)));
    const favs = Object.entries(fav).sort((a, b) => b[1] - a[1]).slice(0, 5);
    p.innerHTML = `<button class="x" data-close>×</button>
      <div><span class="pill" style="--c:${SEGC[c._seg]}">${SEG[c._seg]}</span><h2 style="font-size:1.7rem;margin-top:6px">${esc(c.name || "Sin nombre")}</h2><p class="muted" style="margin:4px 0">${esc(c.phone)} · <a href="https://wa.me/${c.phone.replace(/\D/g, "")}" target="_blank" rel="noopener">WhatsApp ↗</a></p></div>
      <div class="kpis"><div class="kpi"><span>Pedidos</span><b>${c.orders_count}</b></div><div class="kpi"><span>Gastado</span><b>${money(c.total_spent)}</b></div></div>
      ${favs.length ? `<div><h3>Favoritos</h3><p style="margin:6px 0 0">${favs.map(([n, q]) => `${esc(n)} <span class="muted">×${q}</span>`).join(" · ")}</p></div>` : ""}
      <form id="cf" class="grid">
        <div class="form-grid"><label>Nombre<input class="input" name="name" value="${esc(c.name || "")}"></label><label>Cumpleaños<input class="input" type="date" name="birthday" value="${esc(c.birthday || "")}"></label></div>
        <div class="form-grid"><label>NIT / CI<input class="input" name="nit" value="${esc(c.nit || "")}"></label><label>Razón social<input class="input" name="razon_social" value="${esc(c.razon_social || "")}"></label></div>
        <label>Alergias<input class="input" name="allergies" value="${esc(c.allergies || "")}"></label>
        <label>Etiquetas (separadas por coma)<input class="input" name="tags" value="${esc((c.tags || []).join(", "))}"></label>
        <label>Notas<textarea class="input" name="notes">${esc(c.notes || "")}</textarea></label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="marketing_opt_in" ${c.marketing_opt_in ? "checked" : ""}> Acepta promociones por WhatsApp</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="blocked" ${c.blocked ? "checked" : ""}> Bloqueado (no puede pedir por la web)</label>
        <button class="btn">Guardar</button>
      </form>
      ${(addrs || []).length ? `<div><h3>Direcciones</h3><ul>${addrs.map((a) => `<li>${esc(a.address)}${a.reference ? ` <span class="muted">(${esc(a.reference)})</span>` : ""}${a.lat ? ` · <a target="_blank" rel="noopener" href="https://maps.google.com/?q=${a.lat},${a.lng}">mapa</a>` : ""}</li>`).join("")}</ul></div>` : ""}
      <div><h3>Historial</h3><table><tbody>${(orders || []).map((o) => `<tr class="click" data-o="${o.id}"><td>${esc(o.code)}</td><td>${pill(o.status)}</td><td>${money(o.total)}</td><td class="muted">${dateTime(o.created_at)}</td></tr>`).join("") || "<tr><td>Sin pedidos</td></tr>"}</tbody></table></div>`;
    p.addEventListener("click", (e) => { const r = e.target.closest("[data-o]"); if (r) openOrder(r.dataset.o); });
    $("#cf", p).addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target;
      const upd = { name: f.name.value || null, birthday: f.birthday.value || null, nit: f.nit.value || null, razon_social: f.razon_social.value || null, allergies: f.allergies.value || null,
        tags: f.tags.value.split(",").map((t) => t.trim()).filter(Boolean), notes: f.notes.value || null, marketing_opt_in: f.marketing_opt_in.checked, blocked: f.blocked.checked,
        ...(f.marketing_opt_in.checked && !c.marketing_opt_in ? { opt_in_at: new Date().toISOString(), opt_in_source: "backoffice" } : {}) };
      const { error } = await sb.from("customers").update(upd).eq("id", c.id);
      if (error) return toast(errMsg(error), "bad");
      Object.assign(c, upd); c._seg = segment(c, vipMin); toast("Cliente guardado", "ok"); render();
    });
  }
  render();
}
