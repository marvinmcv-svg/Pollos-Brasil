// Cloudflare Worker entry: /api/brasia → assistant. Static files are served directly from ./public
// (run_worker_first covers only /api/*); their headers come from public/_headers.
import brasia from "../api/brasia.js";

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=(self)",
  "X-Frame-Options": "SAMEORIGIN",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/brasia") {
      const res = await brasia.handle(request, env, { waitUntil: (p) => ctx.waitUntil(p) });
      for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
      return res;
    }
    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    if (/\.(webp|png|jpg|svg|mp4|ico|woff2)$/.test(url.pathname)) out.headers.set("Cache-Control", "public, max-age=2592000");
    return out;
  },
};
