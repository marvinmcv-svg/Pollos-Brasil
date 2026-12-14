// Menu editor (owner/admin). The database is the price authority for orders; the public site reads data.js.
import { sb, state, $, esc, money, toast, errMsg } from "../lib.js";

const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export default async function (el) {
  async function load() {
    const { data, error } = await sb.from("menu_items").select("*").order("sort");
    if (error) return toast(errMsg(error), "bad");
    state.menu = data;
    el.innerHTML = `<div class="head"><h1>Menú</h1></div>
      <div class="note">Los pedidos se cobran con los precios de esta tabla. Si cambiás un precio aquí, actualizá también <code>public/js/data.js</code> para que la web muestre lo mismo (ver README → «Sincronizar precios»).</div>
      <div class="card table-wrap"><table><thead><tr><th>Producto</th><th>Descripción</th><th>Precio (Bs)</th><th>Días</th><th>Veg.</th><th>Activo</th><th></th></tr></thead><tbody>
      ${data.map((m) => `<tr data-m="${m.id}"><td><input class="input input--sm" name="name" value="${esc(m.name)}"><small class="muted">${esc(m.id)}</small></td>
        <td><input class="input input--sm" name="description" value="${esc(m.description || "")}"></td>
        <td><input class="input input--sm" name="price" type="number" min="0" step="0.5" value="${m.price}" style="width:90px"></td>
        <td class="muted">${m.days ? m.days.map((d) => DAYS[d]).join(", ") : "Todos"}</td>
        <td><input type="checkbox" name="veg" ${m.veg ? "checked" : ""}></td><td><input type="checkbox" name="active" ${m.active ? "checked" : ""}></td>
        <td><button class="btn btn--sm" data-save>Guardar</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-save]"); if (!b) return;
    const r = b.closest("[data-m]"); const q = (n) => r.querySelector(`[name=${n}]`);
    const price = Number(q("price").value);
    if (!(price >= 0) || !q("name").value.trim()) return toast("Revisá nombre y precio", "bad");
    const old = state.menu.find((m) => m.id === r.dataset.m);
    const { error } = await sb.from("menu_items").update({ name: q("name").value.trim(), description: q("description").value.trim() || null, price, veg: q("veg").checked, active: q("active").checked, updated_at: new Date().toISOString() }).eq("id", r.dataset.m);
    if (error) return toast(errMsg(error), "bad");
    toast(+old.price !== price ? `Guardado: ${money(old.price)} → ${money(price)}. Recordá actualizar data.js` : "Guardado", "ok");
    await load();
  });
  await load();
}
