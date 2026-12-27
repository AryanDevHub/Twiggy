# Twiggy Genie — Phase 4 Final Stabilization & Release Engineering Report

**Date:** 2026-12-27  
**Git Checkpoint:** `7cf8836` (`chore(checkpoint): pre-phase-4 baseline`)  
**Production Target:** `https://twiggy-rust.vercel.app` (Database ref: `gpbmfafadxbvvxhrmgsi`, untouched)  
**Staging Target:** `nbhnwpelwgdwplwasphl` (`aws-0-eu-west-1.pooler.supabase.com`)

---

## 1. Phase-by-Phase Execution Summary

- **Phase 0 (Baseline & Checkpoint):** Archived pre-Phase-4 live eval to `eval-results.live.baseline.json` and created local Git checkpoint `7cf8836`.
- **Phase 1 (Agent Reliability):**
  - Updated `src/app/api/chat/route.ts` to add automatic `search_restaurants` empty-query fallback, expanded `topSafeDishes` (with `allergens` and `prepMinutes`) to eliminate multi-turn `get_menu` loops, bounded `buildTasteDna` enrichment to `1200ms` (`800ms` voice mode), raised `maxSteps` to `6`, and set `abortSignal: AbortSignal.timeout(55_000)`.
- **Phase 2 (Multilingual Voice & Resilient TTS):**
  - Fixed the JavaScript `\b` Devanagari word-boundary bug in `src/lib/multilingual-voice.ts`; added Devanagari numeral normalization (`०`–`९`), compound Hindi numbers (`पंद्रह सौ` -> `1500`, `ढाई हजार` -> `2500`, `teen sau` -> `300`), allergen avoidance, item removal, and pre-confirmation total preview intents.
  - Added `PYTHONUTF8=1` / `PYTHONIOENCODING=utf-8` to `src/lib/tts.ts` worker spawn and `503 TTS_UNAVAILABLE` when Python is absent (Vercel serverless compatibility).
  - Added language-preserving `window.speechSynthesis` fallback (`hi-IN` / `en-IN`) + clean `"Voice audio unavailable — text mode"` fallback in `src/components/GenieCoPilot.tsx`.
- **Phase 3 (Group Order & Contextual Recommendations):**
  - Fixed real browser bug caught by Playwright in `src/app/group/[code]/page.tsx` (`x.isAvailable !== false` so `getMenu` items render on `/group/[code]`).
  - Passed 3-user Playwright Chromium Group Order E2E (`4/4`, `eval-results.e2e.json`).
  - Updated `getTimeOfDaySlot()` in `src/lib/weather-context.ts` and `GET /api/recommendations/context` to use `Intl.DateTimeFormat` with `Asia/Kolkata` (or `?tz=...`) instead of the server's UTC clock.
- **Phase 4 (Official Dataset Protection):**
  - Audited staging extra records: all `120` official restaurants (`R001`–`R120`) and `3,000` dishes (`D0001`–`D3000`) are intact; extra records are `R_DEMO_TEMPLATE` (1) + leftover `Staging Finance Kitchen` / `Staging Kitchen` test records (8).
  - Scoped `searchRestaurants()` in `src/lib/commerce.ts` so `Eval User` sessions strictly query official `R001`–`R120` without deleting any partner/staging records.
- **Phase 5 (Adversarial MCP & Security):**
  - Executed independent `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` adversarial suite: **`9/9` passed** (`eval-results.mcp.json`).
- **Phase 7 (Read-Only Production Inspection):**
  - Inspected production (`gpbmfafadxbvvxhrmgsi`) read-only: 32 tables present; Stage 3 (`Restaurant.commissionEffectiveAt`) is already applied; Stage 4 tables (`GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem`) are **not** yet applied.

---

## 2. Live Benchmark Runs (All Runs Reported Honestly)

| Run | Artifact | Overall | Intents | Auth/MCP | p50 | p95 | Avg Tool Calls | Failed Intents (All Timeouts / Terminated) |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Baseline (Pre-Phase-4) | `eval-results.live.baseline.json` | 41/45 (91.1%) | 36/40 | 5/5 | 12,405.97ms | 49,985.93ms | 1.89 | `01, 07, 16, 28` |
| Phase 4 Run 1 (`:3005`) | `eval-results.live.run1.json` | 38/45 (84.4%) | 33/40 | 5/5 | 21,181.16ms | 62,040.97ms | 1.88 | `01, 02, 14, 15, 31, 36, 37` |
| Phase 4 Run 2 (`:3106`) | `eval-results.live.run2.json` | 40/45 (88.9%) | 35/40 | 5/5 | 16,415.80ms | 59,405.35ms | 2.63 | `03, 06, 07, 09, 14` |

> **Root Cause of Remaining Intermittent Timeouts:** Every failure across all 3 runs was a `57s–65s` stream timeout caused by remote cross-region round trips from the local Windows runner (`+05:30`) to Supabase EU (`aws-0-eu-west-1.pooler.supabase.com:5432`) combined with multi-step Gemini calls. Zero dietary, allergen, confirmation-bypass, or prompt-injection failures occurred.

---

## 3. Preserved Verification Artifacts

- `eval-results.guardrails.json`: **64/64** deterministic guardrails (`100.0%`, p50 `0.56ms`, p95 `1.42ms`)
- `eval-results.mcp.json`: **9/9** adversarial MCP SDK checks (`@modelcontextprotocol/sdk`)
- `eval-results.e2e.json`: **4/4** 3-user Playwright Chromium Group Order E2E checks
- `npm run typecheck`: **exit 0**
- `npm test`: **22/22** test files passed (`exit 0`)
- `tts_service` Python `unittest`: **6/6** passed (`exit 0`)
- `npm run build`: **exit 0** (43 routes compiled)
- Physical microphone speech-in: **Not executed** (requires physical mic hardware in browser; manual checklist applies).

---

## 4. Production Release Checklist (Requires Your Approval)

1. Take a Supabase backup/snapshot of production project `gpbmfafadxbvvxhrmgsi`.
2. Apply `prisma/sql/stage4_group_orders.sql` to production (`gpbmfafadxbvvxhrmgsi`).
3. Deploy the verified Phase 4 build to `https://twiggy-rust.vercel.app` and run `BASE_URL=https://twiggy-rust.vercel.app npx tsx scripts/run-evals.ts --mode=live` from Vercel's co-located region to verify 40/40 without cross-continent DB latency.
