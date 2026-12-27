# TWIGGY GENIE — REAL-TIME LOW-LATENCY VOICE CONVERSATION REPORT

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Original Architecture & Measured Bottlenecks

Prior to this upgrade, the voice pipeline operated in strict request-response stages:
1. **Speech Input:** Browser `SpeechRecognition` waited for final endpointing (`2–3s` silence tail) with no interim transcript feedback.
2. **Pre-Prompt DB Enrichment (`/api/chat`):** `buildTasteDna` + cart/grocery queries ran unconditionally before `streamText()`, stalling first-token generation whenever the remote Supabase pooler (`aws-1-eu-west-1.pooler.supabase.com:5432`) had high latency.
3. **Full-Response Buffering Before TTS:** `GenieCoPilot` waited for `isLoading === false` (the entire Gemini reply) before making a single `/api/voice/synthesize` request.
4. **Per-Request Python Cold-Start:** Each `/api/voice/synthesize` call spawned a fresh `.venv` Python process (`~700–1200ms` import/startup overhead on Windows) before connecting to `edge-tts`.

---

## 2. Upgraded Real-Time Architecture

```text
Mic (interimResults=true + 750ms silence endpointing + Barge-in stop())
  → Live Interim Caption in Chat Input Live Voice Bar
  → POST /api/chat (800ms Voice Mode DB enrichment cap + Gemini 3.1 Flash Lite streaming, thinkingBudget=0)
  → Incremental Sentence Splitter (extractCompletedSentences)
  → Parallel Prefetch Queue → POST /api/voice/synthesize (en-IN-NeerjaNeural, +0%)
  → Persistent Python edge-tts --server Worker (zero per-request cold start)
  → Sequential HTMLAudioElement Playback Queue (starts on Sentence 1 while Gemini streams Sentence 2+)
  → Continuous Loop: auto-reopens Mic 220ms after final audio chunk finishes
```

### Key Upgrades
* **Chat-Integrated Hands-Free Voice ([`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx)):** Added a Mic toggle button (`Start live voice chat`) directly inside the chat input bar plus a compact Live Voice Bar above it, allowing users to talk hands-free while viewing chat messages and tool cards.
* **Incremental Sentence Streaming & Sequential Queue ([`src/lib/voice-latency.ts`](src/lib/voice-latency.ts), [`src/components/GenieCoPilot.tsx`](src/components/GenieCoPilot.tsx)):** `extractCompletedSentences()` dispatches completed sentences (`>= 12` chars) to `/api/voice/synthesize` while `isLoading === true`, overlapping TTS synthesis with Gemini token streaming.
* **Persistent Python Worker ([`tts_service/edge_tts_worker.py`](tts_service/edge_tts_worker.py), [`src/lib/tts.ts`](src/lib/tts.ts)):** Added `--server` line-delimited JSON mode and a warm `globalThis.__twiggyTtsWorker` process pool in `EdgeTtsPythonProvider`.
* **Fast `/api/chat` Voice Path ([`src/app/api/chat/route.ts`](src/app/api/chat/route.ts)):** Raced pre-prompt DB enrichment against an `800ms` timeout when `voiceMode` is active, and added spoken tool-acknowledgement guidance.
* **Barge-In & Stale-Turn Rejection:** Starting speech aborts active generation (`useChat().stop()`), aborts in-flight TTS fetches (`AbortController`), clears queued audio, increments `speechSeqRef`, and tracks a fresh `turnId`.
* **Latency Instrumentation ([`src/lib/voice-latency.ts`](src/lib/voice-latency.ts)):** `VoiceLatencyRecorder` records `speechStartAt`, `speechEndAt`, `finalTranscriptAt`, `aiRequestStartAt`, `firstTokenAt`, `firstSentenceAt`, `firstTtsRequestAt`, `firstAudioBytesAt`, `firstPlaybackAt`, `toolStartAt`, `toolEndAt`, and `completedAt`, computing per-turn and P50/P95 metrics without logging PII or raw audio.
* **Single-Voice Enforcement:** Locked exclusively to `en-IN-NeerjaNeural` (`+0%`) with zero `window.speechSynthesis` fallback.

---

## 3. Model & TTS Configuration

* **LLM:** `gemini-3.1-flash-lite` (via `@ai-sdk/google`, `streamText`, `thinkingConfig: { thinkingBudget: 0 }`)
* **TTS Engine:** `edge-tts==7.4.3` in project-local `.venv` (Python `3.13.9`), persistent `--server` worker
* **Approved Voice:** `en-IN-NeerjaNeural` (`+0%`, `audio/mpeg`)

---

## 4. Verification Results

* **Python Unit Tests (`.\.venv\Scripts\python.exe -m unittest discover -s tts_service -p "test_*.py" -v`):** **6/6 PASS** (`0.041s`, exit `0`)
* **TypeScript Typecheck (`npm run typecheck`):** **PASS** (exit `0`)
* **Full Unit Test Suite (`npm test`):** **20/20 test files passed** (exit `0`), including [`tests/phase_realtime_voice.test.ts`](tests/phase_realtime_voice.test.ts) (incremental sentence splitting, `VoiceLatencyRecorder` P50/P95 calculations, sequential single-voice enforcement)
* **Guardrails (`npm run eval -- --mode=guardrails`):** **64/64 PASS** (exit `0`, 100.0% pass rate)
* **Production Build (`npm run build`):** **PASS** (exit `0`, 41 static/dynamic pages)
* **Playwright Voice E2E (`npx playwright test voice_realtime_streaming.spec.ts voice_tts.spec.ts voice_agent.spec.ts --config=playwright.responsive.config.ts`):** **6/6 PASS** (`1.2m`, exit `0`):
  * `voice_agent.spec.ts` (2/2 PASS): Partner Voice OS + Customer Voice Control
  * `voice_realtime_streaming.spec.ts` (1/1 PASS): Verified chat-box `Start live voice chat` stays in Chat view, shows Live Voice Bar, and calls `/api/voice/synthesize` (`en-IN-NeerjaNeural`) on streamed sentence 1 before full stream completion
  * `voice_tts.spec.ts` (3/3 PASS): Live `POST /api/voice/synthesize` returning real `audio/mpeg` MP3 bytes + Customer & Partner single-voice E2E

---

## 5. Known Limitations

* **Browser SpeechRecognition Availability:** Continuous interim recognition relies on Chromium's `SpeechRecognition` / `webkitSpeechRecognition`; browsers without it fall back to text input and quick preset buttons.
* **External Network Latency:** End-to-end live voice latency still depends on upstream network round-trips to `generativelanguage.googleapis.com`, `speech.platform.bing.com` (Edge TTS), and Supabase PostgreSQL.
