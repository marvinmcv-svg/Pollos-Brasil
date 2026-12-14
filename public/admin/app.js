// Pollo Brasil backoffice · auth, role-based navigation, hash router with lazy views
import { sb, state, $, esc, ROLE, storeName, toast, errMsg, cleanupChannels, closeLayer } from "./lib.js";

const ALL = ["owner", "admin", "manager", "cashier", "kitchen", "rider"];
const ROUTES = [
  { path: "", view: "home", label: "Hoy", ico: "📊", roles: ["owner", "admin", "manager"] },
  { path: "pedidos", view: "orders", label: "Pedidos", ico: "🧾", roles: ALL, badge: true },
  { path: "nuevo", view: "neworder", label: "Nuevo pedido", ico: "➕", roles: ["owner", "admin", "manager", "cashier"] },
  { path: "clientes", view: "customers", label: "Clientes", ico: "👥", roles: ["owner", "admin", "manager", "cashier"] },
  { path: "sucursales", view: "stores", label: "Sucursales", ico: "🏪", roles: ["owner", "admin", "manager"] },
  { path: "agotados", view: "availability", label: "Agotados", ico: "🚫", roles: ["owner", "admin", "manager", "cashier", "kitchen"] },
  { path: "menu", view: "menu", label: "Menú", ico: "🍗", roles: ["owner", "admin"] },
  { path: "reportes", view: "reports", label: "Reportes", ico: "📈", roles: ["owner", "admin", "manager", "cashier"] },
  { path: "equipo", view: "team", label: "Equipo", ico: "🧑‍🍳", roles: ["owner", "admin"] },
  { path: "auditoria", view: "audit", label: "Auditoría", ico: "🔎", roles: ["owner", "admin"] },
  { path: "cuenta", view: "account", label: "Mi cuenta", ico: "⚙️", roles: ALL },
];
const allowed = () => ROUTES.filter((r) => r.roles.includes(state.staff.role));
let current = null;

async function boot() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  state.user = data.session.user;
  const { data: staff, error } = await sb.from("staff").select("*").eq("user_id", state.user.id).maybeSingle();
  if (error || !staff || !staff.active) { await sb.auth.signOut(); return showLogin("Tu usuario no tiene acceso al backoffice."); }
  state.staff = staff;
  const [stores, menu, reasons] = await Promise.all([
    sb.from("stores").select("*").order("sort"), sb.from("menu_items").select("*").order("sort"), sb.from("cancel_reasons").select("*").order("sort"),
  ]);
  state.stores = stores.data || []; state.menu = menu.data || []; state.reasons = reasons.data || [];
  $("#login").hidden = true; $("#app").hidden = false;
  $("#nav").innerHTML = allowed().map((r) => `<a href="#/${r.path}" data-path="${r.path}"><span class="ico" aria-hidden="true">${r.ico}</span><span>${r.label}</span>${r.badge ? `<span class="badge" id="new-badge" hidden>0</span>` : ""}</a>`).join("");
  $("#me").innerHTML = `<b>${esc(staff.full_name)}</b><span class="muted" style="color:rgba(255,247,230,.6)">${ROLE[staff.role]}${staff.store_id ? " · " + esc(storeName(staff.store_id)) : ""}</span><button type="button" id="logout">Cerrar sesión</button>`;
  $("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.hash = ""; location.reload(); });
  window.addEventListener("hashchange", route);
  route();
}
function showLogin(msg = "") { $("#app").hidden = true; $("#login").hidden = false; $("#login-err").textContent = msg; }
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const f = e.target; const btn = f.querySelector("button"); btn.disabled = true; $("#login-err").textContent = "";
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  btn.disabled = false;
  if (error) return ($("#login-err").textContent = errMsg(error));
  boot();
});

async function route() {
  const path = (location.hash.replace(/^#\/?/, "").split("?")[0] || "").split("/")[0];
  let r = allowed().find((x) => x.path === path);
  if (!r) { r = allowed()[0]; if (path !== r.path) { location.hash = "#/" + r.path; return; } }
  if (current && current.destroy) try { current.destroy(); } catch {}
  cleanupChannels(); closeLayer();
  document.querySelectorAll("#nav a").forEach((a) => { if (a.dataset.path === r.path) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  const main = $("#main"); const el = document.createElement("div"); main.replaceChildren(el);
  document.title = `${r.label} · Pollo Brasil`;
  try { const mod = await import(`./views/${r.view}.js`); current = (await mod.default(el)) || null; }
  catch (err) { console.error(err); el.innerHTML = `<div class="empty">No se pudo cargar esta sección. ${esc(errMsg(err))}</div>`; }
}
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") showLogin(); });
boot().catch((e) => { console.error(e); toast(errMsg(e), "bad"); showLogin(); });
