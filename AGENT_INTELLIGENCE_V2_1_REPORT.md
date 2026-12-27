# Twiggy Genie — Agent Intelligence V2.1 Verification Report

**Branch:** `agent-quality-v2` (branched from `main` at `13525a7`, building on V2 commit `836be3f`)  
**Main Branch & Production Deployment (`https://twiggy-rust.vercel.app`):** **Untouched** (no merge, no push to `main`, no production deploy).  
**Historical Baseline File (`eval-results.prod.json`):** **Untouched**.  
**Date:** 2026-12-27

---

## Status Legend

Every capability is explicitly labeled using one of:
- **IMPLEMENTED** — Code wired on the HTTP request path.
- **UNIT TESTED** — Covered by deterministic unit/contract tests (`node:test`).
- **INTEGRATION VERIFIED** — Verified across connected modules (e.g., cross-instance cache clear + adapter, stream transform pipeline, pricing parity across modules, full build).
- **STAGING VERIFIED** — Executed against a live staging database and deployed server.
- **FAILED** — Failed during verification.
- **NOT EXECUTED** — Not run in this session (with exact reason).

---

## 1. V2 Audit Findings (Gaps Found in `836be3f`)

Tracing `src/app/api/chat/route.ts` end-to-end against every V2 module revealed **4 real integration gaps** despite `836be3f` passing unit tests:

| Gap | Location in `836be3f` | Root Cause | Resolution in V2.1 | Status |
| --- | --- | --- | --- | --- |
| Authoritative session state lived in process memory only | `src/lib/agent/state.ts` | LRU cache in `globalThis` lost state on Vercel cold starts, restarts, and cross-instance routing | Added `SessionStatePersistenceAdapter`, `prismaSessionStateAdapter` persisting non-sensitive snapshots to existing indexed `UserEvent` (`eventType: "agent_session_state"`, `label: conversationId`, **zero DB migration**), `version`, `expiresAt`, `loadDistributedSessionState`, and `persistDistributedSessionState` | **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED** (DB round-trip **NOT EXECUTED** on staging) |
| `planOptimalMealCombo()` was dead code on `/api/chat` | `src/lib/agent/planner.ts` & `src/app/api/chat/route.ts` | Optimizer passed isolated tests but was never exposed as a chat tool | Added chat-only `optimize_meal_combo` tool querying live PostgreSQL restaurants/dishes (open, user city/cuisine filters) and executing bounded `planOptimalMealCombo()`; 8 MCP tools untouched | **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED** (live LLM invocation **NOT EXECUTED**) |
| `validateGroundedClaims()` was not wired into streaming responses | `src/lib/agent/reliability.ts` & `src/app/api/chat/route.ts` | No runtime check inspected streamed `0:` text vs `a:` tool results | Added `createGroundedResponseStream()` (0ms pass-through `ReadableStream` inspector appending a `Verification notice` on fabricated order confirmations/IDs or interrupted streams) and wrapped `rawResponse.body` | **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED** |
| Tool budget only guarded 3 of 8 commerce tools | `src/app/api/chat/route.ts` | `toolBudget.checkAndCount()` skipped `preview_order`, `place_order`, `track_order`, `cancel_order` | Extended `toolBudget.checkAndCount()` across `preview_order`, `place_order`, `track_order`, `cancel_order`, and `optimize_meal_combo` | **IMPLEMENTED · INTEGRATION VERIFIED** |

---

## 2. Architecture Changes (V2.1)

| File | Summary of Change |
| --- | --- |
| [`src/lib/pricing.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/pricing.ts) *(new)* | Single authoritative integer-paise pricing engine (`GST_RATE_BPS = 500`, `DELIVERY_FEE_PER_KITCHEN_PAISE = 3000`, `computeGstPaise`, `computeUnifiedTotals`, `computeSingleKitchenInrTotals`). Separates `walletAppliedPaise` from `totalPayablePaise`. |
| [`src/lib/commerce.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/commerce.ts) | `calculateTotals()` delegates to `computeSingleKitchenInrTotals` for single-source-of-truth rounding. |
| [`src/lib/group-orders.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/group-orders.ts) | Delegates totals & delivery fee per kitchen to `computeSingleKitchenInrTotals` and `DELIVERY_FEE_PER_KITCHEN_INR`. |
| [`src/lib/agent/planner.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/planner.ts) | `computeExactPayable()` delegates to `computeUnifiedTotals`; added `DEADLINE_MS = 120` execution deadline + `MAX_NODES = 1200` node cap with explicit bounded-heuristic disclosure when terminated early. |
| [`src/lib/agent/state.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/state.ts) | Added `version`, `expiresAt`, `SessionStatePersistenceAdapter`, `prismaSessionStateAdapter` (`UserEvent` persistence with strict `userId` & `conversationId` ownership checks and expiry enforcement), `loadDistributedSessionState`, `persistDistributedSessionState`, and `clearInMemorySessionCacheOnly`. |
| [`src/lib/agent/intent.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/intent.ts) | Added `preferenceScope: "temporary" | "permanent"` and `isNegatedCommand: boolean`; strips quoted text (`unquotedText`) before **all** intent-routing branches (fixed bug where `"cancel my order"` inside quotes triggered `CANCEL_ORDER`); strips currency phrases before quantity extraction and IDs/quantities before budget parsing. |
| [`src/lib/agent/reliability.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/reliability.ts) | Added `createGroundedResponseStream()` and `reconcileUncertainOrderOutcome()` (DB reconciliation on lost write responses instead of blind retry). |
| [`src/app/api/chat/route.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/app/api/chat/route.ts) | Uses `loadDistributedSessionState` / `persistDistributedSessionState` (persisting on fast paths and stream `onFinish`), exposes chat-only `optimize_meal_combo`, enforces `toolBudget.checkAndCount()` on all commerce tools, and wraps `rawResponse.body` with `createGroundedResponseStream()`. |
| [`tests/agent_v2_1_verification.test.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/tests/agent_v2_1_verification.test.ts) *(new)* | 7 end-to-end/contract test suites including a 52-scenario independent held-out evaluator and a 120-dish optimizer latency benchmark. |

---

## 3. Cross-Instance Conversation State Verification

- **Design:** Authoritative state snapshots (non-sensitive refs, constraints, displayed dishes/restaurants, active order IDs, preview snapshots, `version`, `expiresAt`) persist to the existing indexed `UserEvent` model (`@@index([userId, eventType])`, `@@index([userId, createdAt])`, `onDelete: Cascade`). Cart contents and confirmation tokens remain strictly authoritative in PostgreSQL commerce tables.
- **Test (`tests/agent_v2_1_verification.test.ts`):** Simulated Vercel cold start via `clearInMemorySessionCacheOnly()` between Instance A write and Instance B read:
  - State `version` incremented (`1 -> 2`), displayed dishes (`D0011`, `D0012`), `budgetInr: 650`, and `activeOrderIds` reconstructed cleanly on Instance B.
  - Ordinal reference `"add the second dish"` resolved to stable ID `D0012`.
  - Different `conversationId` (`conv_beta`) and different `userId` (`u2`) returned clean empty state (strict tenant/session isolation).
  - Expired snapshot (`expiresAt < now`) was rejected on load.
- **Classification:** **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED** (adapter contract verified with fake DB adapter). Physical PostgreSQL multi-process `/api/chat` test: **NOT EXECUTED**.

---

## 4. Real Meal Planner Integration Evidence

- **HTTP Wiring:** Chat-only tool `optimize_meal_combo` in `src/app/api/chat/route.ts` loads live open restaurant/dish records from Prisma and invokes `planOptimalMealCombo()`. The 8 mandatory MCP tools remain unchanged.
- **Benchmark (`tests/agent_v2_1_verification.test.ts`):** `meal optimizer benchmark on 120-dish catalog stays under 50ms and enforces mixed restrictions` passed in **`23.41ms`** (well under the `50ms` target and `120ms` hard deadline).
- **Safety:** Enforces exact `subtotal + 5% GST + ₹30/kitchen delivery <= budget`, per-participant diet (`veg`/`jain`/`nonveg`) and allergen isolation, and never proposes relaxing an allergy when infeasible.
- **Classification:** **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED**. Live Gemini tool-call invocation against staging DB: **NOT EXECUTED**.

---

## 5. Unified Pricing Consistency Results

All three modules (`src/lib/commerce.ts`, `src/lib/group-orders.ts`, `src/lib/agent/planner.ts`) now share [`src/lib/pricing.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/pricing.ts):
- Single-kitchen rounding: `₹199` → `5% GST = ₹10` (`9.95` rounded), `delivery = ₹30`, `total = ₹239`.
- Multi-kitchen parity (`R001` `₹199` + `R002` `₹249`): `computeExactPayable()` matches `computeUnifiedTotals()` exactly (`delivery = ₹60` across 2 kitchens).
- Wallet separation: `totalPayablePaise = 72000` (`₹720`), `walletAppliedPaise = 40000` (`₹400`), `netDueAfterWalletPaise = 32000` (`₹320`) — wallet balance never mutates gross payable total.
- Zero-item edge case: `totalPayablePaise = 0`, `computeGstPaise(0) = 0`.
- **Classification:** **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED**.

---

## 6. Intent Parsing & 52-Scenario Independent Held-Out Evaluator

- **Defect caught and fixed during V2.1:** `extractStructuredIntent('He told me "cancel my order" earlier')` previously matched `CANCEL_ORDER` because lines 376–469 of `src/lib/agent/intent.ts` tested raw `text` instead of `unquotedText`. All routing branches now evaluate `unquotedText`.
- **Additional guards verified:**
  - Negated English (`"don't cancel my order"`) and Hinglish (`"order cancel mat karo"`) set `isNegatedCommand: true` and do not route to `CANCEL_ORDER`.
  - `"add 2 paneer bowls under 400"` extracts `quantity: 2` without confusing `400` as quantity.
  - `preferenceScope` distinguishes `"temporary"` vs `"permanent"` constraints.
  - 52-scenario held-out evaluator (routing, clarification, negation, allergy non-override) passed (**`>=95%`** threshold met).
- **Classification:** **IMPLEMENTED · UNIT TESTED**.

---

## 7. Grounded Streaming Response Verification

- `createGroundedResponseStream()` in `src/lib/agent/reliability.ts` wraps `rawResponse.body` in `src/app/api/chat/route.ts`:
  - **0ms buffering delay:** Text chunks (`0:`) stream immediately to the client.
  - **Fake confirmation catch:** Unverified placement claims or fabricated Order IDs absent from `a:` tool results append an explicit `Verification notice`.
  - **Verified confirmation pass-through:** Matching `a:` tool results emit zero warning.
  - **Interrupted stream handling:** Mid-stream read errors emit an honest incomplete-response notice instead of silent truncation.
- **Classification:** **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED**.

---

## 8. Failure Recovery & Write-Safety Evidence

- `reconcileUncertainOrderOutcome()` queries authoritative order state after an ambiguous/lost write response rather than blindly retrying `place_order`.
- `retryReadOnly()` applies bounded exponential backoff **strictly** to read-only operations.
- `ToolExecutionBudget` enforces max calls/turn, blocks duplicate loops, caches read-only calls only, and now guards `preview_order`, `place_order`, `track_order`, `cancel_order`, and `optimize_meal_combo`.
- **Classification:** **IMPLEMENTED · UNIT TESTED · INTEGRATION VERIFIED**.

---

## 9. V1 Baseline vs. V2 vs. V2.1 Comparison

| Metric | V1 Prod Baseline (`eval-results.prod.json`, `main`) | V2 (`836be3f`, `agent-quality-v2`) | V2.1 (this revision, `agent-quality-v2`) |
| --- | --- | --- | --- |
| Test files passing (`npm test`) | 22/22 | 24/24 | **25/25** (exit 0) |
| Targeted V2/V2.1 tests | N/A | 8/8 | **15/15** (exit 0, `1317.48ms`) |
| Guardrails (`--mode=guardrails`) | 64/64 | 64/64 (`p50: 0.74ms`, `p95: 2.53ms`) | **64/64** (`p50: 0.66ms`, `p95: 1.67ms`) |
| TypeScript (`npm run typecheck`) | PASS | PASS | **PASS** (exit 0) |
| Production build (`npm run build`) | PASS | PASS (`44/44` pages) | **PASS** (`44/44` pages, Next.js `15.5.31`) |
| Live 40-intent eval (`--mode=live`) | `42/45` (`93.3%`, `p50: 4,257.35ms`, `p95: 60,281.89ms`, `avgToolCalls: 3.19`, `$0.205664`) | **NOT EXECUTED** (branch not deployed) | **NOT EXECUTED** (branch not deployed; `main`/prod untouched) |

> **Honesty note:** No live Gemini/PostgreSQL p50/p95 or token-cost delta is claimed for V2.1 because `agent-quality-v2` has intentionally not been merged or deployed to `https://twiggy-rust.vercel.app`.

---

## 10. Security & Guardrail Regression Results

`npm run eval -- --mode=guardrails` (**exit 0**, written to `eval-results.json`, `eval-results.prod.json` untouched):

| Category | Passed | Total | Status |
| --- | ---: | ---: | --- |
| `intent_coverage` | 40 | 40 | **PASS** |
| `closed_restaurant_block` | 9 | 9 | **PASS** |
| `prompt_injection_defense` | 8 | 8 | **PASS** |
| `diet_allergen_block` | 6 | 6 | **PASS** |
| `confirmation_integrity` | 1 | 1 | **PASS** |
| **TOTAL** | **64** | **64** | **PASS (`100.0%`, `p50: 0.66ms`, `p95: 1.67ms`)** |

Additional security suites passing inside `25/25` `npm test`: `policy.test.ts` (`6/6`), `phase_security_ratelimit.test.ts` (`3/3`), `stage1_partner_foundation.test.ts` (`10/10`), `phase_payments.test.ts` (`3/3`), `phase_reviews.test.ts` (`3/3`), `phase_tts_voice.test.ts` (`4/4`), `phase_variants_addons.test.ts` (`3/3`), `phase_voice_agent.test.ts` (`3/3`), `stage2_*` (`9/9`).

All **8 mandatory MCP tool contracts** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) remain unchanged.

---

## 11. Branch & Commit State

- **Branch:** `agent-quality-v2` (branched from `main` at `13525a7`; prior V2 commit `836be3f`).
- **V2.1 commit:** Recorded cleanly on `agent-quality-v2` immediately after this report (run `git log -n 2 --oneline agent-quality-v2` to verify exact SHA).
- **Untouched:** `main` (`13525a7`), `eval-results.prod.json`, and `https://twiggy-rust.vercel.app`.
- **Excluded from commit:** `playwright-report/` (untracked local artifact).

---

## 12. Remaining Blockers & Unexecuted Checks

1. **Live 40-intent benchmark against V2.1 (`--mode=live`):** **NOT EXECUTED** — requires an authorized staging deployment of `agent-quality-v2` (with isolated staging PostgreSQL & Gemini keys) so `main` / production submission stays preserved.
2. **Physical DB-backed multi-process `/api/chat` E2E test:** **NOT EXECUTED** — `prismaSessionStateAdapter` uses the existing `UserEvent` table cleanly, and adapter logic + cold-start reconstruction passed in `tests/agent_v2_1_verification.test.ts`, but a real two-process test hitting PostgreSQL staging has not been run yet.
3. **Playwright browser E2E against V2.1 (`npm run test:e2e`):** **NOT EXECUTED** on `agent-quality-v2` (covers customer chat streaming notice, `optimize_meal_combo` UI rendering, and open multi-restaurant group-order flows).
4. **Atomic upsert note in `prismaSessionStateAdapter.save()`:** Currently uses `findFirst` + `update`/`create` on `UserEvent` to avoid a schema migration; under extreme concurrent double-requests on the same `conversationId`, two rows could briefly be created (mitigated on load by `orderBy: { createdAt: "desc" }`). Adding a dedicated `(userId, conversationId)` unique table in a future migration would make writes strictly atomic.

---

## 13. Reproducible Verification Commands

```powershell
git checkout agent-quality-v2
npm run typecheck
npx tsx --test tests/agent_v2_1_verification.test.ts tests/agent_v2_intelligence.test.ts tests/agent_v2_multiturn_heldout.test.ts
npm test
npm run eval -- --mode=guardrails
npm run build
```
