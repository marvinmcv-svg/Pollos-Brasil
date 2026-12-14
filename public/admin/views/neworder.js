// Manual order entry (phone / walk-in / WhatsApp / PedidosYa): priced by the server through place_order
import { sb, state, $, $$, esc, money, CHANNEL, PAY, isAdmin, rpc, toast, errMsg } from "../lib.js";

export default async function (el) {
  const cart = {}; let cust = null;
  const items = state.menu.filter((m) => m.active);
  const dow = new Date(Date.now() - 8 * 3600e3).getUTCDay();
  el.innerHTML = `<div class="head"><h1>Nuevo pedido</h1></div>
  <div class="cols-2">
    <div class="card grid">
      <input class="input" id="q" placeholder="Buscar en el menú…" autocomplete="off">
      <div class="picker" id="picker"></div>
    </div>
    <form class="card grid" id="f">
      <div class="form-grid">
        <label>Teléfono<input class="input" name="phone" inputmode="tel" placeholder="7XXXXXXX" autocomplete="off"></label>
        <label>Nombre<input class="input" name="name" autocomplete="off"></label>
      </div>
      <p class="muted" id="cust-info" style="margin:0;font-size:.85rem"></p>
      <div class="form-grid">
        <label>Canal<select class="input" name="channel">${["phone", "walk_in", "whatsapp", "pedidosya"].map((c) => `<option value="${c}">${CHANNEL[c]}</option>`).join("")}</select></label>
        <label>Servicio<select class="input" name="service"><option value="pickup">Recoger</option><option value="delivery">Delivery</option><option value="dine_in">En local</option></select></label>
        <label>Sucursal<select class="input" name="store" ${isAdmin() ? "" : "disabled"}>${state.stores.map((s) => `<option value="${s.id}" ${s.id === (state.staff.store_id || state.storeFilter) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
        <label>Hora (opcional)<input class="input" name="when" type="time"></label>
      </div>
      <div class="form-grid" id="addr" hidden>
        <label>Dirección<input class="input" name="address" list="addr-list"></label><datalist id="addr-list"></datalist>
        <label>Referencia<input class="input" name="reference"></label>
      </div>
      <div class="form-grid">
        <label>Pago<select class="input" name="payment"><option value="">—</option>${Object.entries(PAY).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label>Paga con (efectivo)<input class="input" name="change" type="number" min="0" step="1"></label>
      </div>
      <label>Notas<input class="input" name="notes"></label>
      <div id="lines"></div>
      <button class="btn btn--lg" type="submit">Registrar pedido</button>
    </form>
  </div>`;
  const f = $("#f", el);
  function pick() {
    const q = $("#q", el).value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    $("#picker", el).innerHTML = items.filter((m) => !q || (m.name + " " + (m.description || "")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q))
      .map((m) => { const off = m.days && !m.days.includes(dow); return `<button type="button" data-add="${m.id}" ${off ? "disabled style='opacity:.45'" : ""}><b>${esc(m.name)}</b><span>${money(m.price)}</span>${off ? `<small class="muted">Hoy no</small>` : ""}</button>`; }).join("");
  }
  function lines() {
    const ls = Object.entries(cart).map(([id, q]) => ({ m: items.find((x) => x.id === id), q }));
    const total = ls.reduce((s, l) => s + l.m.price * l.q, 0);
    $("#lines", el).innerHTML = ls.length ? `<table><tbody>${ls.map((l) => `<tr><td>${esc(l.m.name)}</td><td style="white-space:nowrap"><button type="button" class="btn btn--ghost btn--sm" data-dec="${l.m.id}">−</button> ${l.q} <button type="button" class="btn btn--ghost btn--sm" data-inc="${l.m.id}">+</button></td><td style="text-align:right">${money(l.m.price * l.q)}</td></tr>`).join("")}<tr><td><b>Total estimado</b></td><td></td><td style="text-align:right"><b>${money(total)}</b></td></tr></tbody></table><p class="muted" style="font-size:.8rem;margin:4px 0 0">El total final lo calcula el sistema con los precios del menú.</p>` : `<p class="muted">Tocá productos para agregarlos.</p>`;
  }
  $("#q", el).addEventListener("input", pick);
  el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-add]"), i = e.target.closest("[data-inc]"), d = e.target.closest("[data-dec]");
    if (a) cart[a.dataset.add] = (cart[a.dataset.add] || 0) + 1;
    else if (i) cart[i.dataset.inc]++;
    else if (d) { if (--cart[d.dataset.dec] <= 0) delete cart[d.dataset.dec]; }
    else return;
    lines();
  });
  f.service.addEventListener("change", () => ($("#addr", el).hidden = f.service.value !== "delivery"));
  f.phone.addEventListener("change", async () => {
    const d = f.phone.value.replace(/\D/g, "").slice(-8); cust = null; $("#cust-info", el).textContent = "";
    if (d.length !== 8 || !["owner", "admin", "manager", "cashier"].includes(state.staff.role)) return;
    const { data } = await sb.from("customers").select("id, name, orders_count, last_order_at, allergies, blocked, customer_addresses(address, reference, last_used_at)").eq("phone", "+591" + d).maybeSingle();
    if (!data) { $("#cust-info", el).textContent = "Cliente nuevo"; return; }
    cust = data; if (!f.name.value) f.name.value = data.name || "";
    const addrs = (data.customer_addresses || []).sort((a, b) => b.last_used_at.localeCompare(a.last_used_at));
    $("#addr-list", el).innerHTML = addrs.map((a) => `<option value="${esc(a.address)}">`).join("");
    if (addrs[0] && !f.address.value) { f.address.value = addrs[0].address; f.reference.value = addrs[0].reference || ""; }
    $("#cust-info", el).innerHTML = `${esc(data.name || "")} · ${data.orders_count} pedidos${data.allergies ? ` · <b style="color:#9f1239">Alergias: ${esc(data.allergies)}</b>` : ""}${data.blocked ? ` · <b style="color:#9f1239">BLOQUEADO</b>` : ""}`;
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = f.querySelector("[type=submit]");
    if (!Object.keys(cart).length) return toast("Agregá productos", "bad");
    btn.disabled = true;
    try {
      const res = await rpc("place_order", { payload: {
        client_ref: "staff-" + crypto.randomUUID(), channel: f.channel.value, store: f.store.value, service: f.service.value,
        customer_name: f.name.value || null, customer_phone: f.phone.value || null, address: f.address.value || null, reference: f.reference.value || null,
        scheduled_for: f.when.value || null, notes: f.notes.value || null, payment_method: f.payment.value || null, cash_change_for: f.change.value || null,
        items: Object.entries(cart).map(([id, qty]) => ({ id, qty })) } });
      toast(`Pedido ${res.code} (#${res.order_no}) registrado · ${money(res.total)}`, "ok");
      Object.keys(cart).forEach((k) => delete cart[k]); f.reset(); $("#addr", el).hidden = true; $("#cust-info", el).textContent = ""; lines();
    } catch (err) { toast(errMsg(err), "bad"); } finally { btn.disabled = false; }
  });
  pick(); lines();
}
