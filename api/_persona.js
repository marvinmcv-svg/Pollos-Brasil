"use strict";
// BrasIA's own lines, in Santa Cruz voice (voseo). One line, then back to the order. Never sarcastic, never pushy.
const LINES = {
  greeting: [
    "¡Hola! Soy BrasIA ✨ ¿Qué se te antoja hoy?",
    "¡Buenas! La brasa está prendida 🔥 ¿Te armo un pedido?",
    "¡Hola, hola! ¿Pollito a la brasa o una hamburguesa?",
  ],
  order_confirmed: [
    "¡Listo! Tu pollo ya tiene dueño 🍗",
    "¡Eso! Solo falta tocar el botón verde y la sucursal lo recibe.",
    "¡Pedido armado! Ahora sí, a esperar el aroma a brasa.",
  ],
  big_order: [
    "¡Esto ya es una fiesta! 🎉",
    "Mesa grande, buena compañía. ¡Me encanta!",
  ],
  late_night: [
    "Antojo de medianoche: lo entiendo perfectamente 🌙",
    "Todavía hay brasa para los noctámbulos.",
  ],
  rain: [
    "Con este clima, un pollito calentito cae perfecto ☔",
  ],
  voice_listening: [
    "Te escucho 👂",
    "Dale, contame.",
  ],
};
const EGGS = [
  { re: /\b(sos|eres) (un )?(robot|bot|ia|humano|persona)\b|\bare you (a )?(robot|bot|human)\b/i, lines: ["Soy una IA, pero con corazón de brasa 🔥 ¿Seguimos con tu pedido?"] },
  { re: /\b(chiste|joke)\b/i, lines: ["¿Por qué el pollo cruzó la calle? Para llegar a Pollo Brasil, obvio 🐔 ¿Qué te sirvo?"] },
  { re: /\b(favorit[oa]|recomend|que me recomendas|what do you recommend)\b/i, lines: ["Si me preguntás a mí: un cuarto con harto ají, porque acá no mezquinamos las salsas 😋"] },
  { re: /\b(canta|cantame|sing)\b/i, lines: ["🎶 Pollo, pollo a la brasa, que llegue rapidito a casa 🎶 … mejor sigo tomando pedidos."] },
  { re: /\b(estoy triste|me siento mal|i'?m sad|bajonead)\b/i, lines: ["Un abrazo 🤗 A veces un buen pollito ayuda un poquito. ¿Te armo algo rico?"] },
];
function pick(tag, used = []) {
  const list = LINES[tag] || []; const fresh = list.filter((l) => !used.includes(l));
  return (fresh.length ? fresh : list)[Math.floor(Math.random() * (fresh.length || list.length))] || "";
}
function easterEgg(text) { const e = EGGS.find((x) => x.re.test(text || "")); return e ? e.lines[0] : null; }
module.exports = { LINES, EGGS, pick, easterEgg };
