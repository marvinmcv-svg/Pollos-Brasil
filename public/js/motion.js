/* Pollo Brasil · motion layer (GSAP + ScrollTrigger + Lenis). Progressive: the site works without it. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const loader = $("#loader");

  function hideLoader() { if (loader && !loader.hidden) { loader.hidden = true; document.dispatchEvent(new Event("pb:ready")); } }
  setTimeout(hideLoader, 3200); // safety net if a CDN is slow

  // Big marquee content (works with or without GSAP)
  const mq = $("#bigmarquee");
  if (mq) {
    const words = ["Pollo a la brasa", "Hecho al carbón", "Salsas sin mezquinar", "Santa Cruz", "Pollo Brasil"];
    const one = words.map((w) => `<span>${w}<i>✦</i></span>`).join("");
    mq.innerHTML = one + one + one;
  }

  if (!window.gsap || reduced) { hideLoader(); return; }
  const gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
  const ST = window.ScrollTrigger;

  /* ---------- Lenis smooth scroll ---------- */
  if (window.Lenis) {
    const lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1 });
    window.__lenis = lenis;
    if (ST) lenis.on("scroll", ST.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  /* ---------- preloader ---------- */
  if (loader) {
    const tl = gsap.timeline({ onComplete: hideLoader });
    tl.from(".loader__logo", { scale: 0, rotate: -180, duration: .7, ease: "back.out(1.8)" })
      .from(".loader__word span", { yPercent: 110, duration: .6, stagger: .08, ease: "power3.out" }, "-=.35")
      .to(".loader__bar i", { width: "100%", duration: .7, ease: "power2.inOut" }, "-=.3")
      .to(loader, { clipPath: "circle(0% at 50% 50%)", duration: .8, ease: "power3.inOut" })
      .from(".slide.is-active .slide__title", { y: 60, opacity: 0, duration: .8, ease: "power3.out" }, "-=.35");
    loader.style.clipPath = "circle(150% at 50% 50%)";
  }

  /* ---------- cursor ---------- */
  const cursor = $("#cursor");
  if (cursor && fine) {
    const xTo = gsap.quickTo(cursor, "x", { duration: .35, ease: "power3" });
    const yTo = gsap.quickTo(cursor, "y", { duration: .35, ease: "power3" });
    window.addEventListener("mousemove", (e) => { xTo(e.clientX); yTo(e.clientY); }, { passive: true });
    document.addEventListener("mouseover", (e) => cursor.classList.toggle("big", !!e.target.closest("a, button, [data-tilt]")));
  }

  /* ---------- magnetic buttons ---------- */
  if (fine) {
    $$(".btn--lg, .roundbtn, .plus").forEach((b) => {
      const xTo = gsap.quickTo(b, "x", { duration: .4, ease: "power3" }), yTo = gsap.quickTo(b, "y", { duration: .4, ease: "power3" });
      b.addEventListener("mousemove", (e) => { const r = b.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * .25); yTo((e.clientY - r.top - r.height / 2) * .35); });
      b.addEventListener("mouseleave", () => { xTo(0); yTo(0); });
    });
  }

  /* ---------- hero: mouse parallax on the media ---------- */
  const hero = $(".hero");
  if (hero && fine) {
    hero.addEventListener("mousemove", (e) => {
      const r = hero.getBoundingClientRect(); const nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
      gsap.to(".slide.is-active .slide__media > *:first-child", { x: nx * 26, y: ny * 18, rotateY: nx * 8, rotateX: -ny * 6, duration: .8, ease: "power3.out", transformPerspective: 900 });
      gsap.to(".slide.is-active .blob, .slide.is-active .sticker", { x: nx * -30, y: ny * -24, duration: .9, ease: "power3.out" });
    });
  }
  // Hero scroll-out: content drifts and fades as you scroll past
  if (ST && hero) {
    gsap.to(".slides", { yPercent: 14, opacity: .35, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
  }

  if (!ST) return;

  /* ---------- manifesto: pin + word-by-word ember reveal + expanding video ---------- */
  const split = $("[data-split]");
  if (split) {
    const walk = (node) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((p) => { if (!p) return; if (/^\s+$/.test(p)) frag.appendChild(document.createTextNode(p)); else { const s = document.createElement("span"); s.className = "w"; s.textContent = p; frag.appendChild(s); } });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(split);
    const pin = $(".manifesto__pin");
    const tl = gsap.timeline({ scrollTrigger: { trigger: pin, start: "top top", end: "+=140%", scrub: .6, pin: true, anticipatePin: 1 } });
    tl.to(".manifesto__video", { clipPath: "inset(0% 0% 0% 0% round 0px)", ease: "none", duration: 1 }, 0)
      .to(split.querySelectorAll(".w"), { opacity: 1, stagger: .06, ease: "none", duration: .25 }, 0.05)
      .from(".manifesto__sub", { opacity: 0, y: 30, duration: .3 }, .75);
  }

  /* ---------- big marquee driven by scroll + velocity skew ---------- */
  if (mq) {
    gsap.to(mq, { xPercent: -33.333, ease: "none", scrollTrigger: { trigger: ".bigmarquee", start: "top bottom", end: "bottom top", scrub: .4 } });
    const skewTo = gsap.quickTo(mq, "skewX", { duration: .5, ease: "power3" });
    ST.create({ trigger: ".bigmarquee", start: "top bottom", end: "bottom top", onUpdate: (s) => skewTo(Math.max(-12, Math.min(12, s.getVelocity() / -260))) });
  }

  /* ---------- section headings: lines rise with a little rotation ---------- */
  $$(".sec-head .display").forEach((h) => {
    gsap.from(h, { y: 70, rotate: 2, opacity: 0, duration: 1.1, ease: "power4.out", scrollTrigger: { trigger: h, start: "top 88%" } });
  });

  /* ---------- parallax images ---------- */
  $$(".wcard__art img, .ccard__img img, .story__video").forEach((el) => {
    gsap.fromTo(el, { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: { trigger: el.parentElement, start: "top bottom", end: "bottom top", scrub: true } });
  });

  /* ---------- staggered grids ---------- */
  [["#branches", ".bcard"], ["#feed", "a"], ["#reels-rail", ".reel"], ["#offers-rail", ".offer"], ["#featured", ".feat"]].forEach(([wrap, item]) => {
    const w = $(wrap); if (!w) return;
    const els = $$(item, w); if (!els.length) return;
    // GSAP owns these: drop the CSS reveal (its opacity:0 + transition would fight the tween) and animate to explicit end values.
    els.forEach((e) => { e.classList.remove("reveal"); e.classList.add("is-in"); });
    gsap.fromTo(els, { y: 60, opacity: 0, rotate: () => gsap.utils.random(-3, 3) },
      { y: 0, opacity: 1, rotate: 0, duration: .9, stagger: .08, ease: "power3.out", clearProps: "transform,opacity", scrollTrigger: { trigger: w, start: "top 85%", once: true } });
  });

  /* ---------- price counters ---------- */
  $$(".wcard__price, .ccard__price").forEach((el) => {
    const node = Array.from(el.childNodes).find((n) => n.nodeType === 3 && /\d/.test(n.textContent)); if (!node) return;
    const target = parseFloat(node.textContent); const o = { v: 0 };
    ST.create({ trigger: el, start: "top 90%", once: true, onEnter: () => gsap.to(o, { v: target, duration: 1.2, ease: "power2.out", onUpdate: () => (node.textContent = Math.round(o.v)) }) });
    node.textContent = "0";
  });

  /* ---------- 3D tilt cards ---------- */
  if (fine) {
    $$("[data-tilt], .wcard, .ccard").forEach((c) => {
      c.addEventListener("mousemove", (e) => { const r = c.getBoundingClientRect(); const nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
        gsap.to(c, { rotateY: nx * 7, rotateX: -ny * 7, transformPerspective: 900, duration: .5, ease: "power2.out" }); });
      c.addEventListener("mouseleave", () => gsap.to(c, { rotateY: 0, rotateX: 0, duration: .7, ease: "elastic.out(1,.5)" }));
    });
  }

  /* ---------- footer sign-off: letters bounce in ---------- */
  const sign = $(".ftr__sign");
  if (sign) {
    sign.innerHTML = sign.textContent.split("").map((ch) => (ch === " " ? " " : `<span style="display:inline-block">${ch}</span>`)).join("");
    gsap.from($$("span", sign), { yPercent: 120, rotate: () => gsap.utils.random(-25, 25), opacity: 0, duration: .9, stagger: .025, ease: "back.out(2)", scrollTrigger: { trigger: sign, start: "top 90%" } });
  }

  window.addEventListener("load", () => ST.refresh());
})();
