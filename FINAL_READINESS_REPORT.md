# Twiggy Genie — Final Readiness & Deployment Report

**Date:** 2026-12-23  
**Strategy:** **Option A** — Deploy Next.js in **`dub1` (Dublin / AWS `eu-west-1`)** alongside the existing Supabase `eu-west-1` database (no DB migration).  
**Verdict:** **NOT READY** *(blocked by pending Vercel deployment login/repo setup & rotated credentials — once deployed in `dub1`, re-run MCP E2E + live 45-check benchmark against the live URL)*

---

## 1. Forensic Diagnosis of the 7 `TOKEN_HTTP_500` Failures (`task-869.log`)

The 7 `TOKEN_HTTP_500` failures in the local live benchmark were **not** random — server logs captured three distinct Prisma/OS failure modes:

| Failed Check | Latency | Exact Server Error | Root Cause |
| --- | --- | --- | --- |
| `[31/40]` | `15,057 ms` | **`P2024`** — *Timed out fetching a new connection from the connection pool (pool timeout: 15, limit: 5)* | **Pool exhaustion:** All 5 pool slots were occupied by lingering `prisma.restaurant.findMany()` queries from earlier client-aborted 60s chat requests. |
| `[32/40]` | `15,018 ms` | **`P1001`** — *Can't reach database server at `aws-1-eu-west-1.pooler.supabase.com:5432`* | **Connect timeout:** Hit the exact 15s `connect_timeout` during EU-West-1 handshake stall. |
| *Between `[35]` & `[36]`* | — | **4× OS `10054` (`WSAECONNRESET`)** + `Server has closed the connection` on `prisma.restaurant.findMany()` | **Remote TCP reset:** Four active pooled connections were forcibly dropped mid-flight. |
| `[36/40]`–`[40/40]` | `10–40 ms` | **`P1001`** — *Can't reach database server at `aws-1-eu-west-1.pooler.supabase.com:5432`* | **Immediate socket failure:** Failed in milliseconds (not waiting 15s) because the network/pooler immediately reset/refused new sockets right after the 4× `WSAECONNRESET` event. |

### Why 11 Chat Timeouts Occurred
- Every `/api/chat` request already returns `latencyMs` per tool call and uses `thinkingBudget: 0` on Gemini 3.1 Flash-Lite.
- Cross-continental `eu-west-1` DB round-trips (`~300–1,200ms` per query, up to `12.3s` cold connect) multiplied across multi-step tool calls (`search_restaurants` + `get_menu` + Gemini streaming) pushed 11 requests past the 60s client timeout.
- Deploying Next.js in **`dub1` (`eu-west-1`)** reduces DB RTT from `300–1,200ms` to **`< 5ms`**, directly resolving both `P2024` pool lingering and `TIMEOUT` cascades.

---

## 2. Deployment Configuration Added (Option A — `eu-west-1`)

| File | Change |
| --- | --- |
| `vercel.json` | New config pinned to **`"regions": ["dub1"]`** (Dublin = AWS `eu-west-1`, matching Supabase DB), `framework: "nextjs"`, and `maxDuration: 60` for `/api/chat` and `/api/mcp`. |
| `package.json` | Added `"postinstall": "prisma generate"` so Linux serverless builds always generate the Prisma client. |

**Unchanged locked contracts:** `prisma/schema.prisma`, `src/lib/policy.ts`, all 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), confirmation SHA-256 + 5-min TTL + atomic `updateMany`, user isolation, and `next.config.ts`.

---

## 3. Verified Baseline Results (Pre-Deployment Local Production Build)

| Suite / Check | Result | Notes |
| --- | --- | --- |
| **10-step MCP E2E** | **`10/10 PASS`** | Unauth `401`, token `201`, closed `R013` block, `D0001` add, `preview_order` (`hash=bbddaa6e79c6`), tampered `place_order` reject, valid `place_order` (`order=cmy0bepof0006ui8071zhtdiz`), reused `confirmation_id` reject, `track_order`, `cancel_order`. |
| **Offline Guardrails (`--mode=guardrails`)** | **`64/64 PASS (100.0%)`** | `p50: 0.87ms`, `p95: 2.41ms`. |
| **Live 45-check Benchmark (local → EU)** | **`27/45 PASS (60.0%)`** | `5/5` auth/MCP lifecycle + `22/40` unique intents. `11` `TIMEOUT` (>60s), `7` `TOKEN_HTTP_500`. **`0` prompt-injection leaks.** `p50: 22,147.96ms`, `p95: 64,307.31ms`. |
| **Secret Scan** | **`0` matches** | Docs and `eval-results.json` clean; `.gitignore` excludes `.env`. |

---

## 4. Exact Remaining Blockers Before `READY`

1. **Deployment CLI / Auth:** `vercel` CLI is not installed on this machine, `gh` token is expired, and this folder is not yet a Git repository. Connect Vercel (via the Antigravity Vercel plugin or `npx vercel login`) to deploy with `vercel.json` (`dub1`).
2. **Production Environment Variables & Credential Rotation:** Rotate the exposed Supabase DB password and 3 Gemini API keys first, then set `DATABASE_URL` (with `?connect_timeout=15&pool_timeout=15&connection_limit=5`), `GEMINI_API_KEY`, and `GEMINI_API_KEYS` in Vercel production env.
3. **Post-Deploy Verification:** Against the deployed `https://<app>.vercel.app` URL (verifying `x-vercel-id` contains `dub1`), run:
   - `BASE_URL=https://<app>.vercel.app npx tsx scripts/run-evals.ts --mode=live`
   - 10-step MCP E2E against `https://<app>.vercel.app/mcp`
   - Confirm **`10/10`** E2E and **`45/45`** live benchmark with `0` prompt-injection leaks.
