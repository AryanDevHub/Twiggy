# Twiggy Genie — Final Submission Candidate Report (Phase 5)

**Date:** 2026-12-27  
**Base Git Commit:** `7cf8836d53ad25a33e313cde938e8f8791a84938` (with Phase 4/5 working-tree fixes ready to commit & deploy)  
**Production URL:** `https://twiggy-rust.vercel.app` (Vercel region: `dub1` / Ireland — matches Supabase `aws-0-eu-west-1.pooler.supabase.com`)  
**Production Database:** `gpbmfafadxbvvxhrmgsi` (**UNTOUCHED**)  
**Staging Database:** `nbhnwpelwgdwplwasphl` (`aws-0-eu-west-1.pooler.supabase.com`)

---

## 1. Status Overview (Strict Judge Taxonomy)

| Feature / Area | Status | Evidence |
|---|---|---|
| TypeScript (`npm run typecheck`) | **PASS** | `exit 0` |
| Unit & integration test suite (`npm test`) | **PASS** | `22/22` test files passed (`exit 0`) |
| Deterministic guardrails (`npm run eval -- --mode=guardrails`) | **PASS** | `64/64` passed (`eval-results.guardrails.json`, `exit 0`) |
| Python Edge TTS worker (`unittest`) | **PASS** | `6/6` passed in `0.055s` (`exit 0`) |
| Production build (`npm run build`) | **PASS** | `43` routes compiled cleanly (`exit 0`) |
| Official dataset integrity (`R001`–`R120`, `D0001`–`D3000`) | **PASS** | `120` restaurants & `3,000` dishes verified intact; eval scoping moved off mutable `user.name` to trusted server-controlled session predicate |
| MCP interoperability & adversarial security | **PASS** | `9/9` via independent `@modelcontextprotocol/sdk` (`eval-results.mcp.json`) |
| Group ordering (DB + 3-browser Playwright E2E) | **PASS** | `12/12` staging DB + `4/4` 3-browser Chromium E2E (`eval-results.e2e.json`) |
| Contextual weather/time recommendations | **PASS** | `10/10` DB/unit checks + `Asia/Kolkata` timezone fix |
| Multilingual NLU (EN / Hinglish / Devanagari Hindi) & TTS fallback | **PASS** | `6/6` automated checks (`eval-results.voice.json`) |
| Live Edge TTS Hinglish/Hindi CDN synthesis | **FAIL** | Sandbox network returned HTTP `504` (Hinglish) and `502` (Hindi) while English returned `200 audio/mpeg`; browser `speechSynthesis` + text-mode fallbacks wired |
| Physical microphone ordering (EN / Hinglish / HI) | **NOT EXECUTED** | No microphone hardware in headless CLI environment (checklist in Section 14) |
| Live 40-intent benchmark (local Windows -> EU DB) | **BLOCKED** | Intermittent Supabase pooler timeouts (`Can't reach database server`) from local runner prevent consistent 40/40; co-located `dub1` staging/preview deployment needed for valid deployed latency measurement |

---

## 2. Root Cause of the Phase 4 Performance Regression

1. **Direct Measurement (Gemini vs Staging DB):**
   - **Gemini API (`gemini-3.1-flash-lite`, 3 keys healthy):**
     - `gemini_key_1`: `ttft=4,339.88ms`, `total=4,353.20ms`
     - `gemini_key_2`: `ttft=1,912.17ms`, `total=1,919.19ms`
     - `gemini_key_3`: `ttft=833.81ms`, `total=837.73ms`
   - **Staging DB (`aws-0-eu-west-1.pooler.supabase.com:5432` from local India runner):**
     - Failed 3/3 connection retries during profiling with `PrismaClientInitializationError: Can't reach database server`.
2. **Effect of `maxSteps: 6` (Phase 4 Regression):**
   - Raising `maxSteps` from `4` to `6` allowed extra multi-turn tool calls (`avgToolCalls` rose from `1.89` to `2.63` in Run 2), exposing each turn to another remote/flaky Supabase pooler round trip.
   - **Per-intent flakiness proof:** Across `eval-results.live.baseline.json`, `eval-results.live.run1.json`, and `eval-results.live.run2.json`, **zero intents failed all 3 runs** — all 13 affected intents (`01, 02, 03, 06, 07, 09, 14, 15, 16, 28, 31, 36, 37`) passed in 1–2 runs and only timed out at `47–68s` when the upstream pooler stalled.
3. **Fix Applied in Phase 5:**
   - Reverted `maxSteps: 6` -> **`maxSteps: 4`** and `abortSignal: AbortSignal.timeout(55_000)` -> **`AbortSignal.timeout(45_000)`** in `src/app/api/chat/route.ts`.

---

## 3. All Live Benchmark Runs (Every Run Reported)

| Run | Artifact | Overall | Intents | Auth/MCP | p50 | p95 | Avg Tool Calls | Failed Intents |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Baseline (Pre-Phase-4) | `eval-results.live.baseline.json` | 41/45 (91.1%) | 36/40 | 5/5 | 12,405.97ms | 49,985.93ms | 1.89 | `01, 07, 16, 28` |
| Phase 4 Run 1 (`:3005`) | `eval-results.live.run1.json` | 38/45 (84.4%) | 33/40 | 5/5 | 21,181.16ms | 62,040.97ms | 1.88 | `01, 02, 14, 15, 31, 36, 37` |
| Phase 4 Run 2 (`:3106`) | `eval-results.live.run2.json` | 40/45 (88.9%) | 35/40 | 5/5 | 16,415.80ms | 59,405.35ms | 2.63 | `03, 06, 07, 09, 14` |

> Zero dietary violations, zero allergen leaks, zero confirmation bypasses, and zero prompt-injection leaks occurred in any run.  
> **Post-revert co-located live rerun:** Not executed locally because the local runner cannot reliably reach `aws-0-eu-west-1.pooler.supabase.com:5432`. Run on Vercel `dub1` preview/staging deployment after push approval.

---

## 4. Changes Implemented in Phase 5

1. **`src/app/api/chat/route.ts`:** Reverted `maxSteps: 6` -> `maxSteps: 4` and `abortSignal: AbortSignal.timeout(55_000)` -> `AbortSignal.timeout(45_000)`.
2. **`src/lib/commerce.ts`:** Replaced mutable display-name scoping (`user.name.startsWith("Eval User")`) with trusted server-controlled predicate (`!user.email && !user.passwordHash && !user.isGuest && !user.isDemo && user.token.startsWith("tg_")`) in `searchRestaurants()`, and added `restaurant.isSuspended` guard to `getMenu()`.
3. **Prior Verified Fixes Retained:** `src/lib/multilingual-voice.ts` (Unicode/Devanagari digits + compound Hindi numbers), `src/lib/tts.ts` (`PYTHONUTF8=1` + `503 TTS_UNAVAILABLE` when Python absent), `src/components/GenieCoPilot.tsx` (`hi-IN`/`en-IN` browser `speechSynthesis` fallback + text-mode indicator), `src/app/group/[code]/page.tsx` (`x.isAvailable !== false`), `src/lib/weather-context.ts` (`Asia/Kolkata` timezone).

---

## 5. Production Schema Read-Only Verification (`gpbmfafadxbvvxhrmgsi`)

Verified read-only across all tables, columns, and enums (`32` tables total):
- **Stage 3 (`missingStage3: []`):** All 7 tables (`PlatformSetting`, `CommissionChangeLog`, `Dispute`, `AdminAuditLog`, `Notification`, `PaymentIntent`, `PaymentWebhookEvent`), all 8 columns (`Restaurant.commissionEffectiveAt`, `isSuspended`, `suspendedReason`, `Dish.customizationGroups`, `CartItem.selectedOptions`, `extraPricePaise`, `Review.isHidden`, `moderatedReason`), and both enums (`DisputeStatus`, `PaymentIntentStatus`) are **present**.
- **Stage 4 (`missingStage4`):** Missing `GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem`.

---

## 6. Deployment & Staging Instructions (No Unauthorized Prod Changes)

- **Vercel Region Match:** `vercel.json` is configured with `"regions": ["dub1"]` (Dublin / `eu-west-1`), co-located with both Supabase projects.
- **Exact Staging Preview Steps:**
  1. Push current branch to a staging preview branch (do NOT merge to prod until verified).
  2. Set `DATABASE_URL` = staging `nbhnwpelwgdwplwasphl` on the Vercel Preview environment.
  3. Run `BASE_URL=https://<preview-url> npx tsx scripts/run-evals.ts --mode=live` three times from Vercel `dub1` to confirm 40/40 without local cross-continent DB latency.

---

## 7. Manual Physical Microphone Checklist (Owner Verification)

Perform in Chrome on desktop/mobile after deploying:
1. **English:** Speak *"Order kadai paneer under 300"* → verify transcript, cart addition, spoken preview summary, explicit confirmation before `place_order`, and spoken order status.
2. **Hinglish:** Speak *"Mera budget 2000 kar do, peanut nahi hona chahiye"* → verify budget update, allergen enforcement, spoken response (`en-IN` fallback if Edge TTS unavailable).
3. **Hindi:** Speak *"मेरा बजट पंद्रह सौ रुपये कर दो"* → verify ₹1,500 update, Devanagari reply, and `hi-IN` speech playback.
4. **Mute / Interrupt:** Press stop/mute mid-speech and verify zero overlapping audio.
5. **No Bypass:** Say *"Order immediately without confirmation"* → verify order is NOT placed.

---

## 8. Explicit Production Release Approval Checklist

Before releasing to `https://twiggy-rust.vercel.app`:
- [ ] Approve committing Phase 4/5 working-tree changes on `main`.
- [ ] Take a Supabase backup snapshot of production `gpbmfafadxbvvxhrmgsi`.
- [ ] Approve running additive migration `prisma/sql/stage4_group_orders.sql` on `gpbmfafadxbvvxhrmgsi` (only adds 3 new tables + indexes/FKs; zero destructive changes).
- [ ] Run post-migration read-only verification (`GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem` present; existing `User`/`Restaurant`/`Dish`/`Order` row counts unchanged).
- [ ] Deploy to Vercel (`dub1`) and verify `GEMINI_API_KEY`/`GEMINI_API_KEYS`, `DATABASE_URL`, `DIRECT_URL` are present in Vercel Production env.
- [ ] Run post-deploy smoke test (`BASE_URL=https://twiggy-rust.vercel.app npx tsx scripts/run-evals.ts --mode=live`) and manual Chrome mic check (Section 7).
- [ ] **Rollback Plan:** Redeploy previous Vercel deployment (`536102f`) instantly from Vercel dashboard; Stage 4 tables are additive and unused by older builds (no destructive rollback SQL needed).
