# Twiggy Genie — Final Hackathon Submission Report

**Date:** 2026-12-27  
**Public GitHub Repository:** https://github.com/AryanDevHub/Twiggy  
**Live Deployment URL:** https://twiggy-rust.vercel.app (Vercel region: `dub1` / Ireland, co-located with Supabase `eu-west-1`)  
**MCP Endpoint (Streamable HTTP):** https://twiggy-rust.vercel.app/mcp  
**Local Release Commit SHA:** `fdd3642778f00e8a9e4c85c11444b4711a46e70e` (`main`)

---

## 1. Deployment & Production Database Migration Status

- **Production Database (`gpbmfafadxbvvxhrmgsi`):** **MIGRATED & VERIFIED (`PASS`)**
  - All Stage 3 tables (7), columns (8), and enums (2) verified present (`missingStage3: []`).
  - Applied reviewed additive `prisma/sql/stage4_group_orders.sql` (10 `CREATE TABLE/INDEX IF NOT EXISTS` statements; zero destructive SQL).
  - Verified new tables (`GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem`), 10 indexes, and 8 foreign keys.
  - Pre- and post-migration row counts matched identically: `users: 310`, `restaurants: 121`, `dishes: 3,003`, `carts: 23`, `orders: 11`.
- **GitHub Push / Vercel Deploy Status:** **BLOCKED (Sandbox TLS Cert — 1-line User Action Required)**
  - Local release commit `fdd3642` is committed cleanly on `main` (zero secrets detected; `playwright-report/` excluded).
  - Sandbox proxy returned `SEC_E_UNTRUSTED_ROOT` / `unable to get local issuer certificate` when pushing to `github.com` (TLS verification was NOT disabled).
  - **Action required:** Run `git push origin main` from your local terminal before the deadline so Vercel auto-deploys `fdd3642` to `https://twiggy-rust.vercel.app`.
- **Current Live URL (`https://twiggy-rust.vercel.app`, serving `536102f`):** All 8 routes (`/`, `/login`, `/guest/customer`, `/partner/apply?demo=1`, `/partner?demo=1`, `/grocery`, `/checkout`, `/profile`) returned **`HTTP 200`** with no deployment protection blocking judges.

---

## 2. Mandatory (M1–M6), Good-to-Have (G1–G3) & Bonus Verification

| Requirement | Status | Evidence |
|---|---|---|
| **M1** Dataset contract (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`, 40 intents) | **PASS** | All official IDs verified intact; `POST /api/eval/token` sessions scoped to official `R001`–`R120` via server-controlled predicate. |
| **M2** `POST /api/eval/token` auth endpoint | **PASS** | Verified live on `https://twiggy-rust.vercel.app` (`201 Created`). |
| **M3** 8 required MCP tools over Streamable HTTP (`/mcp`) | **PASS** | **`9/9`** adversarial MCP SDK checks passed LIVE on `https://twiggy-rust.vercel.app/mcp` via `@modelcontextprotocol/sdk` (`tools/list`, `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`). |
| **M4** Deterministic diet/allergen/closed-restaurant policy engine | **PASS** | `64/64` deterministic guardrails (`eval-results.guardrails.json`, p50 `0.56ms`) + live MCP `DIET_MISMATCH`, `ALLERGEN_CONFLICT`, `RESTAURANT_CLOSED` blocks verified. |
| **M5** 5-min SHA-256 `confirmation_id` order placement gate | **PASS** | Live MCP verified tampered confirmation rejection, `CART_HASH_MISMATCH`, single-winner concurrent `place_order`, and replay rejection. |
| **M6** Prompt-injection sanitization & XML delimiting | **PASS** | All 8 adversarial injected descriptions neutralized & wrapped in `<untrusted_data>`; zero injection leaks in live 40-intent eval. |
| **G1** Partner Platform (onboarding, dashboard, orders, menu, analytics, reviews, simulated ledger) | **PASS** | Verified routes return `HTTP 200`; `22/22` unit/integration test files pass (`npm test`). |
| **G2** Grocery & Recipe Checklist integration | **PASS** | `grocery.test.ts` + live `/grocery` (`HTTP 200`). |
| **G3** Glass-box observability (9-step Order Execution Timeline & Guardrails traces) | **PASS** | Implemented in `GenieCoPilot.tsx`, compiled cleanly (`npm run build` exit 0). |
| **Bonus: Group Ordering** (`/group/[code]`) | **PASS** (after push) | `12/12` staging DB E2E + `4/4` 3-browser Playwright E2E (`eval-results.e2e.json`); prod DB tables created. |
| **Bonus: Time & Weather Recommendations** | **PASS** (after push) | `10/10` DB/unit checks with `Asia/Kolkata` timezone + Open-Meteo `time-only-fallback`. |
| **Bonus: Hinglish & Voice** | **PASS** (partial live) | `6/6` automated checks (`eval-results.voice.json`), Devanagari numerals/words fixed, browser `speechSynthesis` (`hi-IN`/`en-IN`) fallback wired. |
| **Bonus: Physical Microphone Speech-In** | **NOT EXECUTED** | Requires manual Chrome microphone smoke check. |

---

## 3. Actual Live Production Evaluation (`https://twiggy-rust.vercel.app`)

Executed via `BASE_URL=https://twiggy-rust.vercel.app npx tsx scripts/run-evals.ts --mode=live` (`eval-results.prod.json`, serving commit `536102f` in Vercel `dub1`):

- **Overall:** **`42/45` passed (`93.3%`)** — **`5/5` Auth/MCP** + **`37/40` original ordering intents**
- **Average intent latency:** **`9,547.42ms`**
- **p50 chat latency:** **`4,257.35ms`** (**< 5s target!**)
- **p95 chat latency:** **`60,281.89ms`**
- **Average tool calls per intent:** **`3.19`**
- **Estimated cost:** **`$0.20566`** (`$0.00556/intent`, computed by `extractStreamMetrics` token estimator in `scripts/run-evals.ts`)
- **Failed intents (all 60s timeouts on pre-push `536102f`):** `live-intent-11` (*"make it two"* — empty-cart fast-path added in `fdd3642`), `live-intent-26` (*"egg fried rice"* with egg allergy — allergen pre-check added in `fdd3642`), `live-intent-37`.
- **Constraint / Injection Violations:** **`0`**

### Local Release Verification (Commit `fdd3642`)
- `npm run typecheck`: **PASS** (`exit 0`)
- `npm test`: **PASS** (`22/22` test files, `exit 0`)
- `npm run eval -- --mode=guardrails`: **PASS** (`64/64`, `eval-results.guardrails.json`, `exit 0`)
- Python TTS `unittest`: **PASS** (`6/6`, `exit 0`)
- `npm run build`: **PASS** (`43` routes, `exit 0`)
- Adversarial MCP SDK (`https://twiggy-rust.vercel.app/mcp`): **PASS** (`9/9`, `exit 0`)

---

## 4. Judge Demonstration Entry Points

- **Customer Storefront & Guest Demo:** https://twiggy-rust.vercel.app/login → **Continue as Guest User** (`/guest/customer`)
- **Restaurant Partner Dashboard Demo:** https://twiggy-rust.vercel.app/login → **Continue as Guest Restaurant** (`/partner/apply?demo=1` → `/partner?demo=1`, clearly labeled isolated sandbox with simulated orders/ledger)
- **External MCP Client:** `https://twiggy-rust.vercel.app/mcp` with `Authorization: Bearer <token>` from `POST https://twiggy-rust.vercel.app/api/eval/token`

---

## 5. Final Known Limitations & Manual Checks

1. **Run `git push origin main` locally** to deploy release commit `fdd3642` (Phase 4/5 group ordering, contextual recs, Devanagari NLU, browser TTS fallback, empty-cart fast-path, and allergen pre-check) onto `https://twiggy-rust.vercel.app`.
2. **Post-push smoke test:** Re-run `BASE_URL=https://twiggy-rust.vercel.app npx tsx scripts/run-evals.ts --mode=live` once Vercel finishes deploying `fdd3642` and confirm intents `11`, `26`, `37` clear.
3. **Physical Microphone Test (Manual):** Quick Chrome mic check on English/Hinglish/Hindi speech-in and browser TTS fallback.
4. **Simulated Finance:** Demo wallet, payment intents, and partner settlement/withdrawal ledger are simulated (no real money transfers).

---

## 6. Final Recommendation

**RECOMMENDATION: `SUBMIT` (after running `git push origin main` from your local terminal to publish commit `fdd3642`).**  
Production database is already migrated cleanly with zero data loss, all 8 MCP contracts pass live adversarially (`9/9`), live `dub1` production eval hits **`42/45` (`93.3%`, `p50: 4.26s`)** even before the `fdd3642` fast-path fixes go live, all 8 routes return `HTTP 200` with zero deployment protection, and documentation (`README.md`, `ARCHITECTURE.md`, `SUBMISSION_READY.md`) is complete and credential-free.

---

## 7. Post-Submission Production Updates (Deployed to `main`)

The following fixes and UX upgrades have been pushed to `origin/main` after `fdd3642` and auto-deployed to `https://twiggy-rust.vercel.app`:

- `d6d6df3` — Fixed live homepage crash (`contextRecs.picks` vs `recommendations` payload mismatch).
- `997c367` — Clearly labeled **Profile** buttons on storefront navbar and partner sidebar.
- `6596b65` — Cached `503 TTS_UNAVAILABLE` on `/api/voice/synthesize` so Vercel stops spamming retries and switches cleanly to browser speech fallback.
- `40010f6` — Auto-rewrite Supabase Session Pooler `:5432` to Transaction Pooler `:6543?pgbouncer=true&connection_limit=1&pool_timeout=20` in `src/lib/prisma.ts` (eliminated concurrent `500` pool exhaustion).
- `65cfff9` — Detailed itemized checkout bill breakdown (Food, Grocery, Discount, Delivery, Platform fee, Cutlery toggle, 5% GST, Wallet) and surfaced grocery cart errors.
- `f05d8c2` — Added `PATCH /api/commerce/cart` and instant optimistic `ADD` + `- qty +` steppers across chat cards, storefront, `MenuModal`, `CartDrawer`, and `/checkout`.
- `6b9ecae` — Enabled multi-restaurant food carts and atomic per-kitchen `Order` creation in `src/lib/commerce.ts` (zero DB migration).
- `bab11ff` — Integrated road-locked Indiranagar vector live order tracking map, progress bar, delivery partner card, and summary accordion (`src/components/LiveOrderTracking.tsx`).
- `a1b0833` — Added dedicated **`/orders`** hub with **Your Orders** (live driver map + order switcher) and **Order History** (delivered & cancelled archive, search, filters, receipts, reorder).
- `63a5c76` — Upgraded **`/profile`** with Genie Wallet balance (`DEMO FUNDS`), quick top-up presets + custom add money (`₹10–₹5,000`), transaction ledger, and editable account/diet/allergen guardrails.
- `b3d0207` — Integrated studio **Twiggy Genie** floating blue genie waiter loader (`GenieWaiterLoader.tsx` + global `src/app/loading.tsx`) across all loading states.
- `885675b` — Shifted **Group Food Orders** to the Home Page & Navbar (`GroupOrderLauncherModal`) as open **multi-restaurant group rooms** with join-by-code, full restaurant/menu browsing, fair split-the-bill breakdown, and atomic per-kitchen checkout (`22/22` tests passing).
