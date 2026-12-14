// Order detail drawer: timeline, customer, payment, rider, notes, next status, recall, cancel, WhatsApp, tracking link
import { sb, state, $, $$, esc, money, time, dateTime, STATUS, FLOW, NEXT_LABEL, CHANNEL, SERVICE, PAY, pill, storeName, isMgr, can, rpc, toast, errMsg, drawer, modal, closeLayer } from "../lib.js";

export function nextStatus(o) {
  const flow = FLOW[o.service] || FLOW.pickup; const cur = o.status === "preparing" ? "brasa" : o.status;
  const i = flow.indexOf(cur); if (i < 0 || i >= flow.length - 1) return null;
  const n = flow[i + 1];
  if (can("kitchen") && !["confirmed", "preparing", "brasa", "ready"].includes(n)) return null;
  if (can("rider") && !["out_for_delivery", "delivered"].includes(n)) return null;
  return n;
}
export async function advance(o, to, note) {
  try { await rpc("set_order_status", { p_order: o.id, p_status: to, p_note: note || null, p_cancel_reason: null }); toast(`${o.code} → ${STATUS[to].label}`, "ok"); return true; }
  catch (e) { toast(errMsg(e), "bad"); return false; }
}
const trackUrl = (o) => `${location.origin}${window.POLLO.config.trackPath}?t=${o.tracking_token}`;

export async function openOrder(id, onChange = () => {}) {
  const panel = drawer(`<button class="x" data-close aria-label="Cerrar">×</button><div class="empty"><span class="spin"></span></div>`);
  const [{ data: o, error }, { data: items }, { data: events }] = await Promise.all([
    sb.from("orders").select("*").eq("id", id).single(),
    sb.from("order_items").select("*").eq("order_id", id),
    sb.from("order_events").select("*").eq("order_id", id).order("created_at"),
  ]);
  if (error || !o) { panel.innerHTML = `<button class="x" data-close>×</button><div class="empty">${esc(errMsg(error))}</div>`; return; }
  let riders = [];
  if (o.service === "delivery" && isMgr()) { const { data } = await sb.from("staff").select("user_id, full_name, role, store_id").eq("active", true).eq("role", "rider"); riders = (data || []).filter((r) => r.store_id === o.store_id); }
  const nx = nextStatus(o); const closed = ["delivered", "cancelled"].includes(o.status);
  const phone = (o.customer_phone || "").replace(/\D/g, "");
  const maps = o.lat ? `https://maps.google.com/?q=${o.lat},${o.lng}` : o.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address + ", Santa Cruz de la Sierra")}` : null;
  panel.innerHTML = `
    <button class="x" data-close aria-label="Cerrar">×</button>
    <div><span class="muted">#${esc(o.order_no || "")} · ${esc(storeName(o.store_id))}</span><h2 style="font-size:1.8rem">${esc(o.code)}</h2>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${pill(o.status)}<span class="tag">${SERVICE[o.service]}</span><span class="tag">${CHANNEL[o.channel]}</span>${o.possible_duplicate ? `<span class="tag tag--warn">⚠ posible duplicado</span>` : ""}${o.scheduled_for ? `<span class="tag tag--warn">⏰ ${time(o.scheduled_for)}</span>` : ""}</div></div>
    ${nx && !closed ? `<button class="btn btn--lg btn--block" data-next>${esc(NEXT_LABEL[nx] || STATUS[nx].label)}</button>` : ""}
    <div class="card"><table><tbody>${(items || []).map((i) => `<tr><td>${i.qty}×</td><td>${esc(i.name)}${i.notes ? `<br><small class="muted">${esc(i.notes)}</small>` : ""}</td><td style="text-align:right">${money(i.line_total)}</td></tr>`).join("")}
      <tr><td></td><td>Subtotal</td><td style="text-align:right">${money(o.subtotal)}</td></tr>
      ${+o.delivery_fee ? `<tr><td></td><td>Delivery</td><td style="text-align:right">${money(o.delivery_fee)}</td></tr>` : ""}
      ${+o.discount ? `<tr><td></td><td>Descuento</td><td style="text-align:right">−${money(o.discount)}</td></tr>` : ""}
      <tr><td></td><td><b>Total</b></td><td style="text-align:right"><b>${money(o.total)}</b></td></tr></tbody></table></div>
    <dl class="kv">
      <dt>Cliente</dt><dd>${esc(o.customer_name || "—")}</dd>
      <dt>Teléfono</dt><dd>${esc(o.customer_phone || "—")}</dd>
      ${o.service === "delivery" ? `<dt>Dirección</dt><dd>${esc(o.address || "📍 ubicación")}${o.reference ? `<br><small class="muted">${esc(o.reference)}</small>` : ""}${maps ? `<br><a href="${esc(maps)}" target="_blank" rel="noopener">Abrir mapa ↗</a>` : ""}</dd>` : ""}
      <dt>Creado</dt><dd>${dateTime(o.created_at)}</dd>
      ${o.cancel_reason ? `<dt>Motivo</dt><dd>${esc((state.reasons.find((r) => r.code === o.cancel_reason) || {}).label || o.cancel_reason)}</dd>` : ""}
    </dl>
    <div class="form-grid">
      <label>Pago<select class="input" data-f="payment_method"><option value="">—</option>${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${o.payment_method === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>Estado del pago<select class="input" data-f="payment_status">${[["pending", "Pendiente"], ["paid", "Pagado"], ["refunded", "Devuelto"]].map(([k, v]) => `<option value="${k}" ${o.payment_status === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      ${riders.length ? `<label>Repartidor<select class="input" data-f="rider_id"><option value="">—</option>${riders.map((r) => `<option value="${r.user_id}" ${o.rider_id === r.user_id ? "selected" : ""}>${esc(r.full_name)}</option>`).join("")}</select></label>` : ""}
    </div>
    <label>Notas<textarea class="input" data-f="notes">${esc(o.notes || "")}</textarea></label>
    <div class="actions" style="justify-content:flex-start">
      ${phone ? `<a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="https://wa.me/${phone}?text=${encodeURIComponent(`Hola ${(o.customer_name || "").split(" ")[0]}, te escribimos de Pollo Brasil por tu pedido ${o.code}.`)}">WhatsApp cliente</a>` : ""}
      <button class="btn btn--ghost btn--sm" data-copy>Copiar link de seguimiento</button>
      ${isMgr() && o.status !== "new" ? `<button class="btn btn--ghost btn--sm" data-recall>Volver atrás</button>` : ""}
      ${!closed && !can("kitchen", "rider") ? `<button class="btn btn--danger btn--sm" data-cancel>Cancelar pedido</button>` : ""}
      ${closed && isMgr() ? `<button class="btn btn--ghost btn--sm" data-reopen>Reabrir</button>` : ""}
    </div>
    <h3>Historial</h3>
    <ul class="tl">${(events || []).map((e) => `<li>${pill(e.status)}<span class="muted">${dateTime(e.created_at)}</span>${e.note ? `<span>· ${esc(e.note)}</span>` : ""}</li>`).join("")}</ul>`;

  const reopen = () => { closeLayer(); openOrder(id, onChange); onChange(); };
  $$("[data-f]", panel).forEach((f) => f.addEventListener("change", async () => {
    const { error } = await sb.from("orders").update({ [f.dataset.f]: f.value || null }).eq("id", id);
    if (error) toast(errMsg(error), "bad"); else { toast("Guardado", "ok"); onChange(); }
  }));
  const nb = $("[data-next]", panel); if (nb) nb.addEventListener("click", async () => { nb.disabled = true; if (await advance(o, nx)) reopen(); else nb.disabled = false; });
  $("[data-copy]", panel).addEventListener("click", async () => { try { await navigator.clipboard.writeText(trackUrl(o)); toast("Link copiado", "ok"); } catch { prompt("Link de seguimiento", trackUrl(o)); } });
  const rc = $("[data-recall]", panel) || $("[data-reopen]", panel);
  if (rc) rc.addEventListener("click", () => {
    const flow = FLOW[o.service] || FLOW.pickup; const opts = flow.filter((s) => s !== o.status && s !== "delivered");
    const m = modal(`<h3>Volver a…</h3><select class="input" id="rc-s">${opts.map((s) => `<option value="${s}">${STATUS[s].label}</option>`).join("")}</select>
      <input class="input" id="rc-n" placeholder="Nota (opcional)"><div class="actions"><button class="btn btn--ghost" data-close>Cancelar</button><button class="btn" id="rc-ok">Aplicar</button></div>`);
    $("#rc-ok", m).addEventListener("click", async () => { if (await advance(o, $("#rc-s", m).value, $("#rc-n", m).value)) reopen(); });
  });
  const cb = $("[data-cancel]", panel);
  if (cb) cb.addEventListener("click", () => {
    const m = modal(`<h3>Cancelar ${esc(o.code)}</h3><label>Motivo<select class="input" id="cr">${state.reasons.map((r) => `<option value="${r.code}">${esc(r.label)}</option>`).join("")}</select></label>
      <label>Nota<input class="input" id="cn" placeholder="Obligatoria para 'Otro motivo'"></label><div class="actions"><button class="btn btn--ghost" data-close>Volver</button><button class="btn btn--danger" id="c-ok">Cancelar pedido</button></div>`);
    $("#c-ok", m).addEventListener("click", async () => {
      try { await rpc("set_order_status", { p_order: id, p_status: "cancelled", p_note: $("#cn", m).value || null, p_cancel_reason: $("#cr", m).value }); toast("Pedido cancelado", "ok"); reopen(); }
      catch (e) { toast(errMsg(e), "bad"); }
    });
  });
}
