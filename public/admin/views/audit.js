// Audit log: who changed what, with before → after diff
import { sb, $, esc, dateTime, empty, loading, toast, errMsg } from "../lib.js";

const ENT = { orders: "Pedidos", stores: "Sucursales", menu_items: "Menú", staff: "Equipo", customers: "Clientes", store_item_availability: "Agotados" };
const ACT = { insert: "Creó", update: "Cambió", delete: "Borró" };
const SKIP = new Set(["updated_at", "created_at"]);
export default async function (el) {
  el.innerHTML = `<div class="head"><h1>Auditoría</h1><div class="head__tools">
    <select class="input input--sm" id="ent"><option value="">Todo</option>${Object.entries(ENT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <input class="input input--sm" type="date" id="from"><input class="input input--sm" id="q" placeholder="ID o texto"></div></div><div id="list">${loading()}</div>`;
  const names = {};
  const { data: staff } = await sb.from("staff").select("user_id, full_name"); (staff || []).forEach((s) => (names[s.user_id] = s.full_name));
  function diff(d) {
    if (!d) return "";
    const row = (k, a, b) => `<div><code>${esc(k)}</code>: <s class="muted">${esc(JSON.stringify(a ?? null))}</s> → <b>${esc(JSON.stringify(b ?? null))}</b></div>`;
    if ("before" in d || "after" in d) {
      const o = d.before || {}, n = d.after || {};
      if (d.before && d.after) return Object.keys(n).filter((k) => !SKIP.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])).map((k) => row(k, o[k], n[k])).join("") || '<span class="muted">sin cambios visibles</span>';
      return `<code class="muted" style="white-space:pre-wrap">${esc(JSON.stringify(d.after || d.before).slice(0, 300))}</code>`;
    }
    return Object.entries(d).map(([k, v]) => (v && typeof v === "object" && "from" in v ? row(k, v.from, v.to) : row(k, null, v))).join(""); // orders: {field:{from,to}}
  }
  async function load() {
    let q = sb.from("audit_log").select("*").order("created_at", { ascending: false }).limit(300);
    const ent = $("#ent", el).value, from = $("#from", el).value, txt = $("#q", el).value.trim();
    if (ent) q = q.eq("entity", ent); if (from) q = q.gte("created_at", from + "T04:00:00Z"); if (txt) q = q.ilike("entity_id", `%${txt}%`);
    const { data, error } = await q; if (error) return toast(errMsg(error), "bad");
    $("#list", el).innerHTML = data.length ? `<div class="card table-wrap"><table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Cambios</th></tr></thead><tbody>${data.map((r) =>
      `<tr><td class="muted" style="white-space:nowrap">${dateTime(r.created_at)}</td><td>${esc(names[r.actor] || (r.actor ? "—" : "Sistema / cliente"))}</td><td>${ACT[r.action] || esc(r.action)} ${esc(ENT[r.entity] || r.entity)}<br><small class="muted">${esc(r.entity_id || "")}</small></td><td style="font-size:.85rem">${diff(r.data)}</td></tr>`).join("")}</tbody></table></div>` : empty("Sin registros.");
  }
  ["ent", "from"].forEach((id) => $("#" + id, el).addEventListener("change", load));
  let t; $("#q", el).addEventListener("input", () => { clearTimeout(t); t = setTimeout(load, 350); });
  await load();
}
