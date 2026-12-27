# TWIGGY GENIE — EDGE TTS VOICE INTEGRATION REPORT (SINGLE-VOICE CONFIGURATION)

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Single-Voice Configuration (`en-IN-NeerjaNeural`)

* **Single Server-Approved Voice:** `en-IN-NeerjaNeural` (Microsoft Edge TTS, Indian English female voice) at normal conversational speed (`+0%`).
* **Removed Voices & Selectors:**
  * Removed `en-IN-PrabhatNeural`, `hi-IN-SwaraNeural`, and legacy `VoiceOrb.tsx` personas (`Friday`, `Jarvis`, `Desi Genie`).
  * Removed the voice-selection dropdown and speed-selection dropdown from [`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx) and persona pills from [`src/components/VoiceOrb.tsx`](src/components/VoiceOrb.tsx).
  * Removed all `window.speechSynthesis` browser fallbacks so the application never silently switches to a different browser voice if Edge TTS fails; instead, it displays a graceful retry prompt (`"Voice audio unavailable — tap Replay to retry"`).
* **Python Environment:** Python `3.13.9` in project-local `.venv/` with `edge-tts==7.4.3` ([`requirements.txt`](requirements.txt)).

---

## 2. Files Changed

* [`tts_service/edge_tts_worker.py`](tts_service/edge_tts_worker.py) — Restricted `ALLOWED_VOICES` to `frozenset({"en-IN-NeerjaNeural"})` (`DEFAULT_VOICE = "en-IN-NeerjaNeural"`).
* [`tts_service/test_edge_tts_worker.py`](tts_service/test_edge_tts_worker.py) — Updated Python unit tests to assert `en-IN-NeerjaNeural` only and rejection of `en-IN-PrabhatNeural`, `hi-IN-SwaraNeural`, and `en-US-FakeVoice`.
* [`src/lib/tts-constants.ts`](src/lib/tts-constants.ts) — Defined `SINGLE_TTS_VOICE = "en-IN-NeerjaNeural"` (`ALLOWED_TTS_VOICES = [SINGLE_TTS_VOICE]`), removed multi-voice labels and speed options, kept `cleanTextForBrowserSpeech`.
* [`src/lib/tts.ts`](src/lib/tts.ts) — Locked `TtsSynthesizeSchema` to `voice: z.literal("en-IN-NeerjaNeural")` and `rate: z.union([z.literal(1), z.literal("+0%")])`, preserving PII/markup redaction (`sanitizeTextForTts`), `TtsProvider` abstraction, and bounded concurrency (`4`).
* [`src/app/api/voice/synthesize/route.ts`](src/app/api/voice/synthesize/route.ts) — Preserved authentication (`getAuthenticatedUser`), rate limiting (`20` req/min), Zod validation (`400` on any other voice), `audio/mpeg` output, and `Cache-Control: no-store, no-cache, must-revalidate, private`.
* [`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx) — Locked speech synthesis to `SINGLE_TTS_VOICE` (`en-IN-NeerjaNeural`, `+0%`), removed voice/speed `<select>` controls and `window.speechSynthesis` fallback, kept `Voice ON/OFF`, `Mute/Unmute`, `Replay last response`, `Stop voice`, and `AbortController` + `Audio` cleanup for both Customer and Partner modes.
* [`src/components/VoiceOrb.tsx`](src/components/VoiceOrb.tsx) — Removed `PERSONAS` (`Friday`, `Jarvis`, `Desi Genie`) and `window.speechSynthesis`; routed speech exclusively through `POST /api/voice/synthesize` with `en-IN-NeerjaNeural`.
* [`tests/phase_tts_voice.test.ts`](tests/phase_tts_voice.test.ts) & [`tests/e2e/voice_tts.spec.ts`](tests/e2e/voice_tts.spec.ts) — Updated assertions for single-voice enforcement, absence of voice/speed dropdowns, and graceful retry on TTS failure.

---

## 3. Verification Results

* **Legacy Voice / `speechSynthesis` Repo Search (`Select-String`):** **0 matches** in `src/lib/*`, `src/components/*`, `src/app/api/voice/synthesize/*`, and `tts_service/edge_tts_worker.py`.
* **Python Unit Tests (`.\.venv\Scripts\python.exe -m unittest discover -s tts_service -p "test_*.py" -v`):** **6/6 PASS** (`0.122s`, exit `0`).
* **TypeScript Typecheck (`npm run typecheck`):** **PASS** (exit `0`).
* **Full Unit Test Suite (`npm test`):** **19/19 test files passed** (exit `0`), including `tests/phase_tts_voice.test.ts`.
* **Guardrails (`npm run eval -- --mode=guardrails`):** **64/64 PASS** (exit `0`, 100.0% pass rate).
* **Production Build (`npm run build`):** **PASS** (exit `0`, 41 static/dynamic pages including `/api/voice/synthesize`).
* **Playwright E2E (`npx playwright test voice_tts.spec.ts voice_agent.spec.ts --config=playwright.responsive.config.ts`):** **0/5 passed (BLOCKED by database connectivity)** — all 5 browser tests failed at login/guest session provisioning (`/api/auth/guest?demo=1` and `/api/partner/demo` returning `500`) because the local dev server could not reach `aws-1-eu-west-1.pooler.supabase.com:5432` (`PrismaClientInitializationError` / `P1001`).

---

## 4. Known Limitations

* **Remote Database Dependency for E2E Auth:** `/api/auth/guest`, `/api/partner/demo`, and `getAuthenticatedUser` require PostgreSQL connectivity (`aws-1-eu-west-1.pooler.supabase.com:5432`), so live browser E2E runs cannot complete when the remote Supabase pooler is unreachable.
* **Unofficial Speech Service:** `edge-tts` relies on Microsoft's online Edge Read Aloud endpoint; `TtsProvider` in `src/lib/tts.ts` allows swapping to an enterprise TTS API later without changing frontend or route contracts.
