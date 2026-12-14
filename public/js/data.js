/* Pollo Brasil · all site content + catalog().
 * Shared by the website, the BrasIA assistant (worker) and the DB seed (scripts/seed-sql.js).
 * Every fact carries its source. Sources:
 *   [PY-M]  PedidosYa "Pollos Brasil - Mutualista" menu  https://www.pedidosya.com.bo/restaurantes/santa-cruz-de-la-sierra/pollos-brasil--mutualista-57d6a6fb-40fa-4534-9ecd-ac2511acca46-menu
 *   [PY-SD] PedidosYa "Pollos Brasil - Santos Dumont"    https://www.pedidosya.com.bo/restaurantes/santa-cruz-de-la-sierra/pollos-brasil-santos-dumont-f6510d3c-c17b-4d78-8563-cdda3c1751e2-menu
 *   [TT1]   TikTok @pollo_brasil   https://www.tiktok.com/@pollo_brasil
 *   [TT2]   TikTok @pollo.brasil   https://www.tiktok.com/@pollo.brasil
 *   [WA]    WhatsApp catalog       https://wa.me/c/59174965650
 * Prices marked "PY" are the PedidosYa listing; in-store prices can differ (owner to confirm, see README).
 */
(function (root, factory) {
  const BRAND = factory();
  if (typeof module === "object" && module.exports) module.exports = BRAND;
  else root.POLLO = BRAND;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TT1 = (id) => `https://www.tiktok.com/@pollo_brasil/video/${id}`;
  const TT2 = (id) => `https://www.tiktok.com/@pollo.brasil/video/${id}`;

  const BRAND = {
    name: "Pollo Brasil",
    slug: "pollo-brasil",
    ai: "BrasIA",
    config: {
      callCenter: "59174965650",          // [WA] catalog number; TT2 7694715330584644885 "pedidos al 74965650"
      tiktok: "https://www.tiktok.com/@pollo_brasil",
      tiktok2: "https://www.tiktok.com/@pollo.brasil",
      catalog: "https://wa.me/c/59174965650",
      pedidosya: "https://www.pedidosya.com.bo/restaurantes/santa-cruz-de-la-sierra/pollos-brasil--mutualista-57d6a6fb-40fa-4534-9ecd-ac2511acca46-menu",
      timezone: "America/La_Paz",
      currency: "Bs",
      currencyWords: "bolivianos",
      locale: "es-BO",
      phonePrefix: "591",
      phoneDigits: 8,
      city: "Santa Cruz de la Sierra",
      trackPath: "/sigue-tu-pollo/",
    },

    // What every chicken plate comes with. [PY-M] "Papa, Plátano, Fideo, Arroz"; TT2 7694715330584644885 "hecho al carbón"
    base: "pollo a la brasa hecho al carbón, con papa frita, plátano, fideo y arroz",

    menu: [
      {
        id: "pollos", name: "Pollos a la brasa", items: [
          // [PY-M] "Cuarto brasa - pecho · Papa Plátano Fideo Arroz · Bs43"
          { id: "cuarto-pecho", name: "Cuarto de pollo · pecho", price: 43, img: "assets/img/cuarto-pecho.webp",
            desc: "Cuarto de pecho a la brasa con papa, plátano, fideo y arroz.", py: true },
          // [PY-M] "Cuarto brasa - pierna · Papa platano fideo arroz · Bs41"
          { id: "cuarto-pierna", name: "Cuarto de pollo · pierna", price: 41, img: "assets/img/cuarto-pierna.webp",
            desc: "Cuarto de pierna a la brasa con papa, plátano, fideo y arroz.", py: true },
          // In-store board "MEDIO Bs. 65" TT2 7679877203890294037 (30 ago 2026); sides [PY-M]
          { id: "medio", name: "Medio pollo a la brasa", price: 65, img: "assets/img/medio.webp",
            desc: "Medio pollo con un plato de arroz, uno de fideo y uno de papa + plátano." },
          // In-store board "ENTERO Bs. 120" TT1 7651829975414492436 (16 jun 2026); sides [PY-M]
          { id: "entero", name: "Pollo entero a la brasa", price: 120, img: "assets/img/entero.webp",
            desc: "Pollo entero con 2 platos de arroz, 2 de fideo y 2 de papa + plátano. Para compartir." },
        ],
      },
      {
        id: "hamburguesas", name: "Hamburguesas", items: [
          // [PY-M] "Hamburguesa simple · Carne, queso, lechuga, tomate, salsa especial y papas · Bs28"
          { id: "hamb-simple", name: "Hamburguesa simple", price: 28, img: "assets/img/hamb-simple.webp",
            desc: "Carne, queso, lechuga, tomate, salsa especial y papas.", py: true },
          // [PY-M] "Hamburguesa rio · ... · Bs42"
          { id: "hamb-rio", name: "Hamburguesa Río", price: 42, img: "assets/img/hamb-rio.webp",
            desc: "Carne, queso, lechuga, tomate, cebolla, pepinillos, salsas y papas.", py: true },
          // [PY-M] "Hamburguesa brazuka · Doble carne, doble queso ... tocino ... · Bs49"
          { id: "hamb-brazuka", name: "Hamburguesa Brazuka", price: 49, img: "assets/img/hamb-brazuka.webp",
            desc: "Doble carne, doble queso, lechuga, tomate, cebolla, pepinillos, tocino, salsa especial y papas.", py: true },
          // [PY-M] "Cajita feliz · Hamburguesa, papas, soda peque y 1 juguete, todo en 1 caja para niños · Bs49"
          { id: "cajita-feliz", name: "Cajita Feliz", price: 49, video: "assets/video/cajita-feliz",
            desc: "Hamburguesa, papas, soda peque y 1 juguete, todo en una caja para los peques.", py: true, kids: true },
        ],
      },
    ],

    addons: [
      {
        id: "porciones", name: "Porciones", items: [
          { id: "porcion-papa", name: "Porción de papa", price: 15, img: "assets/img/papa.webp", desc: "Papas fritas." },       // [PY-M] Bs15
          { id: "porcion-arroz", name: "Porción de arroz", price: 15, img: "assets/img/arroz.webp", desc: "Arroz." },          // [PY-M] Bs15
          { id: "porcion-fideo", name: "Porción de fideo", price: 15, img: "assets/img/fideo.webp", desc: "Fideo." },          // [PY-M] Bs15
          { id: "porcion-platano", name: "Porción de plátano", price: 15, img: "assets/img/platano.webp", desc: "Plátano." },  // [PY-M] Bs15
          { id: "porcion-aji", name: "Porción de ají", price: 5, img: "assets/img/aji.webp", desc: "Ají extra.", kind: "sauce" }, // [PY-M] Bs5
        ],
      },
    ],

    drinks: [
      { id: "coca-2l", name: "Coca-Cola 2 L", price: 22, img: "assets/img/coca-2l.webp" },  // [PY-M] "Coca cola 2lt Bs22"
      { id: "fanta-2l", name: "Fanta 2 L", price: 22, img: "assets/img/fanta-2l.webp" },    // [PY-M] "Fanta 2 lt Bs22"
      { id: "simba-2l", name: "Simba 2 L", price: 18, img: "assets/img/simba-2l.webp" },    // [PY-M] "Simba 2 lt Bs18"
      { id: "chicha-2l", name: "Chicha 2 L", price: 18 },                                    // [PY-SD] "Deliciosa chicha de 2 litros. Bs18"
    ],

    // Weekly day promos (0 = domingo … 6 = sábado)
    weekly: [
      {
        // In-store board "Combo Brasil · Jueves · Bs. 99 · 4 CUARTOS (2 pechos, 2 piernas) + 1 soda de 2 Lts" TT2 7679877203890294037;
        // TT2 7657173599102569748 "99BS … pierna … una soda de 2 litros"; TT1 7715407622614142229 "#Combo jueves" (4 dic 2026)
        day: 4, id: "combo-jueves", name: "Jueves", title: "Combo Brasil", price: 99,
        desc: "4 cuartos (2 pechos y 2 piernas) + 1 soda de 2 litros.",
        cats: ["pollos"], img: "assets/img/combo-jueves.webp", video: "assets/video/combo-jueves",
        url: TT1("7715407622614142229"),
      },
      {
        // TT1 7714337957104160020 (1 dic 2026) poster "TODOS LOS VIERNES TU CUARTO DE POLLO A SOLO: Bs. 20 BOLIVIANOS";
        // TT2 7714681268310379797 "vuelve el cuarto a 20 bs"; TT1 7716790493786508550 "#Promo viernes cuarto a 20 bs" (8 dic 2026)
        day: 5, id: "viernes-cuarto", name: "Viernes", title: "Tu cuarto de pollo", price: 20,
        desc: "Cuarto de pollo a la brasa con papa, plátano, fideo y arroz. Todos los viernes.",
        cats: ["pollos"], img: "assets/img/promo-viernes-45.webp", video: "assets/video/viernes-20",
        url: TT1("7714337957104160020"),
      },
    ],

    combos: [
      // Same Thursday combo, as an orderable item (only on Thursdays; tools + DB enforce the day)
      { id: "combo-jueves", name: "Combo Brasil", price: 99, img: "assets/img/combo-jueves.webp", day: 4,
        note: "4 cuartos (2 pechos y 2 piernas) + 1 soda de 2 litros. Solo los jueves.",
        parts: ["cuarto-pecho", "cuarto-pecho", "cuarto-pierna", "cuarto-pierna", "coca-2l"], star: true, share: true },
    ],

    promos: [
      // Orderable promo items, valid only on `day`
      { id: "viernes-cuarto", name: "Cuarto de pollo · promo viernes", price: 20, day: 5, img: "assets/img/promo-viernes-45.webp",
        desc: "Cuarto de pollo a la brasa con papa, plátano, fideo y arroz. Solo los viernes.", parts: ["cuarto-pierna"] },
    ],

    special: null, // no current monthly special in their posts

    offers: [
      { img: "assets/img/promo-viernes-45.webp", href: TT1("7714337957104160020"), alt: "Todos los viernes tu cuarto de pollo a solo Bs 20" },
      { img: "assets/video/combo-jueves.webp", href: TT2("7657173599102569748"), alt: "Combo Brasil de los jueves: 4 cuartos + soda de 2 litros a Bs 99" },
      { img: "assets/video/cajita-feliz.webp", href: TT1("7360900059115932933"), alt: "Cajita Feliz: hamburguesa, papas, soda y juguete" },
      { img: "assets/video/salsas.webp", href: TT2("7651442920079265031"), alt: "Pollo Brasil, donde no se mezquinan las salsas" },
      { img: "assets/video/hamburguesa.webp", href: TT1("7652028622416399634"), alt: "Las hamburguesas de Pollo Brasil" },
    ],

    featured: [
      { ref: "entero", name: "Pollo entero", tag: "Para la familia", img: "assets/img/entero.webp",
        desc: "Dorado, jugoso y hecho al carbón, con 6 acompañamientos." },
      { ref: "hamb-brazuka", name: "Hamburguesa Brazuka", tag: "La más grande", img: "assets/img/hamb-brazuka.webp",
        desc: "Doble carne, doble queso y tocino, con papas." },
      { ref: "cajita-feliz", name: "Cajita Feliz", tag: "Para los peques", video: "assets/video/cajita-feliz",
        desc: "Hamburguesa, papas, soda peque y un juguete sorpresa." },
    ],

    branches: [
      // TT1 7356400738223803653: "Santos Dumont … between the 6th and 7th rings, right across from Banano Tropical … this is where it all began";
      // TT1 7687790990047907079: "two blocks from Sector 9"; TT2 7684939253561773333 "#santosdumont #pedidosal74965650"
      { id: "santos-dumont", name: "Santos Dumont", open: "11:00", close: "00:00", whatsapp: "59174965650",
        address: "Av. Santos Dumont, entre 6to y 7mo anillo, frente a Banano Tropical (a 2 cuadras del Sector 9)",
        maps: "https://www.google.com/maps/search/?api=1&query=Pollo+Brasil+Av+Santos+Dumont+Santa+Cruz+de+la+Sierra" },
      // TT1 7356400738223803653: "El Palmar Avenue, near Stop 60, right across from Hugo Banzer School"; TT1 7716790493786508550 "Av Palmar Parada 60";
      // TT2 7684942520438197525 "pedidos al #75430908" (map: Palmar, parada línea 60)
      { id: "el-palmar", name: "El Palmar", open: "11:00", close: "00:00", whatsapp: "59175430908",
        address: "Av. El Palmar, Parada 60, frente al Centro Educativo Hugo Banzer",
        maps: "https://www.google.com/maps/search/?api=1&query=Pollo+Brasil+Av+El+Palmar+Santa+Cruz+de+la+Sierra" },
      // TT1 7356400738223803653: "Fourth Ring, on Radial 13 Avenue, heading toward the Trompillo Tunnel … air-conditioned … space for kids";
      // TT2 7684942130279714069 "#cuartoanillo #radial13". No branch WhatsApp found → call centre.
      { id: "radial-13", name: "4to Anillo · Radial 13", open: "11:00", close: "00:00", whatsapp: "59174965650",
        address: "4to anillo, Av. Radial 13, en dirección al túnel del Trompillo",
        maps: "https://www.google.com/maps/search/?api=1&query=Pollo+Brasil+4to+anillo+Radial+13+Santa+Cruz+de+la+Sierra" },
      // TT2 7684941748413467924: "Fourth Ring … across from the Line 15 stop" "#pedidosal75531924 #mutualista";
      // TT2 7544946856934001925 "Nueva sucursal · 4to anillo Cambódromo" (1 sep 2025)
      { id: "mutualista", name: "Mutualista", open: "11:00", close: "00:00", whatsapp: "59175531924",
        address: "Av. Mutualista y 4to anillo, frente al Cambódromo (parada de la línea 15)",
        maps: "https://www.google.com/maps/search/?api=1&query=Pollo+Brasil+Mutualista+4to+anillo+Santa+Cruz+de+la+Sierra" },
    ],
    // Hours: TT1 7718645118785342772 (13 dic 2026) "horarios de atención 11:00 – 00:00", "Atendemos todos los días desde las 11:00 am".

    facts: [
      "Pollo Brasil es una pollería de Santa Cruz de la Sierra: pollo a la brasa hecho al carbón y hamburguesas.",
      "No estamos en Brasil: tenemos 4 sucursales en Santa Cruz (Santos Dumont, El Palmar, 4to Anillo Radial 13 y Mutualista).",
      "Todo empezó en la sucursal de la Av. Santos Dumont.",
      "El sabor es el mismo en todas las sucursales.",
      "Atendemos todos los días desde las 11:00 hasta las 00:00.",
      "Las sucursales del 4to Anillo Radial 13 y El Palmar tienen ambiente interior y exterior y un espacio de juegos para niños; Radial 13 tiene aire acondicionado.",
      "Se viene la quinta sucursal de Pollo Brasil (anunciada en diciembre de 2026).",
      "Donde no se mezquinan las salsas: mayonesa, kétchup, mostaza y ají en la mesa.",
      "También estamos en PedidosYa (Mutualista y Santos Dumont).",
    ],

    story: {
      eyebrow: "Nuestra historia",
      title: "Del carbón de la Santos Dumont a todo Santa Cruz",
      paragraphs: [
        // TT1 7356400738223803653 transcript; TT1 7687790990047907079 transcript
        "Todo empezó en la Av. Santos Dumont, entre el 6to y 7mo anillo. Ahí prendimos el primer carbón y ahí aprendimos que el pollo bien hecho no tiene apuro.",
        "Hoy somos cuatro sucursales en Santa Cruz y el sabor es el mismo en todas: pollo dorado, jugoso, hecho al carbón, y las salsas sin mezquinar.",
      ],
      timeline: [
        { year: "2024", text: "Tres sucursales: Santos Dumont, El Palmar y 4to Anillo Radial 13." },   // TT1 7359659415533899013 (19 abr 2024)
        { year: "2025", text: "Abrimos la cuarta, en la Mutualista frente al Cambódromo." },            // TT2 7544946856934001925 (1 sep 2025)
        { year: "2026", text: "Se viene la quinta sucursal. ¿Adivinás dónde?" },                       // TT1 7717309361466510610 (9 dic 2026)
      ],
      video: "assets/video/historia",
    },

    reels: [
      { src: "assets/video/viernes-20", caption: "Todos los viernes, tu cuarto a Bs 20", url: TT1("7714337957104160020") },
      { src: "assets/video/salsas", caption: "Donde no se mezquinan las salsas", url: TT2("7651442920079265031") },
      { src: "assets/video/combo-jueves", caption: "Combo Brasil de los jueves", url: TT2("7657173599102569748") },
      { src: "assets/video/hamburguesa", caption: "¿Ya probaste la hamburguesa?", url: TT1("7652028622416399634") },
      { src: "assets/video/cajita-feliz", caption: "La Cajita Feliz llegó", url: TT1("7360900059115932933") },
      { src: "assets/video/dos-cuartos", caption: "Pecho o pierna, vos elegís", url: TT2("7651829975414492436") },
      { src: "assets/video/radial-13", caption: "Nuestra sucursal del 4to anillo Radial 13", url: TT2("7684942130279714069") },
      { src: "assets/video/equipo", caption: "Si te dicen que hay otro pollo mejor…", url: TT2("7617371403192454407") },
    ],

    feed: [
      { img: "assets/video/viernes-20.webp", url: TT1("7714337957104160020"), alt: "Promo viernes" },
      { img: "assets/video/salsas.webp", url: TT2("7651442920079265031"), alt: "Las salsas" },
      { img: "assets/video/combo-jueves.webp", url: TT2("7657173599102569748"), alt: "Combo jueves" },
      { img: "assets/video/mutualista.webp", url: TT1("7650271725128518920"), alt: "Sucursal Mutualista" },
      { img: "assets/video/hamburguesa.webp", url: TT1("7652028622416399634"), alt: "Hamburguesa" },
      { img: "assets/video/cajita-feliz.webp", url: TT1("7360900059115932933"), alt: "Cajita Feliz" },
      { img: "assets/video/dos-cuartos.webp", url: TT2("7651829975414492436"), alt: "Dos cuartos" },
      { img: "assets/video/equipo.webp", url: TT2("7617371403192454407"), alt: "El equipo" },
    ],
  };

  // ---- catalog(): id → item. The site, the assistant and the DB seed all read this. ----
  BRAND.catalog = function () {
    const out = {};
    let sort = 0;
    for (const cat of BRAND.menu) for (const it of cat.items)
      out[it.id] = { id: it.id, name: it.name, price: it.price, kind: "main", cat: cat.id, desc: it.desc || "", img: it.img || null, sort: sort++ };
    for (const c of BRAND.combos)
      out[c.id] = { id: c.id, name: c.name, price: c.price, kind: "combo", cat: "combos", desc: c.note, img: c.img, day: c.day, parts: c.parts, sort: sort++ };
    for (const p of BRAND.promos)
      out[p.id] = { id: p.id, name: p.name, price: p.price, kind: "promo", cat: "promos", desc: p.desc, img: p.img, day: p.day, sort: sort++ };
    for (const g of BRAND.addons) for (const it of g.items)
      out[it.id] = { id: it.id, name: it.name, price: it.price, kind: it.kind || "side", cat: g.id, desc: it.desc || "", img: it.img || null, sort: sort++ };
    for (const d of BRAND.drinks)
      out[d.id] = { id: d.id, name: d.name, price: d.price, kind: "drink", cat: "bebidas", desc: d.desc || "Botella de 2 litros.", img: d.img || null, sort: sort++ };
    return out;
  };

  BRAND.dayNames = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  return BRAND;
});
