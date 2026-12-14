// Branches: pause (with reason + auto-resume), service toggles, prep time, fee, contact, hours
import { sb, state, $, esc, money, isAdmin, can, toast, errMsg, modal, closeLayer, storeStatus, channel, time } from "../lib.js";

export default async function (el) {
  async function load() {
    const { data, error } = await sb.from("stores").select("*").order("sort");
    if (error) { el.innerHTML = `<div class="empty">${esc(errMsg(error))}</div>`; return; }
    state.stores = data;
    const mine = isAdmin() ? data : data.filter((s) => s.id === state.staff.store_id);
    el.innerHTML = `<div class="head"><h1>Sucursales</h1></div><div class="grid stores">${mine.map(card).join("")}</div>`;
  }
  const card = (s) => { const st = storeStatus(s); const paused = st.k === "paused";
    return `<div class="card grid" data-s="${s.id}">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2>${esc(s.name)}</h2><span class="pill" style="--c:${st.k === "open" ? "#128a3c" : paused ? "#d97706" : "#6b7280"}">${esc(st.t)}</span></div>
      ${paused && s.pause_reason ? `<p class="muted" style="margin:0">Motivo: ${esc(s.pause_reason)}</p>` : ""}
      <div class="seg">${paused ? `<button class="btn" data-act="resume">▶ Reanudar pedidos</button>` : `<button class="btn btn--warn" data-act="pause">⏸ Pausar pedidos</button>`}</div>
      <div class="seg">
        <label class="toggle"><input type="checkbox" data-f="accepts_delivery" ${s.accepts_delivery ? "checked" : ""}> Delivery</label>
        <label class="toggle"><input type="checkbox" data-f="accepts_pickup" ${s.accepts_pickup ? "checked" : ""}> Recoger</label>
        ${isAdmin() ? `<label class="toggle"><input type="checkbox" data-f="active" ${s.active ? "checked" : ""}> Activa</label>` : ""}
      </div>
      <form class="grid" data-form>
        <div class="form-grid">
          <label>Tiempo de preparación (min)<input class="input" type="number" name="prep_minutes" min="0" max="240" value="${s.prep_minutes}"></label>
          <label>Costo de delivery (Bs, vacío = se cotiza)<input class="input" type="number" name="delivery_fee" min="0" step="0.5" value="${s.delivery_fee ?? ""}"></label>
          <label>Abre<input class="input" type="time" name="open_time" value="${String(s.open_time).slice(0, 5)}"></label>
          <label>Cierra<input class="input" type="time" name="close_time" value="${String(s.close_time).slice(0, 5)}"></label>
          <label>WhatsApp<input class="input" name="whatsapp" value="${esc(s.whatsapp)}"></label>
          <label>Plus code<input class="input" name="plus_code" value="${esc(s.plus_code || "")}"></label>
        </div>
        <label>Dirección<input class="input" name="address" value="${esc(s.address || "")}"></label>
        <label>Link de Google Maps<input class="input" name="maps_url" value="${esc(s.maps_url || "")}"></label>
        <button class="btn btn--ghost">Guardar cambios</button>
      </form></div>`; };
  async function upd(id, patch, ok) {
    const { error } = await sb.from("stores").update(patch).eq("id", id);
    if (error) { toast(errMsg(error), "bad"); return false; }
    if (ok) toast(ok, "ok"); await load(); return true;
  }
  el.addEventListener("change", (e) => { const t = e.target.closest("[data-f]"); if (!t) return; const id = t.closest("[data-s]").dataset.s; upd(id, { [t.dataset.f]: t.checked }, "Actualizado"); });
  el.addEventListener("submit", (e) => {
    e.preventDefault(); const f = e.target; const id = f.closest("[data-s]").dataset.s;
    upd(id, { prep_minutes: +f.prep_minutes.value, delivery_fee: f.delivery_fee.value === "" ? null : +f.delivery_fee.value, open_time: f.open_time.value, close_time: f.close_time.value,
      whatsapp: f.whatsapp.value.trim(), plus_code: f.plus_code.value.trim() || null, address: f.address.value.trim() || null, maps_url: f.maps_url.value.trim() || null }, "Sucursal guardada");
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return; const id = b.closest("[data-s]").dataset.s;
    if (b.dataset.act === "resume") return upd(id, { is_paused: false, pause_reason: null, paused_until: null }, "Pedidos reanudados");
    const m = modal(`<h2>Pausar ${esc(state.stores.find((s) => s.id === id).name)}</h2>
      <form class="grid" id="pf"><label>Motivo<select class="input" name="reason"><option>Mucha demanda</option><option>Sin pollo</option><option>Problema técnico</option><option>Falta de personal</option><option>Otro</option></select></label>
      <label>Durante<div class="seg">${[["15", "15 min"], ["30", "30 min"], ["60", "1 hora"], ["", "Hasta reanudar"]].map(([v, l], i) => `<label class="toggle"><input type="radio" name="for" value="${v}" ${i === 1 ? "checked" : ""}> ${l}</label>`).join("")}</div></label>
      <div class="seg"><button class="btn btn--warn">Pausar</button><button type="button" class="btn btn--ghost" data-close>Cancelar</button></div></form>`);
    $("#pf", m).addEventListener("submit", async (ev) => {
      ev.preventDefault(); const f = ev.target; const mins = f.for.value;
      const until = mins ? new Date(Date.now() + mins * 60000).toISOString() : null;
      if (await upd(id, { is_paused: true, pause_reason: f.reason.value, paused_until: until }, mins ? `Pausada hasta ${time(until)}` : "Pausada")) closeLayer();
    });
  });
  channel("stores", (ch) => ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "stores" }, () => { if (!el.contains(document.activeElement) || document.activeElement === document.body) load(); }));
  const tick = setInterval(load, 60000); // auto-resume shows up without a reload
  await load();
  return { destroy() { clearInterval(tick); } };
}
