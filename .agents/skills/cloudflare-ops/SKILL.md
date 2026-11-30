---
name: cloudflare-ops
description: Operate Cloudflare Workers Static Assets & Workers Builds CI/CD for 2d-basic-games (build-log debugging, rollbacks, _headers/_redirects/wrangler.jsonc edits, bindings, and emergency MCP uploads).
---

# Cloudflare Ops Skill

## Target & Active CI/CD Pipeline
- **Account ID:** `8e48bfbe0756e8e730d36d9a1b2f836a`
- **Worker Name:** `2d-basic-games` | **Subdomain:** `cewjh-i`
- **Production URL:** `https://2d-basic-games.cewjh-i.workers.dev`
- **Routine Deploys:** Automated via GitHub (`cewjh/2d-basic-games`) -> **Cloudflare Workers Builds** (`root_directory: /`, `build_command: npm run verify`, `deploy_command: npx wrangler deploy`, `build_caching_enabled: true`, `path_excludes: ["docs/**", "*.md", ".agents/**"]`). Pushing to `main` deploys production; PRs generate Preview URLs (docs/markdown/skill-only pushes intentionally skip builds). Never run manual deploys for normal code changes when Workers Builds is active.

## Authorized Scope
- Inspecting Workers Builds logs/status and triggering rollbacks when a production deploy regresses.
- Editing `wrangler.jsonc`, `public/_headers`, `public/_redirects`, `public/404.html`, or `public/robots.txt`.
- Adding future Cloudflare bindings (only when specified in an approved plan).
- Emergency direct uploads via `cloudflare-api` MCP when CI/CD is unavailable.

## MCP & API Rules
1. Always inspect live OpenAPI schemas via `cloudflare-api` `search` / `docs` before executing mutating `execute` calls; never rely on memorized flags or endpoints.
2. The `cloudflare-api` `execute` sandbox has **no local filesystem (`fs`) access** — compute `dist/` SHA-256 hashes (32 lowercase hex chars) and base64 payloads locally first.
3. For direct asset uploads, exclude `/_headers` and `/_redirects` from the asset manifest and pass their exact text inside `PUT /accounts/{account_id}/workers/scripts/2d-basic-games` `metadata.assets.config`.

## Edge Invariants & Safety Guardrails
- Keep `X-Frame-Options: SAMEORIGIN`, `frame-src 'self'`, and `frame-ancestors 'self'` (Hub embeds games in `iframe`).
- Keep `not_found_handling: "404-page"` and `html_handling: "auto-trailing-slash"`.
- Keep CSP compatible with Google Fonts, inline `<style>`, `data:` SVG emblems, `blob:` audio/exports, and optional `https:` avatars.
- Require explicit human approval before destructive Worker deletions, DNS/custom-domain changes, or billing/subscription mutations. Never touch unrelated Workers (`aqua-calc`, `aqua-calc-admin`, `commerce-copilot`, `commerce-copilot-admin`).
