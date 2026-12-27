# TWIGGY GENIE — VOICE AGENT INTELLIGENCE, BUDGET CONTROL & REAL-TIME CONVERSATION REPORT

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Root Cause of Budget Rejection (`"5000 ka"` / `"Increase my budget to 5000"`)

* **Root Cause:** `src/app/api/chat/route.ts` previously exposed no tool to mutate `User.budget`, `User.diet`, or `User.fitnessGoal` in PostgreSQL, and `buildSystemPrompt()` presented `- Budget Target: ₹${user.budget}` without preference-update instructions. As a result, Gemini treated the initial `₹500` budget as a fixed ceiling and refused `"Increase my budget to 5000"`.
* **Fix Implemented:**
  * Added the Chat-only `update_user_preferences` tool in [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts) (preserving all 8 MCP tools intact) that persists `budget` (`100–100000` INR), `diet`, `fitnessGoal`, and `allergens` via `prisma.user.update()`, updates `activeUser` in-memory for follow-up tool calls in the same turn, and emits `uiAction: { type: "REFRESH_PROFILE" }` to refresh [`src/app/page.tsx`](src/app/page.tsx) via `bootstrapSession()`.
  * Added [`src/lib/multilingual-voice.ts`](src/lib/multilingual-voice.ts) (`parseSpokenAmountInr`, `resolveMultilingualVoiceIntent`) so contextual shortcuts like `"5000 ka"` after a budget discussion resolve to `UPDATE_BUDGET` (`amountInr: 5000`) rather than order placement.

---

## 2. Before / After Intent-Handling Examples

* **Before:** `"5000 ka"` / `"Increase my budget to 5000"` → *"I cannot change your budget limit of five hundred rupees."*
* **After:** `"Increase my budget to 5000"` / `"Mera budget paanch hazaar kar do"` / `"5000 ka"` (in budget context) → `resolveMultilingualVoiceIntent` signals `UPDATE_BUDGET` (`₹5000`), `update_user_preferences` persists `budget: 5000` to PostgreSQL and refreshes UI state, then Genie confirms `"Updated your budget to ₹5,000"`.

---

## 3. Goal-Aware Nutrition Ranking Changes (`plan_day_meals`)

* **Root Cause:** `plan_day_meals` previously picked the first candidate matching broad regexes (including `/chaat/`), which allowed `Fruit Custard`, `Pav Bhaji`, and `Pani Puri` into high-protein plans.
* **Fix Implemented:**
  * Upgraded `plan_day_meals` in [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts) to compute `estimateMacroRanges(dish)` for up to `250` open, diet-safe, allergen-free candidates.
  * When `goal === "high_protein"`, explicitly excludes low-protein sweets/fried snacks (`custard`, `gulab jamun`, `pani puri`, `pav bhaji`, `samosa`, `chikki`, etc.) and scores candidates by `proteinGramsMin/Max` + `high_protein` fitness tags + protein-rich dish keywords (`paneer`, `dal`, `chana`, `rajma`, `soy`, `tofu`, `egg`, `chicken`, `fish`, `tikka`, `sprouts`).
  * Returns per-dish `proteinLabel` (`~X–Yg protein est.`), `kcalMin/Max`, and day-level `totalEstimatedProteinMin/Max` + `totalEstimatedKcalMin/Max`, rendered directly in [`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx).

---

## 4. Single Approved Male Voice Configuration

* **Approved Voice:** `en-IN-PrabhatNeural` (Microsoft Edge TTS, Indian English male voice) at `+0%` rate.
* **Enforcement:** Locked in [`tts_service/edge_tts_worker.py`](tts_service/edge_tts_worker.py), [`src/lib/tts-constants.ts`](src/lib/tts-constants.ts), and [`src/lib/tts.ts`](src/lib/tts.ts) (`z.literal("en-IN-PrabhatNeural")`). Disallowed voices (`en-IN-NeerjaNeural`, `hi-IN-SwaraNeural`, etc.) return HTTP `400`. Zero `window.speechSynthesis` fallback remains.

---

## 5. Files Changed

* [`src/lib/multilingual-voice.ts`](src/lib/multilingual-voice.ts)
* [`src/lib/intelligence.ts`](src/lib/intelligence.ts)
* [`src/lib/voice-control.ts`](src/lib/voice-control.ts)
* [`src/lib/tts-constants.ts`](src/lib/tts-constants.ts)
* [`tts_service/edge_tts_worker.py`](tts_service/edge_tts_worker.py)
* [`tts_service/test_edge_tts_worker.py`](tts_service/test_edge_tts_worker.py)
* [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts)
* [`src/app/page.tsx`](src/app/page.tsx)
* [`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx)
* [`tests/phase_multilingual_voice.test.ts`](tests/phase_multilingual_voice.test.ts)
* [`tests/phase_tts_voice.test.ts`](tests/phase_tts_voice.test.ts)
* [`tests/phase_realtime_voice.test.ts`](tests/phase_realtime_voice.test.ts)
* [`tests/e2e/voice_tts.spec.ts`](tests/e2e/voice_tts.spec.ts)
* [`tests/e2e/voice_realtime_streaming.spec.ts`](tests/e2e/voice_realtime_streaming.spec.ts)

---

## 6. Test Results

* **Python Unit Tests (`tts_service/test_edge_tts_worker.py`):** **6/6 PASS** (`0.044s`, exit `0`).
* **TypeScript Typecheck (`npm run typecheck`):** **PASS** (exit `0`).
* **Full Unit Test Suite (`npm test`):** **21/21 test files passed** (exit `0`), including `phase_multilingual_voice.test.ts`, `phase_tts_voice.test.ts`, and `phase_realtime_voice.test.ts`.
* **Guardrails (`npm run eval -- --mode=guardrails`):** **64/64 PASS** (exit `0`, 100.0%).
* **Production Build (`npm run build`):** **PASS** (exit `0`, 41 static/dynamic pages).
* **Playwright Voice E2E (`npx playwright test voice_realtime_streaming.spec.ts voice_tts.spec.ts voice_agent.spec.ts --config=playwright.responsive.config.ts`):** **2/6 passed, 4 failed** in the latest run:
  * **PASS:** Customer Voice Mode (`en-IN-PrabhatNeural` enforcement, no voice/speed dropdowns, Voice OFF, Replay, graceful retry on failure) & Partner Voice OS (`en-IN-PrabhatNeural`).
  * **FAIL (External Connectivity):** 3 tests hit transient Supabase pooler `500` on `/api/auth/guest?demo=1` / `/api/partner/demo`, and live `POST /api/voice/synthesize` hit `504` (`wss://speech.platform.bing.com` upstream connection timeout in this environment).
