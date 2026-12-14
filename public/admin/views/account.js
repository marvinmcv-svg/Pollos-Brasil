// My account: profile and password change
import { sb, state, $, esc, ROLE, storeName, toast, errMsg } from "../lib.js";

export default async function (el) {
  const s = state.staff;
  el.innerHTML = `<div class="head"><h1>Mi cuenta</h1></div>
  <div class="cols-2"><div class="card grid"><h2>${esc(s.full_name)}</h2><p class="muted" style="margin:0">${esc(state.user.email || "")}</p>
    <p style="margin:0">${ROLE[s.role]} · ${esc(s.store_id ? storeName(s.store_id) : "Todas las sucursales")}</p>
    <p class="muted" style="margin:0;font-size:.85rem">Para cambiar tu rol o sucursal, pedíselo al dueño o a un admin.</p></div>
  <form class="card grid" id="pw"><h2>Cambiar contraseña</h2>
    <label>Nueva contraseña<input class="input" type="password" name="a" minlength="10" required autocomplete="new-password"></label>
    <label>Repetir<input class="input" type="password" name="b" minlength="10" required autocomplete="new-password"></label>
    <button class="btn">Guardar</button></form></div>`;
  $("#pw", el).addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    if (f.a.value.length < 10) return toast("Mínimo 10 caracteres", "bad");
    if (f.a.value !== f.b.value) return toast("Las contraseñas no coinciden", "bad");
    const { error } = await sb.auth.updateUser({ password: f.a.value });
    if (error) return toast(errMsg(error), "bad");
    f.reset(); toast("Contraseña actualizada", "ok");
  });
}
