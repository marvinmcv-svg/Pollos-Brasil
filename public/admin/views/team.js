// Team: create staff accounts, change role/branch, deactivate, reset password (owner/admin; managers read their branch)
import { sb, state, $, esc, ROLE, isAdmin, storeName, toast, errMsg, modal, closeLayer, rpc } from "../lib.js";

export default async function (el) {
  const roles = state.staff.role === "owner" ? Object.keys(ROLE) : Object.keys(ROLE).filter((r) => r !== "owner");
  const storeOpts = (v) => `<option value="">— Todas —</option>` + state.stores.map((s) => `<option value="${s.id}" ${s.id === v ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  async function load() {
    const { data, error } = await sb.from("staff").select("*").order("active", { ascending: false }).order("full_name");
    if (error) return toast(errMsg(error), "bad");
    el.innerHTML = `<div class="head"><h1>Equipo</h1><div class="head__tools">${isAdmin() ? `<button class="btn" id="add">+ Agregar persona</button>` : ""}</div></div>
      <div class="card table-wrap"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Sucursal</th><th>Estado</th><th></th></tr></thead><tbody>
      ${data.map((p) => `<tr data-u="${p.user_id}"><td>${esc(p.full_name)}${p.user_id === state.user.id ? ' <span class="tag">vos</span>' : ""}</td><td>${esc(p.email || "")}</td><td>${ROLE[p.role]}</td><td>${esc(p.store_id ? storeName(p.store_id) : "Todas")}</td>
        <td>${p.active ? '<span class="pill" style="--c:#128a3c">Activo</span>' : '<span class="pill" style="--c:#6b7280">Inactivo</span>'}</td>
        <td>${isAdmin() && p.user_id !== state.user.id && (p.role !== "owner" || state.staff.role === "owner") ? `<button class="btn btn--ghost btn--sm" data-edit>Editar</button> <button class="btn btn--ghost btn--sm" data-pw>Contraseña</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
    el._staff = data;
  }
  const pwOk = (p) => p.length >= 10;
  el.addEventListener("click", (e) => {
    if (e.target.closest("#add")) {
      const m = modal(`<h2>Nueva persona</h2><form class="grid" id="nf">
        <label>Nombre completo<input class="input" name="name" required></label>
        <div class="form-grid"><label>Correo<input class="input" type="email" name="email" required autocomplete="off"></label><label>Teléfono<input class="input" name="phone"></label></div>
        <div class="form-grid"><label>Rol<select class="input" name="role">${roles.map((r) => `<option value="${r}" ${r === "cashier" ? "selected" : ""}>${ROLE[r]}</option>`).join("")}</select></label><label>Sucursal<select class="input" name="store">${storeOpts("")}</select></label></div>
        <label>Contraseña inicial (mín. 10 caracteres)<input class="input" type="text" name="pw" required minlength="10" autocomplete="new-password"></label>
        <p class="muted" style="margin:0;font-size:.85rem">Encargados, cajeros, cocina y repartidores necesitan una sucursal.</p>
        <div class="seg"><button class="btn">Crear cuenta</button><button type="button" class="btn btn--ghost" data-close>Cancelar</button></div></form>`);
      $("#nf", m).addEventListener("submit", async (ev) => {
        ev.preventDefault(); const f = ev.target;
        if (!pwOk(f.pw.value)) return toast("La contraseña debe tener al menos 10 caracteres", "bad");
        try { await rpc("admin_create_staff", { p_email: f.email.value.trim(), p_password: f.pw.value, p_full_name: f.name.value.trim(), p_role: f.role.value, p_store: f.store.value || null, p_phone: f.phone.value || null });
          toast("Cuenta creada. Pasale el correo y la contraseña en persona.", "ok"); closeLayer(); load(); } catch (err) { toast(errMsg(err), "bad"); }
      });
      return;
    }
    const row = e.target.closest("[data-u]"); if (!row) return; const p = el._staff.find((x) => x.user_id === row.dataset.u);
    if (e.target.closest("[data-edit]")) {
      const m = modal(`<h2>${esc(p.full_name)}</h2><form class="grid" id="ef">
        <label>Nombre<input class="input" name="name" value="${esc(p.full_name)}"></label>
        <div class="form-grid"><label>Rol<select class="input" name="role">${roles.map((r) => `<option value="${r}" ${r === p.role ? "selected" : ""}>${ROLE[r]}</option>`).join("")}</select></label><label>Sucursal<select class="input" name="store">${storeOpts(p.store_id)}</select></label></div>
        <label class="toggle"><input type="checkbox" name="active" ${p.active ? "checked" : ""}> Cuenta activa</label>
        <div class="seg"><button class="btn">Guardar</button><button type="button" class="btn btn--ghost" data-close>Cancelar</button></div></form>`);
      $("#ef", m).addEventListener("submit", async (ev) => {
        ev.preventDefault(); const f = ev.target;
        try { await rpc("admin_update_staff", { p_user: p.user_id, p_role: f.role.value, p_store: f.store.value || null, p_active: f.active.checked, p_full_name: f.name.value.trim() });
          toast("Guardado", "ok"); closeLayer(); load(); } catch (err) { toast(errMsg(err), "bad"); }
      });
    }
    if (e.target.closest("[data-pw]")) {
      const m = modal(`<h2>Nueva contraseña</h2><p class="muted">${esc(p.full_name)}</p><form class="grid" id="pf"><input class="input" name="pw" type="text" minlength="10" required autocomplete="new-password" placeholder="Mínimo 10 caracteres">
        <div class="seg"><button class="btn">Cambiar</button><button type="button" class="btn btn--ghost" data-close>Cancelar</button></div></form>`);
      $("#pf", m).addEventListener("submit", async (ev) => {
        ev.preventDefault(); if (!pwOk(ev.target.pw.value)) return toast("Mínimo 10 caracteres", "bad");
        try { await rpc("admin_set_password", { p_user: p.user_id, p_password: ev.target.pw.value }); toast("Contraseña cambiada", "ok"); closeLayer(); } catch (err) { toast(errMsg(err), "bad"); }
      });
    }
  });
  await load();
}
