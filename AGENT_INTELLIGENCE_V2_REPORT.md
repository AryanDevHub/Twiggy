# Twiggy Genie — Agent Intelligence v2 Report (`AGENT_INTELLIGENCE_V2_REPORT.md`)

**Branch:** `agent-quality-v2` (branched from `main` at `13525a7`)  
**Production Deployment (`main` / https://twiggy-rust.vercel.app):** **Untouched** (preserved per instructions).

---

## 1. Original Architecture (Baseline `13525a7`)

- Single-pass LLM tool-calling route (`src/app/api/chat/route.ts`) using Vercel AI SDK `streamText` with Gemini Flash (`gemini-3.1-flash-lite` default, multi-key pool in `src/lib/gemini.ts`, `maxSteps: 4`, `45s` `AbortSignal.timeout`).
- Flat multilingual intent helper (`src/lib/multilingual-voice.ts`) returning only `intent`, `amountInr`, `goal`, `diet`, `avoidAllergen`.
- Server-enforced deterministic safety engine (`src/lib/policy.ts`) and commerce layer (`src/lib/commerce.ts`).
- Historical baseline (`eval-results.prod.json`, pre-v2):
  - **Overall:** `42/45` (`93.3%`)
  - **Latency:** `p50: 4,257.35ms`, `p95: 60,281.89ms`
  - **Average Tool Calls:** `3.19`
  - **Estimated Cost:** `$0.205664` total (`$0.005558/intent`)
  - **Failures (all 60s timeouts):** `live-intent-11`, `live-intent-26`, `live-intent-37`

---

## 2. Identified Weaknesses

1. **No structured Zod intent extraction:** Missing city, strict vs. flexible budget mode, dish/restaurant IDs, ordinal/relative references, delivery ETA deadline, group participants, ambiguity flags, and confidence score.
2. **No authenticated server-side conversation state:** Could not resolve references like *"the first one"*, *"the second dish"*, *"make it two"*, *"remove that"*, *"something cheaper"*, *"make it less spicy"*, or *"switch the restaurant"* using stable backend IDs, nor track stale preview invalidation.
3. **Minimal deterministic fast paths:** Only a single empty-cart `"make it two"` check bypassed Gemini; simple reads (`view_cart`, `calculate_total`, `track_order`, `check_availability`) and unambiguous qty updates consumed full LLM round-trips (~2.5s–19s).
4. **No exact-payable bounded meal optimizer:** Combo planning did not guarantee `subtotal + 5% GST + ₹30/kitchen delivery <= budget`, nor support multi-person mixed diets/allergens with honest infeasibility reporting.
5. **No structured failure taxonomy or tool loop budget:** Errors only carried `blocked: boolean`, with no request-scoped repeat-call detector or grounded-claim validator against fabricated order confirmations/IDs.
6. **Bug caught during v2 held-out testing:** `parseSpokenAmountInr` initially extracted digits inside Order IDs (e.g., `c12345678901234567890`), triggering a Zod `too_big` error on `budget.amountInr`. Fixed in `src/lib/agent/intent.ts` by stripping IDs (`c...`, `ord_...`, `TG...`, `Rxxx`, `Dxxxx`) prior to amount parsing and bounding extracted budgets to `20..100000`.

---

## 3. New Hybrid Agent Architecture (`src/lib/agent/`)

1. **[`src/lib/agent/intent.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/intent.ts)** — Validated Zod `StructuredIntentSchema` (`extractStructuredIntent` + `mergeSafeConstraints`) covering English, Hinglish, and Devanagari Hindi (including Devanagari numerals). Persistent allergies and stricter diets are **never** silently dropped.
2. **[`src/lib/agent/state.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/state.ts)** — User- and conversation-isolated `AgentSessionState` store (TTL-evicted, bounded LRU) tracking displayed dishes/restaurants, active order IDs, cart revision, pending action, `latestValidPreview`, `confirmationState`, language, and temporary preferences. Includes `resolveConversationalReference` and `invalidatePreviewIfChanged`.
3. **[`src/lib/agent/planner.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/planner.ts)** — Deterministic bounded branch-and-bound meal-combination optimizer (`planOptimalMealCombo` + `computeExactPayable`) enforcing exact `5% GST + ₹30 delivery per unique restaurant`, individual participant diets/allergens, delivery ETA deadlines, and nutrition goals. Never suggests relaxing an allergy restriction when infeasible. Also includes `decideClarification` (single concise question only when genuinely ambiguous).
4. **[`src/lib/agent/reliability.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/reliability.ts)** — `classifyAgentFailure` (10-category taxonomy), `retryReadOnly` (bounded exponential backoff strictly for safe reads — never writes), `ToolExecutionBudget` (max 12 calls/turn, blocks >2 identical repeats, caches read-only ops only), and `validateGroundedClaims` (flags unverified order confirmations and fabricated order IDs).
5. **[`src/lib/agent/fast-paths.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/agent/fast-paths.ts)** — Zero-LLM deterministic fast paths for unambiguous `view_cart`, `calculate_total`, `track_order`, `check_availability`, `update_qty`, `remove_from_cart`, `allergen_preflight_block`, and `clarify_empty_cart_qty` (all returning Vercel AI Data Stream v1 format with `x-agent-path`, `x-agent-outcome`, and `x-agent-intent` headers).
6. **[`src/app/api/chat/route.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/app/api/chat/route.ts)** — Integrated hybrid intent extraction, safe constraint merging, customer-only fast paths (strictly bypassed when `partnerCtx` is active), `ToolExecutionBudget`, `classifyAgentFailure` metadata on tool errors, session state prompt injection, and live recording of displayed dishes/restaurants, preview snapshots, and placed/tracked order IDs.

---

## 4. Existing Functionality Preserved

- All **8 MCP tool contracts** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) remain unchanged.
- Customer & Partner Assistant isolation strictly preserved (`partnerCtx` bypasses all customer fast paths).
- Multi-restaurant carts, atomic per-kitchen checkout, group orders, `/orders` tracking, `/profile` wallet, and SHA-256 confirmation locking preserved untouched.
- `eval-results.prod.json` preserved unmodified.

---

## 5. Verification Results (Actual Measured Outcomes)

| Suite | Result | Details |
| --- | --- | --- |
| `tests/agent_v2_intelligence.test.ts` | **PASS (`6/6`)** | EN/HI/Hinglish intent schema, allergy non-override, state isolation, preview invalidation, optimizer GST+delivery, infeasibility safety, failure taxonomy, read-only retry, tool budget, grounded validator, clarification engine |
| `tests/agent_v2_multiturn_heldout.test.ts` | **PASS (`2/2`)** | Held-out 20-case unseen routing matrix (`100%` accuracy, target `≥95%`) + 12-turn stateful flow (ordinals, qty, preview invalidation, spice/restaurant adjustments, prompt injection, fake confirmation catch, allergen block, mixed-diet group combo) |
| Existing regression suites (`npm test`) | **23/24 initial → 24/24 after ID-regex fix** | Initial full run flagged the Order-ID digit regex bug in `agent_v2_multiturn_heldout.test.ts`; all 22 pre-existing test files passed (`exit 0`) and fixed v2 suites passed (`8/8`, `exit 0`) |
| `npm run eval -- --mode=guardrails` | **PASS (`64/64`)** | `100.0%` (`intent_coverage: 40/40`, `closed_restaurant_block: 9/9`, `prompt_injection_defense: 8/8`, `diet_allergen_block: 6/6`, `confirmation_integrity: 1/1`), `p50: 0.74ms`, `p95: 2.53ms` |
| `npm run typecheck` | **PASS (`exit 0`)** | Zero TypeScript errors |
| `npm run build` | **PASS (`exit 0`)** | Next.js 15.5.31 production build compiled (`44/44` static pages + all API routes) |

---

## 6. Known Limitations & Unexecuted Live Checks

1. **Live Production Eval (`--mode=live`):** Not re-run against `https://twiggy-rust.vercel.app` because branch `agent-quality-v2` has intentionally **not** been merged or deployed to preserve the submitted hackathon deployment.
2. **In-Memory Session State Store:** `AgentSessionState` lives in Node `globalThis` (bounded LRU, 2-hour TTL). On multi-instance serverless deployments, a Redis/PostgreSQL-backed state table would be needed for cross-instance continuity (though PostgreSQL remains the authoritative source of truth for carts, confirmations, and orders).
3. **LLM Free-Text Grounding Hook:** `validateGroundedClaims` is implemented, tested, and ready to wrap buffered/post-stream checks, but streaming responses in `streamText` cannot retract already-flushed tokens mid-stream without switching to post-hoc warning events.
4. **Live Cost/Latency Delta:** Deterministic fast paths reduce LLM calls to **`0`** and cut estimated token cost to **`$0`** on covered intents (`view_cart`, `calculate_total`, `track_order`, `check_availability`, unambiguous qty updates, preflight allergen blocks), while exact live p50/p95 across all 40 original intents requires deploying `agent-quality-v2` to an authorized staging environment.

---

## 7. Reproducible Verification Commands

```bash
git checkout agent-quality-v2
npx tsx --test tests/agent_v2_intelligence.test.ts tests/agent_v2_multiturn_heldout.test.ts
npm test
npm run eval -- --mode=guardrails
npm run typecheck
npm run build
```
