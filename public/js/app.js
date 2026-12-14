/* Pollo Brasil · site app (vanilla, one IIFE). Motion lives in motion.js, the 3D embers in embers.js. */
(function () {
  "use strict";
  const B = window.POLLO;
  const CFG = window.POLLO_CONFIG || {};
  const CAT = B.catalog();
  const C = B.config;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => `${C.currency} ${Number(n).toLocaleString(C.locale, { maximumFractionDigits: 2 })}`;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SITE = (CFG.siteUrl || location.origin).replace(/\/$/, "");
  const store = {
    get(k, d, s = localStorage) { try { const v = s.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v, s = localStorage) { try { s.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    tt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.2 1.9 3.8 4.1 4v3.1a7.4 7.4 0 0 1-4-1.2v6.3A6 6 0 1 1 10.6 9v3.2a2.9 2.9 0 1 0 2.9 2.9V3h3.1Z"/></svg>',
    drum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3.5a5 5 0 0 1 0 7.1L11 15l-2-2 4.4-4.5"/><path d="M15.5 3.5A5 5 0 0 0 8.4 10.6L9 13"/><path d="M9 13l-3.5 3.5a1.8 1.8 0 1 0 2 2 1.8 1.8 0 1 0 2-2L11 15"/></svg>',
  };

  /* ---------------- time (restaurant timezone) ---------------- */
  function nowLocal() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: C.timezone, hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
    const h = Number(p.hour) % 24, m = Number(p.minute);
    return { day, min: h * 60 + m, hhmm: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` };
  }
  const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  function branchStatus(b, t = nowLocal()) {
    const o = toMin(b.open); let c = toMin(b.close); if (c <= o) c += 1440;
    let m = t.min; if (m < o && m + 1440 < c) m += 1440;
    if (m >= o && m < c) return c - m <= 30 ? { k: "soon", label: `Cierra a las ${b.close}`, open: true } : { k: "open", label: "Abierto ahora", open: true };
    return { k: "closed", label: m < o ? `Abre hoy a las ${b.open}` : `Vuelve mañana a las ${b.open}`, open: false };
  }
  const openCount = () => B.branches.filter((b) => branchStatus(b).open).length;
  const today = () => nowLocal().day;
  const promoToday = () => B.weekly.find((w) => w.day === today());
  const itemDay = (id) => (CAT[id] && CAT[id].day != null ? CAT[id].day : null);

  /* ---------------- toast ---------------- */
  let toastT;
  function toast(msg) {
    const t = $("#toast"); $("span", t).textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------------- cart (shared with BrasIA) ---------------- */
  let cart = store.get("pb_cart", {});
  const cartLines = () => Object.entries(cart).filter(([id, q]) => CAT[id] && q > 0).map(([id, q]) => ({ ...CAT[id], qty: q, total: CAT[id].price * q }));
  const cartTotal = () => cartLines().reduce((s, l) => s + l.total, 0);
  const cartCount = () => cartLines().reduce((s, l) => s + l.qty, 0);
  function saveCart() { store.set("pb_cart", cart); renderCart(); window.dispatchEvent(new CustomEvent("pb:cart")); }
  function setCart(next, bump = true) { cart = {}; for (const [id, q] of Object.entries(next || {})) if (CAT[id] && q > 0) cart[id] = Math.min(50, q | 0); saveCart(); if (bump) bumpCount(); }
  function addToCart(id, qty = 1, from) {
    const it = CAT[id]; if (!it) return;
    const d = itemDay(id);
    if (d != null && d !== today()) { toast(`${it.name}: es solo los ${B.dayNames[d]} 🗓️`); return; }
    cart[id] = Math.min(50, (cart[id] || 0) + qty); saveCart(); bumpCount();
    toast(`${it.name} agregado · ${money(cartTotal())}`);
    if (from) flyToCart(from, it.img);
  }
  function bumpCount() { $$("[data-cart-count]").forEach((b) => { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }); }
  function flyToCart(fromEl, img) {
    if (reduced || !window.gsap) return;
    const target = $$("[data-open-cart]").find((b) => b.offsetParent !== null) || $("[data-open-cart]");
    const a = fromEl.getBoundingClientRect(), z = target.getBoundingClientRect();
    const f = document.createElement(img ? "img" : "div"); f.className = "flyer";
    if (img) { f.src = "/" + img; f.alt = ""; } else f.style.background = "var(--mustard)";
    f.style.left = a.left + a.width / 2 - 35 + "px"; f.style.top = a.top + a.height / 2 - 35 + "px"; document.body.appendChild(f);
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
    gsap.timeline({ onComplete: () => f.remove() })
      .to(f, { x: dx, duration: .9, ease: "power1.inOut" }, 0)
      .to(f, { y: dy, duration: .9, ease: "back.in(1.6)" }, 0)
      .to(f, { scale: .2, opacity: .4, rotate: 260, duration: .9, ease: "power2.in" }, 0);
  }
  function renderCart() {
    const lines = cartLines(), n = cartCount();
    $$("[data-cart-count]").forEach((b) => { b.textContent = n; b.classList.toggle("has", n > 0); });
    $("#mbar-cart").textContent = n ? `${n} · ${money(cartTotal())}` : "0";
    $("#cart-total").textContent = money(cartTotal());
    $("#cart-continue").disabled = !n;
    $("#cart-lines").innerHTML = lines.length ? lines.map((l) => `
      <div class="cline">
        ${l.img ? `<img src="/${esc(l.img)}" alt="" width="56" height="56" loading="lazy">` : `<span class="ph"></span>`}
        <div><b>${esc(l.name)}</b><small>${money(l.price)} c/u · ${money(l.total)}</small></div>
        <div class="qty"><button type="button" data-q="-1" data-id="${esc(l.id)}" aria-label="Quitar uno de ${esc(l.name)}">−</button><span>${l.qty}</span><button type="button" data-q="1" data-id="${esc(l.id)}" aria-label="Agregar uno de ${esc(l.name)}">+</button></div>
      </div>`).join("") : `<div class="drawer__empty"><b>Tu pedido está vacío</b>Agregá un cuarto, un medio o un entero y armamos tu pedido 🍗<br><br><a class="btn btn--sm" href="#menu" data-close-cart>Ver el menú</a></div>`;
    renderFunnelCart(); updatePhone();
  }
  $("#cart-lines").addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]"); if (!b) return;
    const id = b.dataset.id; cart[id] = (cart[id] || 0) + Number(b.dataset.q); if (cart[id] <= 0) delete cart[id]; saveCart();
  });
  let lastFocus;
  function openCart() { lastFocus = document.activeElement; $("#drawer").classList.add("open"); $("#drawer").setAttribute("aria-hidden", "false"); $("#scrim").classList.add("open"); lenisStop(); setTimeout(() => $("[data-close-cart]", $("#drawer")).focus(), 50); updateBars(); }
  function closeCart() { $("#drawer").classList.remove("open"); $("#drawer").setAttribute("aria-hidden", "true"); $("#scrim").classList.remove("open"); lenisStart(); if (lastFocus) lastFocus.focus(); updateBars(); }
  const lenisStop = () => window.__lenis && window.__lenis.stop();
  const lenisStart = () => window.__lenis && window.__lenis.start();
  function scrollToEl(el, offset = -90) { if (!el) return; if (window.__lenis) window.__lenis.scrollTo(el, { offset }); else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); }

  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]"); if (add) { e.preventDefault(); addToCart(add.dataset.add, 1, add); return; }
    if (e.target.closest("[data-open-cart]")) { e.preventDefault(); openCart(); return; }
    if (e.target.closest("[data-close-cart]")) { closeCart(); }
    if (e.target.closest("[data-open-chat]")) { e.preventDefault(); openChat(); closeMob(); return; }
    if (e.target.closest("[data-close-chat]")) { closeChat(); return; }
    const tj = e.target.closest("[data-tab-jump]"); if (tj) { e.preventDefault(); selectTab(tj.dataset.tabJump); scrollToEl($("#menu")); return; }
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href").length > 1) { const t = $(a.getAttribute("href")); if (t) { e.preventDefault(); closeMob(); if (a.hasAttribute("data-close-cart")) closeCart(); scrollToEl(t); if (a.hasAttribute("data-start")) funnelGo(1); } }
  });
  $("#scrim").addEventListener("click", closeCart);
  $("#cart-continue").addEventListener("click", () => { closeCart(); funnel.intent = funnel.intent || "delivery"; funnelGo(2); scrollToEl($("#pedir")); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if ($("#drawer").classList.contains("open")) closeCart(); else if ($("#chat").classList.contains("open")) closeChat(); else closeMob(); } });

  /* ---------------- ticker, nav ---------------- */
  function renderTicker() {
    const tp = promoToday(); const combo = B.combos[0];
    const items = [
      tp ? `Hoy ${esc(tp.name.toLowerCase())}: <b>${esc(tp.title)} a ${money(tp.price)}</b>` : `Viernes: <b>tu cuarto de pollo a ${money(20)}</b>`,
      `Jueves: <b>Combo Brasil ${money(combo.price)}</b> · 4 cuartos + soda 2 L`,
      `<b>4 sucursales</b> en Santa Cruz · todos los días desde las 11:00`,
      `Pedí por <b>WhatsApp</b> o con <b>BrasIA ✨</b> y seguí tu pollo en vivo`,
    ];
    const one = items.map((t) => `<span class="ticker__item">${ICON.drum}<span>${t}</span></span>`).join("");
    $("#ticker").innerHTML = one + one;
  }
  const NAV = [["#promos", "Promos"], ["#combos", "Combos"], ["#menu", "Menú"], ["#pedir", "Pedir"], ["#sucursales", "Sucursales"], ["#historia", "Historia"]];
  function renderNav() {
    const html = NAV.map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join("") + `<li><button type="button" class="ai" data-open-chat>BrasIA ✨</button></li>`;
    $$("[data-nav]").forEach((u) => (u.innerHTML = html));
    $("[data-mobnav-links]").innerHTML = NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join("") + `<button class="link" type="button" data-open-chat style="color:var(--mustard)">BrasIA ✨</button>`;
  }
  const burger = $("#burger"), mobnav = $("#mobnav");
  function closeMob() { if (!mobnav.classList.contains("open")) return; mobnav.classList.remove("open"); mobnav.setAttribute("aria-hidden", "true"); burger.setAttribute("aria-expanded", "false"); lenisStart(); }
  burger.addEventListener("click", () => { mobnav.classList.add("open"); mobnav.setAttribute("aria-hidden", "false"); burger.setAttribute("aria-expanded", "true"); lenisStop(); $("[data-close-mobnav]").focus(); });
  $("[data-close-mobnav]").addEventListener("click", closeMob);

  /* header state */
  const hdr = $("#hdr");
  function onScroll() {
    const y = window.scrollY;
    const solid = y > parseInt(getComputedStyle(document.documentElement).getPropertyValue("--tick")) + 10;
    hdr.classList.toggle("is-solid", solid);
    document.body.classList.toggle("is-scrolled", solid); // slides the ticker away so it never covers the solid header
    updateBars();
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------------- hero carousel ---------------- */
  const hero = $(".hero"), slides = $$(".slide"), dots = $("#dots");
  let cur = 0, timer, paused = false, heroVisible = true;
  const DUR = 6500;
  slides.forEach((s, i) => {
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-label", s.getAttribute("aria-label")); b.setAttribute("aria-selected", i === 0 ? "true" : "false");
    b.addEventListener("click", () => go(i, true)); dots.appendChild(b);
    if (i) s.inert = true;
  });
  hero.style.setProperty("--dur", DUR + "ms");
  function go(i, user) {
    i = (i + slides.length) % slides.length;
    slides[cur].classList.remove("is-active"); slides[cur].inert = true;
    cur = i; const s = slides[cur]; s.classList.add("is-active"); s.inert = false;
    $$("button", dots).forEach((d, j) => { d.setAttribute("aria-selected", j === cur ? "true" : "false"); if (j === cur) { const c = d.cloneNode(true); c.addEventListener("click", () => go(j, true)); d.replaceWith(c); } });
    const light = s.dataset.tone === "light"; hdr.classList.toggle("on-light", light); hero.classList.toggle("tone-light", light);
    playSlideVideo(); schedule(); if (user) $$("button", dots)[cur].focus({ preventScroll: true });
    window.dispatchEvent(new CustomEvent("pb:slide", { detail: { index: cur, tone: s.dataset.tone } }));
  }
  function schedule() { clearTimeout(timer); if (!paused && !reduced && heroVisible && !document.hidden) timer = setTimeout(() => go(cur + 1), DUR); }
  function setPaused(p) { paused = p; hero.classList.toggle("is-paused", p || reduced); schedule(); }
  function playSlideVideo() {
    $$("video[data-slide-video]").forEach((v) => {
      const on = heroVisible && v.closest(".slide") === slides[cur];
      if (on) { if (v.preload === "none") { v.preload = "auto"; v.load(); } v.play().catch(() => {}); } else v.pause();
    });
  }
  hero.addEventListener("mouseenter", () => setPaused(true)); hero.addEventListener("mouseleave", () => setPaused(false));
  hero.addEventListener("focusin", () => setPaused(true)); hero.addEventListener("focusout", () => setPaused(false));
  document.addEventListener("visibilitychange", schedule);
  dots.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(cur + 1, true); if (e.key === "ArrowLeft") go(cur - 1, true); });
  let sx = null;
  hero.addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
  hero.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1)); sx = null; });
  new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; playSlideVideo(); schedule(); }, { threshold: .2 }).observe(hero);
  hdr.classList.toggle("on-light", slides[0].dataset.tone === "light"); hero.classList.toggle("tone-light", slides[0].dataset.tone === "light");
  $("[data-close-qr]").addEventListener("click", () => { $("#qrcard").remove(); store.set("pb_qr", 1, sessionStorage); });
  if (store.get("pb_qr", 0, sessionStorage)) $("#qrcard").remove();
  if (reduced) hero.classList.add("is-paused");

  /* ---------------- branches & status ---------------- */
  function branchOptions(withCentral) {
    return B.branches.map((b) => { const s = branchStatus(b); return `<option value="${esc(b.id)}">${esc(b.name)} · ${s.open ? "Abierta" : "Cerrada"}</option>`; }).join("") +
      (withCentral ? `<option value="central">Central · consultas generales</option>` : "");
  }
  function nextOpenText() {
    const t = nowLocal(); const b = B.branches[0]; const o = toMin(b.open);
    return t.min < o ? `Abrimos hoy a las ${b.open}` : `Volvemos mañana desde las ${b.open}`;
  }
  function renderStatus() {
    const n = openCount(), N = B.branches.length;
    $$("[data-open-count]").forEach((e) => (e.textContent = n ? `${n} de ${N} abiertas` : "Cerrado ahora"));
    $$("[data-open-dot]").forEach((d) => d.classList.toggle("dot--off", !n));
    const sl = $("[data-status-line]"); $(".dot", sl).classList.toggle("dot--off", !n);
    $("span", sl).innerHTML = n ? `<b>${n} de ${N}</b> sucursales abiertas ahora` : esc(nextOpenText());
    const np = $("[data-now-pill]"); $(".dot", np).classList.toggle("dot--off", !n);
    $("span", np).innerHTML = `${nowLocal().hhmm} en Santa Cruz · <b>${n} de ${N}</b> abiertas`;
    const sel = $("[data-branch-select]"); const v = sel.value; sel.innerHTML = branchOptions(false); if (v) sel.value = v;
    renderBranches();
  }
  function renderBranches() {
    $("#branches").innerHTML = B.branches.map((b, i) => {
      const s = branchStatus(b);
      const cls = s.k === "open" ? "spill--open" : s.k === "soon" ? "spill--soon" : "spill--closed";
      const dot = s.k === "open" ? "dot" : s.k === "soon" ? "dot dot--amber" : "dot dot--off";
      const wa = b.whatsapp.replace(/^591/, "");
      return `<article class="bcard reveal is-in">
        <span class="bcard__num" aria-hidden="true">0${i + 1}</span>
        <h3>${esc(b.name)}</h3>
        <span class="spill ${cls}"><i class="${dot}"></i>${esc(s.label)}</span>
        <p><b>Horario:</b> todos los días ${esc(b.open)} – ${esc(b.close)}</p>
        ${b.address ? `<p>${esc(b.address)}</p>` : ""}
        <div class="bcard__links">
          <a class="btn btn--sm btn--outline" href="${esc(b.maps)}" target="_blank" rel="noopener">Cómo llegar ↗</a>
          <a class="btn btn--sm btn--whatsapp" href="https://wa.me/${esc(b.whatsapp)}?text=${encodeURIComponent(`¡Hola Pollo Brasil ${b.name}! 🍗`)}" target="_blank" rel="noopener">WhatsApp ${esc(wa.slice(0, 4) + " " + wa.slice(4))}</a>
        </div>
      </article>`;
    }).join("") + `<article class="bcard bcard--soon"><span class="bcard__num" aria-hidden="true">05</span><h3>¡Se viene la quinta!</h3><p>Estamos por abrir nuestra quinta sucursal. Seguinos en TikTok para enterarte primero dónde.</p><div class="bcard__links"><a class="btn btn--sm btn--accent" href="https://www.tiktok.com/@pollo_brasil/video/7718087208330202369" target="_blank" rel="noopener">Ver el anuncio ↗</a></div></article>`;
  }

  /* order box */
  const ob = $("#orderbox"); let obSvc = "delivery";
  $$(".seg button", ob).forEach((b) => b.addEventListener("click", () => {
    obSvc = b.dataset.svc; $(".seg", ob).dataset.v = obSvc;
    $$(".seg button", ob).forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
  }));
  ob.addEventListener("submit", (e) => { e.preventDefault(); funnel.intent = obSvc; funnel.branch = $("[data-branch-select]").value; funnelGo(2); scrollToEl($("#pedir")); });

  /* ---------------- offers, weekly, menu, combos, reels, story, feed ---------------- */
  function renderOffers() {
    $("#offers-rail").innerHTML = B.offers.map((o) => `<a class="offer" href="${esc(o.href)}" target="_blank" rel="noopener"><img src="/${esc(o.img)}" alt="${esc(o.alt)}" width="720" height="900" loading="lazy"></a>`).join("");
  }
  function renderWeekly() {
    const d = today();
    const order = [...B.weekly].sort((a, b) => (a.day === d ? -1 : b.day === d ? 1 : a.day - b.day));
    $("#weekly").innerHTML = order.map((w) => {
      const isT = w.day === d;
      const combo = B.combos.find((c) => c.id === w.id);
      const promo = B.promos.find((p) => p.id === w.id);
      const parts = (combo && combo.parts) || (promo && promo.parts) || [];
      const sep = parts.reduce((s, id) => s + (CAT[id] ? CAT[id].price : 0), 0);
      const save = sep > w.price ? `Ahorrás ${money(sep - w.price)}` : "";
      return `<article class="wcard reveal ${isT ? "is-today" : ""}">
        ${isT ? `<span class="today-tag">Hoy</span>` : ""}
        <div class="wcard__art"><img src="/${esc(w.img)}" alt="${esc(w.title)} · ${esc(w.name)}" width="720" height="900" loading="lazy"></div>
        <div class="wcard__body">
          <span class="wcard__day">${esc(w.name)}</span>
          <h3 class="wcard__title">${esc(w.title)}</h3>
          <p class="wcard__desc">${esc(w.desc)}</p>
          <div class="wcard__price"><span class="price-cur">Bs</span>${w.price}</div>
          ${save ? `<span class="wcard__save">${save}*</span>` : ""}
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px">
            <button class="btn btn--sm ${isT ? "btn--accent" : ""}" type="button" data-add="${esc(w.id)}" ${isT ? "" : "disabled title='Disponible solo ese día'"}>${isT ? "Agregar" : `Solo los ${esc(w.name.toLowerCase())}`}</button>
            <button class="wcard__link" type="button" data-tab-jump="${esc(w.cats[0])}">Ver pollos →</button>
          </div>
        </div>
      </article>`;
    }).join("");
  }
  const TABS = [
    { id: "pollos", name: "Pollos", items: () => B.menu.find((m) => m.id === "pollos").items },
    { id: "hamburguesas", name: "Hamburguesas", items: () => B.menu.find((m) => m.id === "hamburguesas").items },
    { id: "promos", name: "Promos del día", items: () => [...B.combos.map((c) => ({ ...c, desc: c.note, promo: true })), ...B.promos.map((p) => ({ ...p, promo: true }))] },
    { id: "porciones", name: "Porciones", items: () => B.addons[0].items },
    { id: "bebidas", name: "Bebidas", items: () => B.drinks.map((d) => ({ ...d, desc: "Botella de 2 litros." })) },
  ];
  function renderMenu() {
    $("#menu-tabs").innerHTML = TABS.map((t, i) => `<button class="tab" role="tab" id="tab-${t.id}" aria-controls="panel-${t.id}" aria-selected="${i === 0}" data-tab="${t.id}">${t.name}</button>`).join("");
    $("#menu-panels").innerHTML = TABS.map((t, i) => `<div class="mlist is-collapsed" role="tabpanel" id="panel-${t.id}" aria-labelledby="tab-${t.id}" ${i ? "hidden" : ""}>${t.items().map(menuItem).join("")}</div>`).join("");
    $("#menu-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) selectTab(b.dataset.tab); });
    $("#menu-tabs").addEventListener("keydown", (e) => {
      if (!/Arrow(Left|Right)/.test(e.key)) return; const tabs = $$(".tab"); const i = tabs.indexOf(document.activeElement);
      const n = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length]; n.focus(); selectTab(n.dataset.tab);
    });
    $("#menu-more").addEventListener("click", () => { const p = $(".mlist:not([hidden])"); p.classList.remove("is-collapsed"); $("#menu-more").hidden = true; });
    $("#addons").innerHTML = `
      <div class="addcard reveal"><h3>Porciones extra</h3><div class="chips">${B.addons[0].items.map((a) => `<button class="chip" type="button" data-add="${esc(a.id)}">${esc(a.name)} <b>${money(a.price)}</b><span class="mini">${ICON.plus}</span></button>`).join("")}</div></div>
      <div class="addcard reveal"><h3>Bebidas 2 L</h3><div class="chips">${B.drinks.map((d) => `<button class="chip" type="button" data-add="${esc(d.id)}">${esc(d.name.replace(" 2 L", ""))} <b>${money(d.price)}</b><span class="mini">${ICON.plus}</span></button>`).join("")}</div></div>`;
    updateMore();
  }
  function menuItem(it) {
    const d = itemDay(it.id);
    const badges = (it.kids ? `<span class="badge badge--kids">Peques</span>` : "") + (d != null ? `<span class="badge badge--promo">Solo ${esc(B.dayNames[d])}</span>` : "");
    const img = it.img ? `<img class="mitem__img" src="/${esc(it.img)}" alt="" width="92" height="92" loading="lazy">` :
      it.video ? `<img class="mitem__img" src="/${esc(it.video)}.webp" alt="" width="92" height="92" loading="lazy">` : `<span class="mitem__img mitem__img--type">${esc(it.name.split(" ")[0])}</span>`;
    return `<div class="mitem">${img}<div><h3 class="mitem__name">${esc(it.name)}${badges}</h3><p class="mitem__desc">${esc(it.desc || "")}</p></div>
      <div class="mitem__side"><span class="mitem__price"><small>Bs</small>${it.price}</span><button class="plus" type="button" data-add="${esc(it.id)}" aria-label="Agregar ${esc(it.name)}">${ICON.plus}</button></div></div>`;
  }
  function selectTab(id) {
    $$(".tab").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === id ? "true" : "false"));
    $$(".mlist").forEach((p) => (p.hidden = p.id !== "panel-" + id));
    updateMore();
  }
  function updateMore() { const p = $(".mlist:not([hidden])"); const n = $$(".mitem", p).length; const m = $("#menu-more"); m.hidden = n <= 6 || !p.classList.contains("is-collapsed"); m.textContent = `Ver los ${n} ↓`; }

  function renderCombos() {
    const c = B.combos[0]; const sep = c.parts.reduce((s, id) => s + CAT[id].price, 0); const isT = c.day === today();
    const side = ["medio", "entero"].map((id) => CAT[id]);
    $("#combos-grid").innerHTML = `
      <article class="ccard ccard--star reveal">
        <span class="ccard__day">Jueves${isT ? " · ¡Hoy!" : ""}</span>
        <div class="ccard__img"><img src="/${esc(c.img)}" alt="${esc(c.name)}: cuatro platos de pollo" width="720" height="540" loading="lazy"><div class="ccard__badges"><span class="badge">Para compartir</span><span class="badge" style="background:var(--cream)">Favorito</span></div></div>
        <div class="ccard__body"><h3 class="ccard__name">${esc(c.name)}</h3><p class="ccard__note">${esc(c.note)}</p>
          <div class="ccard__foot"><div><div class="ccard__price"><span class="price-cur">Bs</span>${c.price}</div><small style="opacity:.75">Por separado ${money(sep)}*</small></div><button class="plus" type="button" data-add="${esc(c.id)}" aria-label="Agregar ${esc(c.name)}">${ICON.plus}</button></div></div>
      </article>
      <div class="combo-side">${side.map((it) => `
        <article class="ccard ccard--mini reveal"><div class="ccard__img"><img src="/${esc(it.img)}" alt="${esc(it.name)}" width="900" height="675" loading="lazy"></div>
          <div class="ccard__body"><h3 class="ccard__name" style="font-size:1.6rem">${esc(it.name)}</h3><p class="ccard__note">${esc(it.desc)}</p>
          <div class="ccard__foot"><div class="ccard__price" style="font-size:2.4rem"><span class="price-cur">Bs</span>${it.price}</div><button class="plus" type="button" data-add="${esc(it.id)}" aria-label="Agregar ${esc(it.name)}">${ICON.plus}</button></div></div></article>`).join("")}</div>`;
    $("#featured").innerHTML = B.featured.map((f) => `
      <article class="feat reveal" data-tilt>
        <div class="feat__media">${f.video ? `<video muted playsinline loop preload="none" poster="/${esc(f.video)}.webp" data-autoplay-visible width="540" height="960"><source src="/${esc(f.video)}.mp4" type="video/mp4"></video>` : `<img src="/${esc(f.img)}" alt="${esc(f.name)}" width="900" height="675" loading="lazy">`}</div>
        <div class="feat__body"><span class="feat__tag">${esc(f.tag)}</span><h3 class="feat__name">${esc(f.name)}</h3><p class="feat__desc">${esc(f.desc)}</p>
        <div class="ccard__foot"><div class="ccard__price" style="font-size:2.4rem"><span class="price-cur">Bs</span>${CAT[f.ref].price}</div><button class="plus" type="button" data-add="${esc(f.ref)}" aria-label="Agregar ${esc(f.name)}">${ICON.plus}</button></div></div>
      </article>`).join("");
  }
  function renderReels() {
    $("#reels-rail").innerHTML = B.reels.map((r) => `<a class="reel" href="${esc(r.url)}" target="_blank" rel="noopener" aria-label="${esc(r.caption)} (TikTok)">
      <video muted playsinline loop preload="none" poster="/${esc(r.src)}.webp" data-autoplay-visible width="540" height="960"><source src="/${esc(r.src)}.mp4" type="video/mp4"></video>
      <span class="reel__tt">${ICON.tt}</span><span class="reel__cap">${esc(r.caption)}</span></a>`).join("");
  }
  function renderStory() {
    const s = B.story;
    $("#story").innerHTML = `<p class="eyebrow reveal" style="color:var(--mustard)">${esc(s.eyebrow)}</p><h2 class="display reveal" id="story-title">${esc(s.title)}</h2>
      ${s.paragraphs.map((p) => `<p class="reveal">${esc(p)}</p>`).join("")}
      <ol class="timeline">${s.timeline.map((t) => `<li class="reveal"><b>${esc(t.year)}</b><span>${esc(t.text)}</span></li>`).join("")}</ol>`;
  }
  function renderFeed() { $("#feed").innerHTML = B.feed.map((f) => `<a href="${esc(f.url)}" target="_blank" rel="noopener" class="reveal"><img src="/${esc(f.img)}" alt="${esc(f.alt)}" width="540" height="960" loading="lazy"></a>`).join(""); }
  function renderFooter() {
    const g = [
      ["Productos", [["#menu", "Pollos"], ["#menu", "Hamburguesas", "hamburguesas"], ["#combos", "Combos"], ["#menu", "Bebidas", "bebidas"]]],
      ["Promos", [["#promos", "Promos de la semana"], [B.config.tiktok, "TikTok ↗"]]],
      ["Pedidos", [["#pedir", "Pedir por WhatsApp"], ["chat", "BrasIA ✨"], [C.trackPath, "Seguí tu pollo"], [C.pedidosya, "PedidosYa ↗"]]],
      ["Sucursales", B.branches.map((b) => ["#sucursales", b.name])],
      ["Pollo Brasil", [["#historia", "Nuestra historia"], [C.catalog, "Catálogo WhatsApp ↗"], [C.tiktok2, "TikTok pedidos ↗"]]],
    ];
    $("#ftr-groups").innerHTML = g.map(([t, ls]) => `<details><summary>${esc(t)}</summary><ul>${ls.map(([h, x, tab]) =>
      h === "chat" ? `<li><button type="button" data-open-chat>${esc(x)}</button></li>` :
      `<li><a href="${esc(h)}" ${tab ? `data-tab-jump="${tab}"` : ""} ${/^https?:/.test(h) ? 'target="_blank" rel="noopener"' : ""}>${esc(x)}</a></li>`).join("")}</ul></details>`).join("");
    const ds = $$("#ftr-groups details");
    ds.forEach((d) => d.addEventListener("toggle", () => { if (d.open && window.innerWidth > 860) ds.forEach((o) => o !== d && (o.open = false)); }));
    document.addEventListener("click", (e) => { if (window.innerWidth > 860 && !e.target.closest("#ftr-groups")) ds.forEach((d) => (d.open = false)); });
    $("[data-year]").textContent = new Date().getFullYear();
  }

  /* rails */
  function wireRail(id) {
    const r = $("#" + id); if (!r) return;
    const prev = $(`[data-rail-prev="${id}"]`), next = $(`[data-rail-next="${id}"]`);
    const step = () => (r.firstElementChild ? r.firstElementChild.getBoundingClientRect().width + 20 : 300) * 2;
    prev && prev.addEventListener("click", () => r.scrollBy({ left: -step(), behavior: "smooth" }));
    next && next.addEventListener("click", () => r.scrollBy({ left: step(), behavior: "smooth" }));
    const upd = () => { if (prev && prev.classList.contains("rail-arrow")) { prev.hidden = r.scrollLeft < 10; next.hidden = r.scrollLeft + r.clientWidth > r.scrollWidth - 10; } };
    r.addEventListener("scroll", upd, { passive: true }); upd();
  }

  /* videos play only while visible */
  function wireVideos() {
    const io = new IntersectionObserver((ens) => ens.forEach((en) => {
      const v = en.target;
      if (en.isIntersecting && en.intersectionRatio >= .35 && !reduced) { if (v.preload === "none") { v.preload = "auto"; v.load(); } v.play().catch(() => {}); }
      else v.pause();
    }), { threshold: [0, .35, .6] });
    $$("video[data-autoplay-visible]").forEach((v) => io.observe(v));
  }

  /* reveal */
  function wireReveal() {
    if (reduced || !("IntersectionObserver" in window)) { $$(".reveal").forEach((e) => e.classList.add("is-in")); return; }
    const io = new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); } }), { threshold: .12 });
    $$(".reveal:not(.is-in)").forEach((e) => io.observe(e));
  }

  /* mobile bar + fab visibility */
  function inView(el) { if (!el) return false; const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }
  function updateBars() {
    const chatOpen = $("#chat").classList.contains("open"), cartOpen = $("#drawer").classList.contains("open");
    const overHero = inView($(".hero")) && window.scrollY < innerHeight * .6;
    const hideBar = chatOpen || cartOpen || overHero || inView($("#pedir")) || inView($("#footer"));
    $("#mbar").classList.toggle("hide", hideBar);
    $("#aifab").classList.toggle("hide", chatOpen || inView($("#footer")));
  }

  /* ---------------- Mi Pedido ("lo de siempre") ---------------- */
  const history = () => store.get("pb_history", []);
  function saveHistory(entry) { const h = history().filter((x) => x.id !== entry.id); h.unshift(entry); store.set("pb_history", h.slice(0, 3)); }

  /* ---------------- WhatsApp funnel ---------------- */
  const funnel = { step: 1, intent: null, branch: "", name: "", phone: "", address: "", reference: "", when: "asap", time: "", note: "", lat: null, lng: null,
    event: { date: "", guests: "", occasion: "" }, topic: "", clientRef: null, sent: null };
  const fEl = $("#funnel");
  const INTENTS = [
    ["delivery", "Delivery", "Te lo llevamos", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l-2-7h3l2 4M6 14l2-5h3"/></svg>'],
    ["pickup", "Recoger", "Pasás por la sucursal", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6"/></svg>'],
    ["event", "Mesa o evento", "Cumple, grupo, reunión", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>'],
    ["question", "Consulta", "Preguntanos lo que sea", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/></svg>'],
  ];
  function fStep1() {
    $('[data-step="1"]', fEl).innerHTML = `<h3>¿Qué necesitás?</h3><div class="choices">${INTENTS.map(([k, t, s, ic]) =>
      `<button type="button" class="choice" data-intent="${k}" aria-pressed="${funnel.intent === k}">${ic}<b>${t}</b><small>${s}</small></button>`).join("")}</div>`;
  }
  function fStep2() {
    const el = $('[data-step="2"]', fEl); const i = funnel.intent;
    if (i === "event") {
      el.innerHTML = `<h3>Contanos del evento</h3><div class="row2">
        <div class="field"><label for="f-date">Fecha</label><input id="f-date" type="date" value="${esc(funnel.event.date)}"></div>
        <div class="field"><label for="f-guests">¿Cuántas personas?</label><input id="f-guests" type="number" min="1" max="200" value="${esc(funnel.event.guests)}"></div></div>
        <div class="field"><label for="f-occ">Ocasión</label><input id="f-occ" placeholder="Cumpleaños, reunión, equipo…" value="${esc(funnel.event.occasion)}"></div>${fNav()}`;
    } else if (i === "question") {
      el.innerHTML = `<h3>¿Qué querés saber?</h3><div class="field"><label for="f-topic">Tu consulta</label><textarea id="f-topic" rows="3" placeholder="Horarios, delivery, promos…">${esc(funnel.topic)}</textarea></div>
        <button type="button" class="btn btn--accent" data-open-chat>Preguntale a BrasIA ✨</button>${fNav()}`;
    } else {
      el.innerHTML = `<h3>Armá tu pedido</h3><div id="f-cart"></div>
        <div class="field"><label>Agregá del menú</label><div class="picker">${Object.values(CAT).filter((it) => it.day == null || it.day === today()).map((it) =>
          `<button type="button" data-add="${esc(it.id)}"><span>${esc(it.name)}</span><b>${money(it.price)}</b></button>`).join("")}</div></div>${fNav()}`;
      renderFunnelCart();
    }
  }
  function renderFunnelCart() {
    const box = $("#f-cart"); if (!box) return; const ls = cartLines();
    box.innerHTML = `<div class="minicart">${ls.length ? ls.map((l) => `<div class="minicart__line"><span>${l.qty}× ${esc(l.name)}</span><span>${money(l.total)}</span></div>`).join("") +
      `<div class="minicart__tot"><span>Total</span><span>${money(cartTotal())}</span></div>` : `<span style="opacity:.75">Tu pedido está vacío: agregá algo de abajo 👇</span>`}</div>`;
  }
  function fStep3() {
    const el = $('[data-step="3"]', fEl); const del = funnel.intent === "delivery";
    el.innerHTML = `<h3>Tus datos</h3>
      <div class="row2"><div class="field"><label for="f-name">Nombre</label><input id="f-name" autocomplete="given-name" value="${esc(funnel.name)}" required></div>
      <div class="field"><label for="f-phone">Tu WhatsApp</label><input id="f-phone" inputmode="numeric" autocomplete="tel-national" placeholder="7xxxxxxx" value="${esc(funnel.phone)}" required><span class="hint">8 dígitos, para seguir tu pedido</span></div></div>
      <div class="field"><label for="f-branch">Sucursal</label><select id="f-branch">${branchOptions(funnel.intent === "question")}</select></div>
      ${del ? `<div class="field"><label for="f-addr">Dirección</label><input id="f-addr" autocomplete="street-address" placeholder="Barrio, calle, número" value="${esc(funnel.address)}"></div>
      <div class="field"><label for="f-ref">Referencia</label><input id="f-ref" placeholder="Casa verde, frente al parque…" value="${esc(funnel.reference)}"></div>
      <button type="button" class="btn btn--sm btn--ghost" id="f-pin" style="margin-bottom:14px">📍 ${funnel.lat ? "Ubicación compartida ✓" : "Compartir mi ubicación"}</button>` : ""}
      ${funnel.intent === "delivery" || funnel.intent === "pickup" ? `<div class="field"><label>¿Para cuándo?</label><div class="chiprow"><button type="button" data-when="asap" aria-pressed="${funnel.when === "asap"}">Lo antes posible</button><button type="button" data-when="later" aria-pressed="${funnel.when === "later"}">Programar</button>
        <input id="f-time" type="time" value="${esc(funnel.time)}" ${funnel.when === "later" ? "" : "hidden"} style="border-radius:999px;padding:8px 14px;border:2px solid rgba(255,247,230,.18);background:var(--wine-2);color:var(--cream);font:inherit"></div></div>` : ""}
      <div class="field"><label for="f-note">Nota (opcional)</label><input id="f-note" placeholder="Sin ají, más mayonesa…" value="${esc(funnel.note)}"></div>${fNav()}`;
    $("#f-branch").value = funnel.branch || B.branches[0].id;
  }
  function fNav() { return `<div class="fnav"><button type="button" class="btn btn--ghost" data-fback>← Atrás</button><button type="button" class="btn btn--accent" data-fnext>Seguir →</button></div><div data-fmsg></div>`; }
  const branchById = (id) => B.branches.find((b) => b.id === id);
  function waText(code, track) {
    const b = branchById(funnel.branch); const i = funnel.intent; const L = [];
    L.push(`¡Hola Pollo Brasil${b ? " " + b.name : ""}! 🍗`);
    if (i === "delivery" || i === "pickup") {
      L.push(i === "delivery" ? "Quiero hacer un pedido para *delivery*:" : "Quiero hacer un pedido para *recoger*:");
      cartLines().forEach((l) => L.push(`• ${l.qty}× ${l.name} — ${money(l.total)}`));
      L.push(`*Total: ${money(cartTotal())}*`);
      if (i === "delivery") { L.push(`🛵 Dirección: ${funnel.address || "-"}${funnel.reference ? ` (${funnel.reference})` : ""}`); if (funnel.lat) L.push(`📍 Ubicación: https://maps.google.com/?q=${funnel.lat},${funnel.lng}`); }
      L.push(`⏰ ${funnel.when === "later" && funnel.time ? "Para las " + funnel.time : "Lo antes posible"}`);
    } else if (i === "event") {
      L.push(`Quiero reservar para un evento 🎉`); L.push(`📅 ${funnel.event.date || "-"} · 👥 ${funnel.event.guests || "-"} personas`); if (funnel.event.occasion) L.push(`Ocasión: ${funnel.event.occasion}`);
    } else { L.push(`Tengo una consulta: ${funnel.topic || ""}`); }
    if (funnel.name) L.push(`👤 ${funnel.name}${funnel.phone ? " · " + funnel.phone : ""}`);
    if (funnel.note) L.push(`📝 ${funnel.note}`);
    if (code) L.push(`\nPedido *${code}*`);
    if (track) L.push(`Seguí tu pedido: ${track}`);
    return L.join("\n");
  }
  function updatePhone() {
    const out = $("#phone-out"); if (!out) return;
    out.textContent = funnel.intent ? waText(funnel.sent && funnel.sent.code, funnel.sent && funnel.sent.track) : "Hola Pollo Brasil, quiero hacer un pedido 🍗";
    const b = branchById(funnel.branch); $("[data-phone-name]").textContent = b ? `Pollo Brasil · ${b.name}` : "Pollo Brasil";
  }
  function fStep4() {
    const el = $('[data-step="4"]', fEl); const b = branchById(funnel.branch);
    if (funnel.sent) {
      el.innerHTML = `<div class="success"><p style="margin:0;font-weight:700">¡Pedido registrado! 🎉</p><div class="code">${esc(funnel.sent.code || "Enviado")}</div>
        <p style="margin:6px 0 16px;opacity:.9">Se abrió WhatsApp con ${esc(b ? b.name : "tu sucursal")}. Si no se abrió, tocá el botón.</p>
        <div class="ctas" style="justify-content:center"><a class="btn btn--whatsapp" href="${esc(funnel.sent.wa)}" target="_blank" rel="noopener">Abrir WhatsApp</a>
        ${funnel.sent.track ? `<a class="btn btn--accent" href="${esc(funnel.sent.track)}">📍 Seguir mi pedido</a>` : ""}</div>
        <button type="button" class="btn btn--ghost btn--sm" data-fnew style="margin-top:14px">Hacer otro pedido</button></div>`;
      return;
    }
    el.innerHTML = `<h3>Revisá y enviá</h3><div class="review">${esc(waText())}</div>
      <div class="fnav"><button type="button" class="btn btn--ghost" data-fback>← Atrás</button><button type="button" class="btn btn--whatsapp btn--lg" data-fsend>Enviar por WhatsApp</button></div><div data-fmsg></div>`;
  }
  function funnelGo(n) {
    if (n >= 2 && !funnel.intent) n = 1;
    funnel.step = n;
    [fStep1, fStep2, fStep3, fStep4][n - 1]();
    $$(".fstep", fEl).forEach((s) => s.classList.toggle("is-on", Number(s.dataset.step) === n));
    $$("#steps li").forEach((li, i) => { li.classList.toggle("is-on", i + 1 === n); li.classList.toggle("is-done", i + 1 < n); });
    updatePhone();
  }
  function collect() {
    const v = (id) => { const e = $("#" + id); return e ? e.value.trim() : undefined; };
    if (funnel.step === 2) {
      if (funnel.intent === "event") funnel.event = { date: v("f-date") || "", guests: v("f-guests") || "", occasion: v("f-occ") || "" };
      if (funnel.intent === "question") funnel.topic = v("f-topic") || "";
    }
    if (funnel.step === 3) {
      funnel.name = v("f-name") || ""; funnel.phone = (v("f-phone") || "").replace(/\D/g, "").replace(/^591/, ""); funnel.branch = v("f-branch") || "";
      if (v("f-addr") !== undefined) funnel.address = v("f-addr"); if (v("f-ref") !== undefined) funnel.reference = v("f-ref");
      if (v("f-time") !== undefined) funnel.time = v("f-time"); funnel.note = v("f-note") || "";
    }
    updatePhone();
  }
  function fmsg(t) { const m = $(".fstep.is-on [data-fmsg]"); if (m) m.innerHTML = t ? `<div class="fmsg fmsg--bad">${esc(t)}</div>` : ""; }
  function validate() {
    if (funnel.step === 2 && (funnel.intent === "delivery" || funnel.intent === "pickup") && !cartCount()) return "Agregá al menos un plato a tu pedido.";
    if (funnel.step === 3) {
      if (!funnel.name) return "¿Cómo te llamás?";
      if (!new RegExp(`^[67]\\d{${C.phoneDigits - 1}}$`).test(funnel.phone)) return "Tu WhatsApp tiene que tener 8 dígitos y empezar con 6 o 7.";
      if (funnel.intent === "delivery" && !funnel.address && !funnel.lat) return "Necesitamos tu dirección o tu ubicación para el delivery.";
      if (funnel.when === "later" && !/^\d{2}:\d{2}$/.test(funnel.time)) return "Elegí la hora para programar.";
    }
    return "";
  }
  fEl.addEventListener("click", (e) => {
    const it = e.target.closest("[data-intent]");
    if (it) { funnel.intent = it.dataset.intent; funnelGo(2); return; }
    if (e.target.closest("[data-fback]")) { collect(); funnelGo(Math.max(1, funnel.step - 1)); return; }
    if (e.target.closest("[data-fnext]")) { collect(); const err = validate(); if (err) return fmsg(err); funnelGo(funnel.step + 1); return; }
    const w = e.target.closest("[data-when]");
    if (w) { funnel.when = w.dataset.when; $$("[data-when]").forEach((x) => x.setAttribute("aria-pressed", x === w ? "true" : "false")); $("#f-time").hidden = funnel.when !== "later"; updatePhone(); return; }
    if (e.target.closest("#f-pin")) {
      if (!navigator.geolocation) return fmsg("Tu navegador no comparte ubicación. Escribí tu dirección.");
      navigator.geolocation.getCurrentPosition((p) => { funnel.lat = +p.coords.latitude.toFixed(6); funnel.lng = +p.coords.longitude.toFixed(6); $("#f-pin").textContent = "📍 Ubicación compartida ✓"; updatePhone(); },
        () => fmsg("No pudimos leer tu ubicación. Escribí tu dirección."), { enableHighAccuracy: true, timeout: 10000 });
      return;
    }
    if (e.target.closest("[data-fsend]")) { sendFunnel(e.target.closest("[data-fsend]")); return; }
    if (e.target.closest("[data-fnew]")) { funnel.sent = null; funnel.clientRef = null; setCart({}, false); funnel.intent = null; funnelGo(1); }
  });
  fEl.addEventListener("input", () => { collect(); });
  const DB_ERR = {
    store_paused: "Esta sucursal pausó los pedidos un ratito. Elegí otra sucursal o probá en unos minutos.",
    delivery_unavailable: "Esta sucursal no está tomando delivery ahora. Probá con recoger o con otra sucursal.",
    pickup_unavailable: "Esta sucursal no está tomando pedidos para recoger ahora.",
    invalid_phone: "Revisá tu número de WhatsApp (8 dígitos).",
    missing_address: "Necesitamos tu dirección para el delivery.",
    rate_limited: "Recibimos varios pedidos seguidos desde tu número. Esperá unos minutos o escribinos directo.",
    customer_blocked: "No pudimos registrar el pedido. Escribinos directo por WhatsApp.",
    promo_not_today: "Una de las promos de tu pedido no es para hoy. Quitala para seguir.",
    store_closed: "Esa sucursal está cerrada a esa hora. Elegí otra hora u otra sucursal.",
    bad_schedule: "Revisá la hora del pedido.",
    missing_name: "Contanos tu nombre para el pedido.",
    empty_cart: "Tu pedido está vacío.",
    unknown_store: "Elegí una sucursal de la lista.",
  };
  function dbErr(code) { if (!code) return ""; if (code.startsWith("sold_out:")) return `Se nos acabó: ${code.slice(9)}. Quitalo de tu pedido o elegí otra sucursal.`; if (code.startsWith("unknown_item")) return "Un producto de tu pedido ya no está en el menú. Quitalo y probá de nuevo."; return DB_ERR[code] || ""; }
  async function rpc(name, payload, ms = 6000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${name}`, { method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", apikey: CFG.supabaseKey }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const code = (j.message || "").trim(); return { ok: false, error: code, business: !!dbErr(code) }; }
      return j;
    } finally { clearTimeout(t); }
  }
  async function sendFunnel(btn) {
    collect(); const isOrder = funnel.intent === "delivery" || funnel.intent === "pickup";
    const branch = branchById(funnel.branch); const waNum = branch ? branch.whatsapp : C.callCenter;
    let code = null, track = null;
    if (isOrder) {
      btn.disabled = true; btn.textContent = "Registrando…";
      funnel.clientRef = funnel.clientRef || "web-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(36).slice(2));
      try {
        const res = await rpc("place_order", { payload: {
          client_ref: funnel.clientRef, channel: "web", store: funnel.branch, service: funnel.intent,
          customer_name: funnel.name, customer_phone: funnel.phone, address: funnel.address || null, reference: funnel.reference || null,
          lat: funnel.lat, lng: funnel.lng, scheduled_for: funnel.when === "later" ? funnel.time : null, notes: funnel.note || null,
          items: cartLines().map((l) => ({ id: l.id, qty: l.qty })) } });
        if (res && res.ok) { code = res.code; track = `${SITE}${C.trackPath}?t=${res.tracking_token}`; }
        else if (res && res.business) { btn.disabled = false; btn.textContent = "Enviar por WhatsApp"; return fmsg(dbErr(res.error)); }
        else console.warn("place_order failed, sending WhatsApp without code", res);
      } catch (err) { console.warn("Backend unreachable, sending WhatsApp without code", err && err.name); }
    }
    const wa = `https://wa.me/${waNum}?text=${encodeURIComponent(waText(code, track))}`;
    funnel.sent = { code, track, wa };
    if (isOrder) saveHistory({ id: code || funnel.clientRef, at: Date.now(), branch: funnel.branch, service: funnel.intent, cart: { ...cart }, track: track ? track.split("t=")[1] : null, code });
    window.open(wa, "_blank", "noopener");
    funnelGo(4);
  }

  /* ---------------- BrasIA chat ---------------- */
  const chat = $("#chat"), log = $("#chat-log"), input = $("#chat-input");
  let msgs = store.get("pb_ai_msgs", [], sessionStorage);
  let aiState = store.get("pb_ai_state", null, sessionStorage);
  let busy = false;
  function openChat() {
    chat.classList.add("open"); chat.setAttribute("aria-hidden", "false"); document.body.classList.add("chat-open");
    if (!log.children.length) bootChat(); setTimeout(() => input.focus(), 120); updateBars();
  }
  function closeChat() { chat.classList.remove("open"); chat.setAttribute("aria-hidden", "true"); document.body.classList.remove("chat-open"); stopVoice(); updateBars(); }
  function md(t) {
    let h = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<b>$1</b>");
    const lines = h.split(/\n/); let out = "", inList = false;
    for (const l of lines) {
      if (/^\s*[-•]\s+/.test(l)) { if (!inList) { out += "<ul>"; inList = true; } out += `<li>${l.replace(/^\s*[-•]\s+/, "")}</li>`; }
      else { if (inList) { out += "</ul>"; inList = false; } if (l.trim()) out += `<p>${l}</p>`; }
    }
    return out + (inList ? "</ul>" : "");
  }
  function bubble(role, text) { const d = document.createElement("div"); d.className = "msg msg--" + (role === "user" ? "me" : "bot"); d.innerHTML = role === "user" ? esc(text) : md(text); log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function chips(opts) {
    const d = document.createElement("div"); d.className = "qr";
    d.innerHTML = opts.slice(0, 4).map((o) => `<button type="button">${esc(o)}</button>`).join("");
    d.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { d.remove(); send(b.textContent); } });
    log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
  function bootChat() {
    msgs.forEach((m) => bubble(m.role, m.content));
    if (!msgs.length) {
      const h = history();
      bubble("bot", "¡Hola! Soy **BrasIA** ✨, la asistente de Pollo Brasil. ¿Te armo un pedido, te cuento las promos o te digo qué sucursal está abierta?");
      chips([...(h.length ? ["🍗 Lo de siempre"] : []), "¿Qué promo hay hoy?", "Quiero pedir", "¿Qué sucursales están abiertas?", "Algo sin carne"].slice(0, 4));
    }
  }
  const safeWa = (u) => typeof u === "string" && u.startsWith("https://wa.me/");
  const safeTrack = (u) => { try { const x = new URL(u, location.origin); return x.origin === location.origin && x.pathname === C.trackPath && /^[0-9a-f-]{36}$/i.test(x.searchParams.get("t") || ""); } catch { return false; } };
  function card(html, cls = "") { const d = document.createElement("div"); d.className = "card " + cls; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function cartCardHtml(c) {
    const ls = Object.entries(c || {}).filter(([id]) => CAT[id]).map(([id, q]) => ({ ...CAT[id], qty: q }));
    if (!ls.length) return "<h4>Tu pedido</h4><p style='margin:0'>Vacío por ahora.</p>";
    return `<h4>Tu pedido</h4>${ls.map((l) => `<div class="ln"><span>${l.qty}× ${esc(l.name)}</span><span>${money(l.price * l.qty)}</span></div>`).join("")}<div class="tot"><span>Total</span><span>${money(ls.reduce((s, l) => s + l.price * l.qty, 0))}</span></div>`;
  }
  async function send(text) {
    text = (text || "").trim(); if (!text || busy) return;
    if (text === "🍗 Lo de siempre") text = "🍗";
    busy = true; bubble("user", text); msgs.push({ role: "user", content: text });
    const wait = document.createElement("div"); wait.className = "msg msg--bot"; wait.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; log.appendChild(wait); log.scrollTop = log.scrollHeight;
    setMic("thinking");
    const st = aiState || { cart: {}, order: {}, stage: "browsing", history: [] };
    st.cart = { ...cart }; st.history = history().map((h) => ({ id: h.id, at: h.at, branch: h.branch, service: h.service, cart: h.cart, track: h.track }));
    let botEl = null, botText = "", cartCardEl = null;
    try {
      const r = await fetch("/api/brasia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: msgs.slice(-16), state: st, channel: voiceOn ? "voice" : "text" }) });
      if (!r.ok || !r.body) throw Object.assign(new Error("http"), { status: r.status });
      const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (!line) continue;
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (wait.isConnected) wait.remove();
          switch (ev.type) {
            case "text": if (!botEl) botEl = bubble("bot", ""); botText += ev.text; botEl.innerHTML = md(botText); log.scrollTop = log.scrollHeight; break;
            case "cart": setCart(ev.cart); if (cartCardEl) cartCardEl.innerHTML = cartCardHtml(ev.cart); else cartCardEl = card(cartCardHtml(ev.cart)); botEl = null; break;
            case "options": chips(ev.options || []); break;
            case "readback": card(`<h4>Revisá tu pedido</h4><div style="white-space:pre-wrap">${esc(ev.summary)}</div>`, "card--receipt"); chips(["Sí, confirmo", "Cambiar algo"]); botEl = null; break;
            case "location": { const c = card(`<button class="btn btn--sm" type="button">📍 Compartir mi ubicación</button>`); $("button", c).addEventListener("click", () => {
              if (!navigator.geolocation) return send("No puedo compartir ubicación");
              navigator.geolocation.getCurrentPosition((p) => { aiState = aiState || st; aiState.order = aiState.order || {}; aiState.order.location = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; store.set("pb_ai_state", aiState, sessionStorage); c.remove(); send("📍 Ubicación compartida"); }, () => send("No pude compartir la ubicación"));
            }); break; }
            case "order": if (safeWa(ev.url)) {
              const t = ev.track && safeTrack(ev.track) ? ev.track : null;
              card(`<h4>Pedido ${esc(ev.id || "")} listo ✅</h4><p style="margin:0">${esc(ev.branch || "")} · ${money(ev.total || 0)}</p><a class="btn btn--whatsapp btn--block" href="${esc(ev.url)}" target="_blank" rel="noopener">Enviar por WhatsApp a ${esc(ev.branch || "la sucursal")}</a>${t ? `<a class="btn btn--accent btn--block" href="${esc(t)}">📍 Seguir mi pedido</a>` : ""}`, "card--order");
              if (ev.entry) saveHistory(ev.entry); botEl = null;
            } break;
            case "track": if (ev.url && safeTrack(ev.url)) { card(`<a class="btn btn--accent btn--block" href="${esc(ev.url)}">📍 Seguir mi pedido ${esc(ev.code || "")}</a>`); botEl = null; } break;
            case "handoff": if (safeWa(ev.url)) { card(`<a class="btn btn--whatsapp btn--block" href="${esc(ev.url)}" target="_blank" rel="noopener">Hablar con una persona · ${esc(ev.to || "")}</a>`); botEl = null; } break;
            case "state": aiState = ev.state; store.set("pb_ai_state", aiState, sessionStorage); break;
            case "error": throw Object.assign(new Error("ai"), { kind: ev.kind });
          }
        }
      }
      if (wait.isConnected) wait.remove();
      if (botText) { msgs.push({ role: "assistant", content: botText }); speak(botText); } else setMic("idle");
      msgs = msgs.slice(-20); store.set("pb_ai_msgs", msgs, sessionStorage);
    } catch (err) {
      if (wait.isConnected) wait.remove(); msgs.pop();
      const s = err.status;
      const t = s === 429 ? "Uy, muchas preguntas seguidas 😅 Esperá un minuto y seguimos." :
        [503, 404, 501, 405].includes(s) || err.kind === "not_configured" ? "BrasIA se está preparando 🛠️ Mientras tanto podés armar tu pedido acá:" :
        "Se cortó la conexión 📶 Probá de nuevo, o armá tu pedido acá:";
      const d = bubble("bot", t); d.insertAdjacentHTML("beforeend", `<p style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn--sm" href="#menu" data-close-chat>Ver menú</a><a class="btn btn--sm btn--accent" href="#pedir" data-close-chat data-start>Pedir por WhatsApp</a></p>`);
      setMic("idle");
    } finally { busy = false; }
  }
  $("#chat-form").addEventListener("submit", (e) => { e.preventDefault(); const t = input.value; input.value = ""; send(t); });
  log.addEventListener("click", (e) => { if (e.target.closest("a[data-close-chat]")) closeChat(); });

  /* voice (Web Speech API) */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $("#mic"), vstatus = $("#vstatus"); let rec = null, voiceOn = false, wakeLock = null;
  function setMic(s) {
    mic.dataset.state = s;
    vstatus.textContent = { idle: "Tocá el micrófono y hablá", listening: "Escuchando…", thinking: "Pensando…", speaking: "Hablando… tocá para interrumpir" }[s] || "";
  }
  if (SR) {
    mic.hidden = false;
    mic.addEventListener("click", () => {
      if (mic.dataset.state === "speaking") { speechSynthesis.cancel(); }
      if (mic.dataset.state === "listening") { rec && rec.stop(); return; }
      listen();
    });
  } else { $(".chat__voice").style.display = "none"; }
  async function listen() {
    try { speechSynthesis.cancel(); } catch {}
    voiceOn = true; try { wakeLock = wakeLock || (navigator.wakeLock && await navigator.wakeLock.request("screen")); } catch {}
    rec = new SR(); rec.lang = C.locale; rec.interimResults = true; rec.maxAlternatives = 1;
    let final = "";
    rec.onresult = (e) => { let t = ""; for (const r of e.results) { t += r[0].transcript; if (r.isFinal) final = t; } input.value = t; };
    rec.onerror = (e) => { setMic("idle"); if (e.error === "not-allowed") vstatus.textContent = "Sin permiso de micrófono: escribí tu pedido 🙂"; };
    rec.onend = () => { if (final.trim()) { input.value = ""; send(final); } else if (mic.dataset.state === "listening") setMic("idle"); };
    setMic("listening"); try { rec.start(); } catch { setMic("idle"); }
  }
  function stopVoice() { try { rec && rec.abort(); speechSynthesis.cancel(); } catch {} voiceOn = false; if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } setMic("idle"); }
  function speak(text) {
    if (!voiceOn || !("speechSynthesis" in window)) { setMic("idle"); return; }
    const clean = text.replace(/https?:\/\/\S+/g, "").replace(/[*_#>`]/g, "").replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/Bs\.?\s?(\d+(?:[.,]\d+)?)/g, (_, n) => `${n} ${C.currencyWords}`).replace(/\s+/g, " ").trim();
    if (!clean) { setMic("idle"); return; }
    const u = new SpeechSynthesisUtterance(clean); u.lang = C.locale;
    const vs = speechSynthesis.getVoices(); u.voice = vs.find((v) => v.lang === C.locale) || vs.find((v) => /^es-(BO|PE|AR|MX|US|419)/.test(v.lang)) || vs.find((v) => v.lang.startsWith("es")) || null;
    u.onend = () => { setMic("idle"); if ($("#handsfree").checked && chat.classList.contains("open")) listen(); };
    setMic("speaking"); speechSynthesis.speak(u);
  }

  /* ---------------- boot ---------------- */
  renderNav(); renderTicker(); renderOffers(); renderWeekly(); renderMenu(); renderCombos(); renderReels(); renderStory(); renderFeed(); renderFooter();
  renderStatus(); renderCart(); funnelGo(1);
  wireRail("offers-rail"); wireRail("reels-rail"); wireVideos(); wireReveal(); onScroll(); playSlideVideo(); schedule();
  setInterval(renderStatus, 60000);
  window.addEventListener("resize", updateBars, { passive: true });
  window.POLLO_APP = { addToCart, openChat, openCart, scrollToEl, wireReveal };
})();
