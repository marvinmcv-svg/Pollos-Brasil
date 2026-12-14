"use strict";
/*
 * POST /api/brasia — BrasIA agent loop. Streams NDJSON events (text, cart, options, readback, location, order, track, handoff, state, error).
 * Provider: BRASIA_PROVIDER forces one; else NVIDIA if NVIDIA_API_KEY, else Anthropic if ANTHROPIC_API_KEY; none → 503 not_configured.
 */
const T = require("./_tools.js");
const P = require("./_prompt.js");
const persona = require("./_persona.js");
const { backend: makeBackend, configured: backendConfigured } = require("./_backend.js");

const MAX_ROUNDS = 6, MAX_MSGS = 16, MAX_CHARS = 1200, RATE = 15;
const hits = new Map(); // best-effort, per isolate
function rateLimited(ip, now = Date.now()) {
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000); arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return arr.length > RATE;
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function pickProvider(env) {
  const forced = String(env.BRASIA_PROVIDER || "").toLowerCase();
  if (forced === "nvidia" && env.NVIDIA_API_KEY) return "nvidia";
  if (forced === "anthropic" && env.ANTHROPIC_API_KEY) return "anthropic";
  if (forced) return null;
  if (env.NVIDIA_API_KEY) return "nvidia";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}
function cleanMessages(list) {
  const out = (Array.isArray(list) ? list : []).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MSGS).map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (out.length && out[0].role !== "user") out.shift();
  // merge consecutive same-role messages (providers want alternation)
  const merged = [];
  for (const m of out) { const last = merged[merged.length - 1]; if (last && last.role === m.role) last.content += "\n" + m.content; else merged.push({ ...m }); }
  return merged;
}

/* ---------- providers: each runs one model round and returns { text, calls:[{id,name,args}], stop, push(results) } ---------- */
function anthropicRunner(env, channel, deps) {
  const Anthropic = deps.Anthropic || require("@anthropic-ai/sdk").default || require("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
  const voice = channel === "voice";
  const model = voice ? env.BRASIA_VOICE_MODEL || "claude-haiku-5-5" : env.BRASIA_MODEL || "claude-sonnet-5-5";
  let convo = null;
  return {
    async round({ messages, live, onText }) {
      if (!convo) convo = messages.map((m) => ({ role: m.role, content: m.content }));
      const params = {
        model, max_tokens: 16000,
        system: [{ type: "text", text: P.STATIC, cache_control: { type: "ephemeral" } }, { type: "text", text: live }],
        tools: T.TOOLS, messages: convo, output_config: { effort: "low" },
      };
      // Server-side refusal fallback for the Sonnet line (routes by category; no model list to maintain).
      const useFallback = /^claude-sonnet-5-5/.test(model);
      const stream = useFallback
        ? client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : client.messages.stream(params);
      for await (const ev of stream) if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") onText(ev.delta.text);
      const msg = await stream.finalMessage();
      convo.push({ role: "assistant", content: msg.content });
      const calls = msg.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, args: b.input }));
      return { calls, stop: msg.stop_reason };
    },
    pushResults(results) {
      convo.push({ role: "user", content: results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: JSON.stringify(r.result), ...(r.result && r.result.error ? { is_error: true } : {}) })) });
    },
  };
}
function nvidiaRunner(env, channel, deps) {
  const OpenAI = deps.OpenAI || require("openai").default || require("openai");
  const client = new OpenAI({ apiKey: env.NVIDIA_API_KEY, baseURL: "https://integrate.api.nvidia.com/v1", maxRetries: 1 });
  const model = env.BRASIA_NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b";
  let convo = null;
  return {
    async round({ messages, live, onText }) {
      if (!convo) convo = messages.map((m) => ({ role: m.role, content: m.content }));
      const stream = await client.chat.completions.create({
        model, stream: true, temperature: 0.4, max_tokens: channel === "voice" ? 400 : 900,
        messages: [{ role: "system", content: P.STATIC + "\n\n" + live }, ...convo], tools: T.openaiTools(), tool_choice: "auto",
      });
      let text = ""; const acc = []; let stop = null;
      for await (const chunk of stream) {
        const ch = chunk.choices && chunk.choices[0]; if (!ch) continue;
        const d = ch.delta || {};
        if (d.content) { text += d.content; onText(d.content); }
        for (const tc of d.tool_calls || []) {
          const i = tc.index ?? 0; acc[i] = acc[i] || { id: "", name: "", args: "" };
          if (tc.id) acc[i].id = tc.id;
          if (tc.function && tc.function.name) acc[i].name += tc.function.name;
          if (tc.function && tc.function.arguments) acc[i].args += tc.function.arguments;
        }
        if (ch.finish_reason) stop = ch.finish_reason;
      }
      const calls = acc.filter(Boolean).map((c, i) => { let a = {}; try { a = c.args ? JSON.parse(c.args) : {}; } catch { a = { __invalid: true }; } return { id: c.id || `call_${i}`, name: c.name, args: a }; });
      convo.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
      return { calls, stop };
    },
    pushResults(results) { for (const r of results) convo.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.result) }); },
  };
}

/* ---------- main handler ---------- */
async function handle(request, env = {}, deps = {}) {
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  const provider = deps.provider || pickProvider(env);
  if (!provider) return json(503, { error: "not_configured" });
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "anon";
  if (!deps.noRateLimit && rateLimited(ip)) return json(429, { error: "rate_limited" });
  let body; try { body = await request.json(); } catch { return json(400, { error: "bad_json" }); }
  const messages = cleanMessages(body.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") return json(400, { error: "no_message" });
  const channel = body.channel === "voice" ? "voice" : "text";
  const now = deps.now || new Date();
  const site = new URL(request.url).origin;
  const state = T.sanitizeState(body.state);
  const lastUser = messages[messages.length - 1].content;

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter(); const enc = new TextEncoder();
  const emit = (ev) => writer.write(enc.encode(JSON.stringify(ev) + "\n")).catch(() => {});

  const run = async () => {
    const ctx = { state, now, site, events: [], confirmed: false, tokenAtStart: state.stage === "awaiting_confirmation" ? state.token : null,
      backend: deps.backend !== undefined ? deps.backend : backendConfigured ? makeBackend(deps.fetch) : null };
    const flush = () => { for (const e of ctx.events.splice(0)) emit(e); };
    const extra = { channel };
    try {
      // Guard 1: a clear "yes" to the read-back places the order on the server, before the model speaks.
      if (ctx.tokenAtStart && T.isYes(lastUser)) {
        ctx.confirmed = true;
        const r = await T.runTool("place_order", { token: ctx.tokenAtStart }, ctx);
        flush();
        if (r.ok) { extra.placedNow = true; extra.persona = persona.pick("order_confirmed"); }
        else extra.placeError = r.reason || r.error;
      } else {
        const egg = persona.easterEgg(lastUser);
        if (egg) extra.persona = egg;
        else if (messages.length === 1) extra.persona = persona.pick("greeting");
        else if (T.cartTotal(state.cart) >= 300) extra.persona = persona.pick("big_order");
        else if (T.local(now).min < 60 || T.local(now).min >= 1380) extra.persona = persona.pick("late_night");
      }
      ctx.confirmed = !!(ctx.tokenAtStart && T.isYes(lastUser));
      const runner = deps.runner || (provider === "nvidia" ? nvidiaRunner(env, channel, deps) : anthropicRunner(env, channel, deps));
      let lastText = "", wroteAny = false;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        let roundText = "", started = false;
        const onText = (t) => {
          if (!started && wroteAny && /[.!?…)\]😀-🫶✨🍗🔥]\s*$/u.test(lastText)) emit({ type: "text", text: "\n\n" });
          started = true; roundText += t; wroteAny = true; emit({ type: "text", text: t });
        };
        const { calls, stop } = await runner.round({ messages, live: P.liveContext(state, now, extra), onText });
        if (roundText) lastText = roundText;
        if (!calls.length) {
          if (stop === "refusal" && !wroteAny) emit({ type: "text", text: "Mejor te paso con una persona de la sucursal para eso 🙏" });
          break;
        }
        const results = [];
        for (const c of calls) {
          let result;
          if (!T.TOOLS.some((t) => t.name === c.name)) result = { error: `Herramienta desconocida: ${c.name}` };
          else if (c.args && c.args.__invalid) result = { error: "Argumentos inválidos (JSON). Volvé a intentar." };
          else { try { result = await T.runTool(c.name, c.args, ctx); } catch (e) { console.log(JSON.stringify({ evt: "brasia_tool_error", tool: c.name, err: String(e && e.message) })); result = { error: "Falló la herramienta." }; } }
          if (c.name === "place_order" && result && result.ok) extra.placedNow = true;
          results.push({ id: c.id, result });
          flush();
        }
        runner.pushResults(results);
        if (round === MAX_ROUNDS - 1 && !wroteAny) emit({ type: "text", text: "¿Me lo repetís de otra forma? Así te ayudo mejor." });
      }
    } catch (e) {
      console.log(JSON.stringify({ evt: "brasia_error", provider, err: String(e && (e.status || e.message)) }));
      flush();
      emit({ type: "error", kind: e && e.status === 429 ? "rate_limited" : "upstream" });
    } finally {
      emit({ type: "state", state });
      await writer.close().catch(() => {});
    }
  };
  const p = run();
  if (deps.waitUntil) deps.waitUntil(p);
  return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

module.exports = { handle, cleanMessages, pickProvider, rateLimited };
