# Plan 09: Cloudflare Workers Static Assets & CI/CD Deployment

- **Status:** Approved — Ready for Execution (2026-12-01)
- **Target Production URL:** `https://2d-basic-games.cewjh-i.workers.dev`
- **Cloudflare Target:** Account ID `8e48bfbe0756e8e730d36d9a1b2f836a` | Workers Subdomain `cewjh-i` | Worker Name `2d-basic-games`
- **Scope:** Cloudflare Workers Static Assets config (`wrangler.jsonc`, `public/*`, `index.html` & `apps/hub/index.html` meta/favicon, `package.json` `packageManager`), agentic harness updates (`cloudflare-ops` skill, `AGENTS.md`, `add-new-game`, `git-workflow`, `docs/ARCHITECTURE.md`, `docs/NOW.md`), initial Cloudflare MCP deployment, Workers Builds GitHub CI/CD wiring, and live HTTP/Browser QA.

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Deploy the pure-static Vite 6 MPA (`dist/` — 14 files, ~467 KB uncompressed) to **Cloudflare Workers Static Assets** (`https://2d-basic-games.cewjh-i.workers.dev`) with zero Worker CPU invocations, unlimited free static requests, aggressive immutable caching for hashed assets, iframe-safe security/CSP headers, a Minimal Arcade `404.html` + `favicon.svg`, GitHub CI/CD via **Cloudflare Workers Builds** (`main` → production, PR → Preview URL), and updated agentic rules + an on-demand `cloudflare-ops` skill so every coding agent is explicitly aware of the active CI/CD pipeline.
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT modify `apps/hub/src/*`, `games/*`, `packages/*`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `scripts/*`, or `.githooks/*`.
  - Do NOT add any npm dependencies (`wrangler`, `@cloudflare/vite-plugin`, etc. are NOT installed — Workers Builds preinstalls `wrangler`, and the initial deploy runs via `cloudflare-api` MCP).
  - Do NOT add a server-side Worker script (`main`), R2, D1, KV, Durable Objects, custom domain/DNS zones, or paid account subscriptions.
  - Do NOT touch existing Workers on the account (`aqua-calc`, `aqua-calc-admin`, `commerce-copilot`, `commerce-copilot-admin`).

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Cloudflare Workers Static Assets (Assets-Only, no `main` script)** *(Ruled Out: Cloudflare Pages [maintenance mode], `@cloudflare/vite-plugin` [unnecessary runtime/dependency overhead for pure static MPA], Workers Sites [deprecated])*
   - Serves static files directly from Cloudflare Edge with zero cold starts, zero CPU quota usage, automatic Brotli/Zstd compression, and HTTP/3.
2. **Hybrid Deployment: Immediate MCP Direct Upload + Workers Builds GitHub CI/CD** *(Ruled Out: Manual-only uploads [no automated `main`/PR flow], GitHub Actions `wrangler-action` [requires GitHub Secrets + consumes GitHub runner minutes])*
   - Initial production deploy executes via `cloudflare-api` MCP (`assets-upload-session` → `assets/upload` → `PUT /workers/scripts/2d-basic-games` + `workers.dev` & preview subdomain enablement).
   - Then GitHub `cewjh/2d-basic-games` is connected to Workers Builds (`root_directory: /`, `build_command: npm run verify`, `deploy_command: npx wrangler deploy`). If GitHub App OAuth is not yet authorized on Cloudflare, report the exact 1-click Dashboard authorization step cleanly instead of improvising.
3. **Zero Folder Restructuring + Vite Standard `public/` Directory**
   - Existing monorepo layout stays untouched; Vite copies `public/*` verbatim into `dist/` during `vite build`.
   - `package.json` pins `"packageManager": "npm@10.9.0"` for deterministic Workers Builds containers.
4. **Iframe-Safe Edge Security Headers & Cache Policy (`public/_headers`)**
   - `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`
   - `/`, `/*.html`, `/games/*/`, `/games/*/*.html`: `Cache-Control: public, max-age=0, must-revalidate`
   - `/*`: `X-Frame-Options: SAMEORIGIN` (**NEVER `DENY`** — Hub embeds all games via `<iframe sandbox="allow-scripts allow-same-origin">`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and project-tailored CSP allowing inline `<style>`, Google Fonts, `data:` SVG emblems, `blob:` local audio/avatar/exports, optional `https:` avatars, and `frame-src 'self'` / `frame-ancestors 'self'`.
   - Preview subdomains (`https://:version.:subdomain.workers.dev/*`): `X-Robots-Tag: noindex`.
5. **MPA Routing & Canonical Redirects (`wrangler.jsonc` + `public/_redirects`)**
   - `html_handling: "auto-trailing-slash"`, `not_found_handling: "404-page"` *(Ruled Out: `single-page-application` — broken game paths must return true `404`, not silently render Hub)*.
   - `public/_redirects`: redirect `/apps/hub`, `/apps/hub/`, `/apps/hub/index.html` → `/` (`301`).
6. **Minimal Arcade `public/404.html` & `public/favicon.svg`**
   - Strictly complies with `design-system/2d-basic-games/MASTER.md` (3-layer CSS tokens, `--raw-carbon-950: #0D0E11`, `--raw-signal-500: #FF4D2E`, Chakra Petch / Plus Jakarta Sans / JetBrains Mono, inline SVG icon only, no raw hex in component rules, no `transition: all`, `:focus-visible`, `prefers-reduced-motion`, clean Turkish copy + `<a href="/">Hub'a Dön</a>`).
7. **Progressive Disclosure Agentic Harness**
   - `AGENTS.md` stays concise: add `wrangler.jsonc` & `public/` to Folder Map, add a tight **Cloudflare CI/CD & Edge Rules** section explicitly declaring active Workers Builds CI/CD (`main` = production, PR = preview URL), CSP/`SAMEORIGIN` invariant, and human-approval guardrails for destructive/billing/DNS operations, plus link to `cloudflare-ops`.
   - New on-demand `.agents/skills/cloudflare-ops/SKILL.md`: explicitly states routine deploys are automated via GitHub → Workers Builds CI/CD and scopes the skill strictly to CI/CD build-log debugging, rollbacks, `_headers`/`_redirects`/`wrangler.jsonc` edits, future bindings, and emergency MCP direct uploads (mandating live `cloudflare-api` `docs`/`search` schema checks rather than memorized flags).
   - Add 1-line CI/CD & CSP awareness rules to `.agents/skills/git-workflow/SKILL.md` and `.agents/skills/add-new-game/SKILL.md`.
8. **Cloudflare Web Analytics (Conditional Best-Effort Polish)**
   - During the live MCP phase, inspect/provision a free RUM site for `2d-basic-games.cewjh-i.workers.dev` via `POST /accounts/{account_id}/rum/site_info` (`auto_install: false` since `workers.dev` has no proxied zone). If provisioned cleanly, wire the lightweight `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"<token>"}'></script>` in `index.html` & `apps/hub/index.html` AND explicitly allow `https://static.cloudflareinsights.com` in `script-src` and `https://cloudflareinsights.com` in `connect-src` inside `public/_headers`; if Cloudflare restricts RUM on `*.workers.dev` without a zone, skip cleanly without blocking deployment.

---

## 3. Strict File Scope

- **Create:**
  - `wrangler.jsonc`
  - `public/_headers`
  - `public/_redirects`
  - `public/404.html`
  - `public/favicon.svg`
  - `public/robots.txt`
  - `.agents/skills/cloudflare-ops/SKILL.md`
- **Modify:**
  - `package.json` (add `"packageManager": "npm@10.9.0"` only)
  - `index.html` and `apps/hub/index.html` (add `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`, meta description, and Open Graph tags; plus optional RUM beacon if provisioned)
  - `AGENTS.md` (Folder Map + Cloudflare CI/CD & Edge Rules + `cloudflare-ops` skill link)
  - `.agents/skills/add-new-game/SKILL.md` (+1 CSP/`dist/` verification checklist item)
  - `.agents/skills/git-workflow/SKILL.md` (+1 `main` push = prod deploy / PR = preview URL checklist item)
  - `docs/ARCHITECTURE.md` (add Cloudflare Edge / Workers Builds CI/CD deployment topology)
  - `docs/NOW.md` (active pointer now; archived factual live status snapshot upon completion, `<60` lines)
- **Do Not Touch:**
  - `apps/hub/src/*`, `games/*`, `packages/*`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.githooks/*`, `scripts/*`.

---

## 4. Exact Technical Contracts

### `wrangler.jsonc`
```jsonc
{
  "name": "2d-basic-games",
  "compatibility_date": "2026-12-01",
  "workers_dev": true,
  "preview_urls": true,
  "assets": {
    "directory": "./dist",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "404-page"
  }
}
```

### `public/_headers`
```text
/assets/*
  Cache-Control: public, max-age=31536000, immutable

/
  Cache-Control: public, max-age=0, must-revalidate

/*.html
  Cache-Control: public, max-age=0, must-revalidate

/games/*/
  Cache-Control: public, max-age=0, must-revalidate

/games/*/*.html
  Cache-Control: public, max-age=0, must-revalidate

/*
  X-Frame-Options: SAMEORIGIN
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' blob: data:; frame-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'

https://:version.:subdomain.workers.dev/*
  X-Robots-Tag: noindex
```

### `public/_redirects`
```text
/apps/hub / 301
/apps/hub/ / 301
/apps/hub/index.html / 301
```

### `public/robots.txt`
```text
User-agent: *
Allow: /
```

### `index.html` & `apps/hub/index.html` `<head>` Additions
```html
    <meta
      name="description"
      content="Deterministik 120 Hz 9:16 2D fizik ve arena oyunları merkezi — Weapon Ball, Block Breaker Race, Rotating Ring Escape ve Territory Battle."
    />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="2D Basic Games — Hub" />
    <meta
      property="og:description"
      content="Tarayıcı tabanlı izole 9:16 2D fizik ve arena oyunları koleksiyonu."
    />
    <meta property="og:url" content="https://2d-basic-games.cewjh-i.workers.dev/" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
```

### `cloudflare-api` MCP Direct-Upload Contract
> **Sandbox Constraint:** `cloudflare-api` MCP's `execute` tool runs inside a remote JS sandbox with **no local filesystem (`fs`) access**. Always generate the manifest and base64 payloads locally first, then pass them into `cloudflare-api` `execute` (splitting uploads across 1–2 calls if needed to keep payloads compact).

1. Run a local one-off `node -e` script against `dist/` (excluding `_headers` and `_redirects`, which are passed via `metadata.assets.config` instead of served static routes) to produce:
   - `manifest`: `{ [urlPath]: { hash: sha256(bytes).slice(0, 32), size: byteLength } }` (32 lowercase hex chars)
   - `files`: base64-encoded contents + extension-based `Content-Type` per `hash`.
2. `POST /accounts/8e48bfbe0756e8e730d36d9a1b2f836a/workers/scripts/2d-basic-games/assets-upload-session` with `{ manifest }` → returns `{ jwt, buckets }`.
3. For each bucket in `buckets`, `POST /accounts/8e48bfbe0756e8e730d36d9a1b2f836a/workers/assets/upload?base64=true` with `Authorization: Bearer <upload_jwt>` and `FormData` entries containing base64-encoded payloads and accurate `Content-Type` per file extension until completion `jwt` is returned.
4. Inspect `spec.paths['/accounts/{account_id}/workers/scripts/{script_name}'].put` via `cloudflare-api` `search` to verify assets-only `metadata` acceptance without `main_module`, then execute `PUT /accounts/8e48bfbe0756e8e730d36d9a1b2f836a/workers/scripts/2d-basic-games` with `metadata`:
   - `compatibility_date`: `"2026-12-01"`
   - `assets.jwt`: `<completion_jwt>`
   - `assets.config`: `{ _headers, _redirects, html_handling: "auto-trailing-slash", not_found_handling: "404-page" }`
5. `POST /accounts/8e48bfbe0756e8e730d36d9a1b2f836a/workers/scripts/2d-basic-games/subdomain` with `{ enabled: true, previews_enabled: true }`.

---

## 5. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits.

- [x] **Commit 1:** `build(cloudflare): add wrangler.jsonc, edge headers, redirects, and static polish`
  - Work: Create `wrangler.jsonc`, `public/_headers`, `public/_redirects`, `public/404.html` (strictly compliant with `design-system/2d-basic-games/MASTER.md`), `public/favicon.svg`, `public/robots.txt`; update `package.json` (`"packageManager": "npm@10.9.0"`) and `index.html` + `apps/hub/index.html` (favicon + description/OG meta).
  - Proof: `npm run verify` + verify `dist/` contains `_headers`, `_redirects`, `404.html`, `favicon.svg`, `robots.txt`, `index.html`, and all 4 `games/*/index.html` with zero gitignored media leaks.

- [ ] **Commit 2:** `docs(agents): add cloudflare-ops skill and CI/CD edge guardrails`
  - Work: Create `.agents/skills/cloudflare-ops/SKILL.md`; update `AGENTS.md` (Folder Map, Cloudflare CI/CD & Edge Rules, `cloudflare-ops` skill link), `.agents/skills/add-new-game/SKILL.md` (+1 CSP/`dist/` check), `.agents/skills/git-workflow/SKILL.md` (+1 `main` push = prod deploy / PR = preview URL note), and `docs/ARCHITECTURE.md` (Edge / Workers Builds CI/CD deployment topology).
  - Proof: `npm run verify` + verify `AGENTS.md` stays concise and all referenced paths/links resolve.

- [ ] **Live Deployment, CI/CD Wiring & Smoke QA (Cloudflare MCP + Browser QA):**
  - Push Commits 1–2 to `origin/main` so Cloudflare Workers Builds can read `wrangler.jsonc` and `public/*`.
  - Deploy `dist/` to `2d-basic-games` via `cloudflare-api` MCP and enable `workers.dev` + `previews_enabled`.
  - Provision Workers Builds GitHub trigger for `cewjh/2d-basic-games` (`root_directory: /`, `build_command: npm run verify`, `deploy_command: npx wrangler deploy`) via `cloudflare-api` MCP; if GitHub App OAuth is not yet authorized on the Cloudflare account, report the exact 1-click Dashboard step cleanly.
  - Optionally provision free Cloudflare Web Analytics RUM for `2d-basic-games.cewjh-i.workers.dev`; if enabled, wire beacon + CSP allowlist (`static.cloudflareinsights.com` / `cloudflareinsights.com`) in an atomic commit (`feat(cloudflare): wire Web Analytics RUM beacon and CSP`) and re-verify/re-deploy.
  - Proof: Live HTTP header & status check (`/` → `200` + `X-Frame-Options: SAMEORIGIN` + `must-revalidate`, `/assets/*` → `200` + `max-age=31536000, immutable`, `/games/{weapon-ball,block-breaker,ring-escape,territory-battle}/` → `200`, `/apps/hub` → `301` to `/`, `/non-existent-route` → `404` custom page) + Browser Visual QA via browser subagent on `https://2d-basic-games.cewjh-i.workers.dev` at Desktop (`1440×900`) and Mobile (`390×844`) confirming all 4 games load and animate inside the Hub `iframe` with `0` console errors and `0` CSP violations.

- [ ] **Commit 3:** `docs(handoff): archive plan 09 and refresh NOW.md with live deployment status`
  - Work: Mark all checkboxes `[x]`, `git mv docs/plans/active/09-cloudflare-workers-deployment.md docs/plans/archive/09-cloudflare-workers-deployment.md`, refresh `docs/NOW.md` (`< 60` lines) as a factual live status snapshot (including live URL, Workers Static Assets + CI/CD decision, and archived Plan 09 link — omitting speculative `Next, in Order` / `Fresh-Session Opener` per the updated `handoff` skill), commit & push to `main`.
  - Proof: `npm run verify` exit code `0`, `docs/NOW.md` `< 60` lines, clean `git status`.

---

## 6. Pitfalls & Guardrails

- **`X-Frame-Options: DENY` Breaks Hub `iframe`:** Strictly enforce `SAMEORIGIN` + `frame-src 'self'` + `frame-ancestors 'self'`.
- **CSP Violations:** Inline `<style>`, Google Fonts, `data:` emblems, `blob:` audio/avatars/exports, and optional `https:` avatars must produce `0` CSP errors in live Browser QA across all 4 games.
- **Wrong `not_found_handling`:** Using `"single-page-application"` would mask broken game paths by returning `200` Hub HTML; strictly use `"404-page"`.
- **MCP Direct Upload Config Files:** Pass `_headers` and `_redirects` in `metadata.assets.config` rather than uploading them as served static paths.
- **No Sensitive/Gitignored Leaks:** Verify `dist/` contains zero files from `assets/custom/`, `games/*/scenarios/local/`, `output/`, `renders/`, or video binaries before upload.
- **Name Alignment:** Keep `wrangler.jsonc` `name` (`"2d-basic-games"`) identical to the Cloudflare Worker script name so Workers Builds deploys cleanly.

---

## 7. Fresh-Session Opener

> `docs/NOW.md`, `docs/ARCHITECTURE.md`, `design-system/2d-basic-games/MASTER.md` ve `docs/plans/active/09-cloudflare-workers-deployment.md` dosyalarını oku. Plan 09'daki atomik commit'leri ve Cloudflare MCP / Workers Builds kurulum adımlarını sırasıyla, kapsam dışına çıkmadan ve her adımın kanıt komutunu doğrulayarak uygula.
