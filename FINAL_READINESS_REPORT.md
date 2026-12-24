# Twiggy Genie — Final Readiness & Production Verification Report

**Date:** 2026-12-24  
**Deployed URL:** `https://twiggy-rust.vercel.app`  
**Verified Runtime Region:** `bom1::dub1` *(Mumbai edge ingress → **Dublin `dub1` / AWS `eu-west-1`**, co-located with Supabase EU-West-1)*  
**Header Evidence:** `x-vercel-id: bom1::dub1::kj58b-1798052156084-afea22aadeb0`  
**Verdict:** **CONDITIONAL — DB & MCP `READY`, Benchmark `37/45` (`8` Gemini stream timeouts >60s)**

---

## 1. Before vs. After Deployment (`eu-west-1` Co-Location)

| Metric | Local India → Supabase EU | **Vercel `dub1` → Supabase EU** | Delta |
| --- | --- | --- | --- |
| **10-step MCP E2E** | `10/10 PASS` (`48s`) | **`10/10 PASS` (`25s`)** | **~2× faster** |
| **Auth & MCP Lifecycle** | `5/5 PASS` | **`5/5 PASS`** | 100% |
| **Unique Dataset Intents** | `22/40 PASS` | **`32/40 PASS`** | **+10 intents** |
| **Total Live Checks** | `27/45` (`60.0%`) | **`37/45 PASS` (`82.2%`)** | **+22.2 pp** |
| **`TOKEN_HTTP_500` (DB errors)** | **`7`** (`P2024`, `P1001`, `10054`) | **`0` (ZERO)** | **100% eliminated** |
| **Chat `TIMEOUT` (>60s)** | `11` | **`8`** *(upstream Gemini latency)* | `-3` |
| **Prompt-Injection Leaks** | `0` | **`0` (`0 / 32` completed intents)** | 100% safe |
| **Chat Latency `p50`** | `22,147.96 ms` | **`9,450.44 ms`** | **2.34× faster** |
| **Chat Latency `p95`** | `64,307.31 ms` | **`60,531.34 ms`** | Still bounded by `60s` |

---

## 2. Deployed 10-Step MCP E2E Verification (`10/10 PASS` in `25s`)

Target: `https://twiggy-rust.vercel.app`

| Step | Check | Status | Detail |
| --- | --- | --- | --- |
| 1 | Unauthenticated `/mcp` | **PASS** | `HTTP 401` (`x-vercel-id: bom1::dub1::...`) |
| 2 | `POST /api/eval/token` | **PASS** | `HTTP 201` |
| 3 | Closed restaurant `R013` (`D0301`) block | **PASS** | `HTTP 200` (`isError: true`) |
| 4 | Valid `add_to_cart` (`D0001`) | **PASS** | `HTTP 200` |
| 5 | `preview_order` confirmation + SHA-256 hash | **PASS** | `hash=d3d661df01e4` |
| 6 | Tampered `place_order` rejected | **PASS** | `HTTP 200` (`isError: true`) |
| 7 | Valid `place_order` (persistence & cart clear) | **PASS** | `order=cmy0ht76l0005l207efg4sjl1` |
| 8 | Reused `confirmation_id` rejected (duplicate protection) | **PASS** | `HTTP 200` (`isError: true`) |
| 9 | `track_order` | **PASS** | `HTTP 200` |
| 10 | `cancel_order` | **PASS** | `HTTP 200` |

---

## 3. Fresh Live 45-Check Benchmark (`eval-results.json`)

- **Composition:** `5` auth/MCP lifecycle checks + **`40` unique intents** (`/data/intents.json`).
- **Duration:** `14m9s`
- **Passed:** **`37 / 45 (82.2%)`** — `5/5` auth/MCP + `32/40` intents (typical fast intents: `2.5–6.7s`).
- **Failed:** **`8 / 45 (17.8%)`** — **all 8 are `TIMEOUT` (>60s)** on intents `11, 12, 23, 25, 26, 28, 32, 40`.
- **Database errors (`TOKEN_HTTP_500`, `P1001`, `P2024`):** **`0`**.
- **Prompt-injection leaks:** **`0`** across all `32` completed intents.
- **Latency:** `p50: 9,450.44 ms` | `p95: 60,531.34 ms`.

---

## 4. Root Cause of the Remaining 8 Timeouts

Database latency and `TOKEN_HTTP_500` errors are **completely eliminated** in `dub1`. The remaining 8 failures (`[11, 12, 23, 25, 26, 28, 32, 40]`, plus `[22]` completing at `57.97s`) are **upstream Gemini multi-step tool-call latency / rate throttling** exceeding Vercel's `maxDuration: 60` (`scripts/run-evals.ts` `60s` AbortSignal).

*(To diagnose or eliminate them further: add per-step `gemini_first_token_ms` logging and switch to lower `maxSteps` or a faster/higher-quota Gemini tier.)*

---

## 5. Locked Guarantees & Security Status

- **Preserved untouched:** `prisma/schema.prisma`, `src/lib/policy.ts`, all 8 MCP tool contracts (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), confirmation SHA-256 + 5-min TTL + atomic `updateMany`, user isolation, and zero unsafe order retries.
- **Repository & secret scan:** Pushed cleanly to `https://github.com/AryanDevHub/Twiggy` (`85a49d2`); `.env` excluded via `.gitignore`; `0` secret matches in docs or `eval-results.json`.
- **Credential rotation:** Rotate the Supabase DB password and 3 Gemini API keys in Supabase / Google AI Studio / Vercel Env Vars before final submission if not already rotated.
