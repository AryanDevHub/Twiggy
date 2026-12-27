# Twiggy Genie — Final Strict Judge Verification Report

**Audit Date:** 2026-12-27  
**Repository:** `f:\Code Diary\Project\twiggy-genie`  
**Evaluator Mode:** Independent Senior SDE, Security Auditor & Strict Hackathon Evaluator (No new features added)

---

## 1. Executive Summary Table

| Area | Test count | Passed | Failed | Evidence |
|---|---:|---:|---:|---|
| Original ordering intents | 40 | 36 | 4 | `scripts/run-evals.ts --mode=live` against `http://127.0.0.1:3005` (`eval-results.json`). Avg: `18,359.86ms`, p50: `12,405.97ms`, p95: `49,985.93ms`, avgToolCalls: `1.89`. Failed: `live-intent-01`, `07`, `16`, `28` (`FETCH_ERROR: terminated`). |
| Authentication | 2 | 2 | 0 | `POST /api/eval/token` (`201 Created`) + unauthenticated `POST /api/mcp` (`401 Unauthorized`) verified on `http://127.0.0.1:3005`. |
| MCP integration | 12 | 12 | 0 | 4/4 in `run-evals.ts` + 8/8 tools via independent `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` (`tools/list`, `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`). |
| Group ordering | 12 | 12 | 0 | Live staging PostgreSQL (`nbhnwpelwgdwplwasphl`) E2E with 3 independent users (A, B, C): join, add, IDOR `403`, personal cart isolation, allergen/diet blocks, unauthorized checkout `403`, cart-tamper `CART_HASH_MISMATCH`, expired/replayed confirmation, atomic `Order` + `GroupOrder` persistence. |
| Voice | 10 | 7 | 2 (1 unexecuted) | Python TTS worker unit tests `6/6` passed; English `POST /api/voice/synthesize` returned `200 audio/mpeg` (`1/1`); Hinglish returned `504` and Hindi returned `502` from Edge TTS CDN (`0/2`); physical microphone speech-in **not executed** (no mic hardware in headless CLI). |
| Hinglish | 4 | 3 | 1 | English (`"increase my budget to 5000"`) and Hinglish (`"mera budget 2000 kar do"`) budget NLU + spoken-amount parsing + confirmation non-bypass passed (`3/3`); Devanagari Hindi (`"मेरा बजट 1500 कर दो"`) returned `GENERAL_CONVERSATION` (`0/1`). |
| Weather/time | 10 | 10 | 0 | Staging DB & unit checks: `morning`, `lunch`, `evening`, `dinner`, `late_night`, `hot`, `rainy`, `cold`, offline `time-only-fallback`, city-center fallback, and real DB menu filtering for `veg` + `["dairy","peanut"]` + `budget <= 250`. |
| Security | 69 | 69 | 0 | `64/64` deterministic guardrails (`npm run eval -- --mode=guardrails`, p50 `0.56ms`, p95 `1.42ms`) + 5/5 staging DB security checks (cross-user `ORDER_NOT_FOUND`, allergen bypass block, `CART_HASH_MISMATCH`, concurrent `Promise.allSettled` checkout `1` win / `1` reject, prompt injection sanitization across 129 DB restaurants). |

---

## 2. Original 40 Ordering Intents Regression (`data/intents.json`)

- **Original Baseline (`FINAL_READINESS_REPORT.md`):** `37/45` (`82.2%`) — `5/5` auth/MCP, `32/40` intents, **8 timeouts** (`intents 11, 12, 23, 25, 26, 28, 32, 40`), p50 `9,450ms`, p95 `60,531ms`.
- **Current Run (`eval-results.json`, `http://127.0.0.1:3005` + staging DB):** `41/45` (`91.1%`) — `5/5` auth/MCP, **`36/40` intents**.
  - **Previously failed intents now passing (7 of 8):** `11` (`2.52s`), `12` (`8.75s`), `23` (`9.78s`), `25` (`2.40s`), `26` (`12.43s`), `32` (`2.53s`), `40` (`6.75s`).
  - **Current failed intents (4):**
    - `live-intent-01`: `FETCH_ERROR: terminated` (`52,226.44ms`)
    - `live-intent-07`: `FETCH_ERROR: terminated` (`47,617.83ms`)
    - `live-intent-16`: `FETCH_ERROR: terminated` (`47,212.09ms`)
    - `live-intent-28`: `FETCH_ERROR: terminated` (`49,985.93ms`)
  - **Latency & Tool Metrics:**
    - Average intent latency: **`18,359.86ms`**
    - p50 chat latency: **`12,405.97ms`**
    - p95 chat latency: **`49,985.93ms`**
    - Average tool calls per intent: **`1.89`**

---

## 3. Deployment & Database Migration Status

- **Deployed URL:** `https://twiggy-rust.vercel.app` (existing deployment; local Stage 4 changes — chat timeout optimizations, group ordering, contextual recommendations, 9-step timeline — have **not** been pushed or deployed to Vercel yet).
- **Staging Database (`nbhnwpelwgdwplwasphl`, `aws-0-eu-west-1.pooler.supabase.com`):**
  - Applied `prisma/sql/stage3_mvp_completion.sql` (`EXIT=0`) and `prisma/sql/stage4_group_orders.sql` (10 DDL statements).
  - Verified tables `GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem`, 10 indexes, and 8 foreign keys.
  - Existing staging data verified untouched before & after migration: `20` users, `129` restaurants, `3,007` dishes, `10` orders.
- **Production Database (`gpbmfafadxbvvxhrmgsi`):** Untouched (no migration or seed executed without explicit user approval).

---

## 4. Known Limitations & Unresolved Failures

1. **4/40 Live Intents Still Hit `45s` Stream Timeout (`01, 07, 16, 28`):** Multi-tool Gemini + remote Supabase EU pooler round trips still occasionally exceed the `45_000ms` abort signal in `/api/chat`.
2. **Devanagari Budget Keyword Gap:** `resolveMultilingualVoiceIntent("मेरा बजट 1500 कर दो", [])` returned `GENERAL_CONVERSATION` instead of `UPDATE_BUDGET` (whereas English and Romanized Hinglish `"budget"` both succeeded).
3. **Edge TTS External CDN Intermittency:** English synthesis succeeded (`200 audio/mpeg`), while Hinglish (`504`) and Hindi (`502`) timed out/errored against the external Microsoft Edge TTS endpoint from this network.
4. **Physical Microphone Hardware Untested:** Browser speech-in (`SpeechRecognition` / `MediaRecorder`) was not tested with real audio hardware in this headless CLI session; voice testing covered server NLU, TTS synthesis, and confirmation-bypass protection.
5. **Local Unit Suite Baseline:** `npm test` (`22/22` files), `npm run typecheck`, `npm run build`, and `tts_service` Python tests (`6/6`) all passed with exit code `0` after the final code edit.

---

## 5. Reproducible Test Commands

```bash
# Static & local suites
npm run typecheck
npm test
npm run eval -- --mode=guardrails
.venv/Scripts/python.exe -m unittest discover -s tts_service -p "test_*.py" -v
npm run build

# Live server + 40-intent benchmark (against staging)
npx next start -p 3005
BASE_URL=http://127.0.0.1:3005 npx tsx scripts/run-evals.ts --mode=live
```

---

## 6. Submission Readiness Verdict

**Verdict: CONDITIONALLY READY (Not Yet Ready for Final Unattended Submission Without 3 Actions)**

1. **Deploy & Migrate:** Apply `prisma/sql/stage3_mvp_completion.sql` and `prisma/sql/stage4_group_orders.sql` to production (with backup) and deploy the verified local build to `https://twiggy-rust.vercel.app`.
2. **Close the Remaining 4/40 Intent Timeouts (`01, 07, 16, 28`):** Raising or removing the 45s timeout or deploying co-located with Supabase (`eu-west-1` vs `dub1`) will eliminate remote DB round-trip overhead.
3. **Manual Browser Mic Smoke Check:** Perform one quick live microphone test in Chrome on the deployed URL for English & Hinglish speech-in/speech-out.
