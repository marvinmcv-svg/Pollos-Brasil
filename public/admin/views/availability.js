// "86" board: big touch buttons to mark items sold out per branch
import { sb, state, $, esc, money, storeSelect, bindStoreFilter, isAdmin, toast, errMsg, channel } from "../lib.js";

const KIND = { main: "Pollos", combo: "Combos", promo: "Promos", side: "Acompañamientos", extra: "Extras", sauce: "Salsas", drink: "Bebidas", dessert: "Postres" };
export default async function (el) {
  const cur = () => (isAdmin() ? $("#store-filter", el).value || state.stores[0]?.id : state.staff.store_id);
  el.innerHTML = `<div class="head"><h1>Agotados</h1><div class="head__tools">${isAdmin() ? storeSelect("store-filter", false, state.storeFilter || state.stores[0]?.id) : ""}</div></div>
    <p class="muted" style="margin-top:-6px">Tocá un producto para marcarlo agotado en esta sucursal. La web y BrasIA dejan de ofrecerlo al instante.</p><div id="av"></div>`;
  bindStoreFilter(el, load);
  let off = new Set();
  async function load() {
    const store = cur();
    const { data, error } = await sb.from("store_item_availability").select("item_id, available").eq("store_id", store);
    if (error) return toast(errMsg(error), "bad");
    off = new Set(data.filter((r) => !r.available).map((r) => r.item_id));
    const groups = {}; state.menu.filter((m) => m.active).forEach((m) => (groups[m.kind] = groups[m.kind] || []).push(m));
    $("#av", el).innerHTML = (off.size ? `<p><b>${off.size}</b> agotado${off.size > 1 ? "s" : ""} · <button class="btn btn--ghost btn--sm" data-all>Reponer todo</button></p>` : "") +
      Object.keys(KIND).filter((k) => groups[k]).map((k) => `<h3 style="margin:18px 0 8px">${KIND[k]}</h3><div class="avail">${groups[k].map((m) =>
        `<button data-i="${m.id}" aria-pressed="${off.has(m.id)}" class="${off.has(m.id) ? "off" : ""}"><b>${esc(m.name)}</b><small>${off.has(m.id) ? "AGOTADO" : money(m.price)}</small></button>`).join("")}</div>`).join("");
  }
  async function set(ids, available) {
    const store = cur();
    const { error } = await sb.from("store_item_availability").upsert(ids.map((item_id) => ({ store_id: store, item_id, available, updated_at: new Date().toISOString(), updated_by: state.user.id })), { onConflict: "store_id,item_id" });
    if (error) return toast(errMsg(error), "bad");
    await load();
  }
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-all]")) return set([...off], true);
    const b = e.target.closest("[data-i]"); if (!b) return;
    const id = b.dataset.i, nowOff = !off.has(id);
    set([id], !nowOff).then(() => toast(`${state.menu.find((m) => m.id === id).name}: ${nowOff ? "agotado" : "disponible"}`, nowOff ? "bad" : "ok"));
  });
  channel("avail", (ch) => ch.on("postgres_changes", { event: "*", schema: "public", table: "store_item_availability" }, load));
  await load();
}
