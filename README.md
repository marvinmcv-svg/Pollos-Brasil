# Pollo Brasil: website, BrasIA and backoffice

Website, ordering assistant and staff backoffice for **Pollo Brasil**, the charcoal-roasted chicken and burger restaurant in Santa Cruz de la Sierra, Bolivia (4 branches). Spanish (Bolivia, voseo), prices in Bs, time zone America/La_Paz.

| Part | Path | What it does |
|---|---|---|
| Website | `/` | One-page site: hero carousel, day promos, menu, combos, the 4-step WhatsApp order funnel per branch, branch hours with live open/closed state, story, TikTok feed. GSAP + ScrollTrigger, Lenis smooth scroll, Three.js ember particles. |
| BrasIA | `/api/brasia` | Ordering assistant (text and voice) with deterministic tools. The model never does the math: tools compute the cart, and the database re-prices each order from `menu_items`. |
| Order tracking | `/sigue-tu-pollo/?t=<tracking_token>` | Public status page for one order. Refreshes every 15 s and hides phone and address. |
| Backoffice | `/admin/` | Staff login. Live order board, manual order entry, CRM, branches (pause, hours, prep time), sold-out board, menu and prices, reports, team, audit log. |

## Architecture

```
public/            static site, served as Workers static assets (no build step)
  js/data.js       every fact on the site, each with a source comment
  js/config.js     Supabase URL + publishable key (safe to ship: RLS-limited)
  admin/           backoffice (ES modules, Supabase JS v2, hash router)
  sigue-tu-pollo/  tracking page
src/worker.js      Cloudflare Worker: /api/brasia + security headers + asset caching
api/               BrasIA: tools, prompt, persona, Supabase client, handler
supabase/          migrations 001–005 and seed.sql
tests/             41 golden tests (tools, guards, streaming) + live backend e2e
```

Backend: Supabase project `fjzuwpzyspgyksqlmkki` (São Paulo). All tables use row-level security. The anonymous key can only read the menu and branches and call `place_order` and `track_order`. Every privileged function runs as a SECURITY DEFINER body in the `private` schema, behind a SECURITY INVOKER wrapper in `public`. The Supabase security advisor reports no issues.

## Setup

```bash
npm install
```

```bash
npm test
```

```bash
npm run dev
```

`npm run dev` serves the site and the Worker on http://localhost:8787. Put local secrets in `.dev.vars` (git-ignored):

```
ANTHROPIC_API_KEY=...
```

### Database

The migrations in `supabase/migrations` are already applied to the live project. To rebuild elsewhere, apply them in order (001 → 005), then run `npm run seed` and apply `supabase/seed.sql`.

## Secrets and configuration (Cloudflare)

No secret lives in this repository. The site works without any secret; only BrasIA needs one. Without a key, `/api/brasia` answers `503 not_configured` and the site falls back to the WhatsApp funnel.

| Name | Type | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | secret | Turns BrasIA on with Claude (recommended). |
| `NVIDIA_API_KEY` | secret | Alternative provider (NVIDIA NIM), used if there is no Anthropic key. |
| `BRASIA_PROVIDER` | var | Optional: `anthropic` or `nvidia` to force a provider. |
| `BRASIA_MODEL`, `BRASIA_VOICE_MODEL`, `BRASIA_NVIDIA_MODEL` | var | Optional model overrides. |

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

A secret takes effect immediately; no redeploy is needed. The Supabase **service-role/secret key is never used** anywhere.

## Owner account and staff

There are no staff accounts yet. Once the owner provides their email, create the first owner in the Supabase SQL editor using the same statements as `private.admin_create_staff` (in `003_rpcs.sql`), with role `owner`. After that the owner creates everyone else from **/admin → Equipo**.

Roles:

| Role | Access |
|---|---|
| Dueño / Admin | All branches and every section. |
| Encargado | Their branch: orders, customers, branch settings, sold-out items, reports. Only an encargado or above can cancel an order once cooking has started. |
| Cajero | Their branch: orders, new orders, customers, sold-out items. |
| Cocina | Their branch: the order board (confirm → in the oven → ready) and the sold-out board. |
| Repartidor | Their branch: orders that are ready or out for delivery. |

### Recommended Supabase dashboard settings

- **Authentication → Sign In / Providers → Allow new users to sign up: OFF.** Staff are created only from the backoffice.
- **Authentication → Password security → Leaked password protection: ON**, with a minimum length of 10.
- Authentication → URL configuration: set the Site URL to the deployed domain.

## Keeping prices in sync

The **database is the price authority**: `place_order` re-prices every order from `menu_items`, ignoring any price the browser sends. The public site shows prices from `public/js/data.js`. When a price changes:

1. Change it in **/admin → Menú**. Orders use the new price immediately.
2. Change the same item in `public/js/data.js`, together with its source comment, and redeploy.

Day promos (`combo-jueves` on Thursday, `viernes-cuarto` on Friday) are enforced by `menu_items.days`. The database refuses them on other days (`promo_not_today`).

## Tests

- `npm test` runs 41 offline golden tests: search, sizes, combos and deal hints, cart math, the order guardrails (it only places an order on a clear "yes" to the read-back), WhatsApp message format, the NDJSON stream, and the HTTP handler.
- `npm run e2e` runs live checks against Supabase: RLS, server-side pricing, idempotency, tracking privacy, and refusals for bad phones, wrong-day promos and unknown items. **It creates real test orders** named "E2E Test" with `client_ref` starting with `e2e-`. Delete them afterwards (see the end of `tests/backend.e2e.js`).

## Deploy

```bash
npx wrangler deploy
```

This deploys the Worker `pollo-brasil` with the `public/` assets. `not_found_handling` is `404-page`, so unknown paths get `public/404.html`.
