# TWIGGY GENIE — MULTILINGUAL VOICE INTELLIGENCE REPORT (ENGLISH, HINDI & HINGLISH)

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Multilingual Architecture

* **Language Modes (`src/lib/intelligence.ts`):** `Auto` (default), `English` (`en`), `Hinglish` (`hinglish`), and `Hindi` (`hi`, Devanagari).
* **Language Detection:** `detectLanguage()` detects Devanagari (`\u0900-\u097F`) for Hindi, expanded Romanized Hindi markers (`badha`, `hazaar`, `sasta`, `dusra`, `daalo`, `pichla`, `kholo`, `paanch`, etc.) for Hinglish, and defaults to English otherwise. Manual language selection sets the reply language preference without disabling comprehension of other languages.
* **Canonical Intent & Number Extraction ([`src/lib/multilingual-voice.ts`](src/lib/multilingual-voice.ts)):**
  * `parseSpokenAmountInr()` extracts amounts from digits (`5000`, `₹5,000`), English words (`five thousand`, `three hundred`), Roman Hindi (`paanch hazaar`, `do sau`), and Devanagari (`पांच हजार`).
  * `resolveMultilingualVoiceIntent()` maps English, Hindi, and Hinglish utterances to 11 canonical intents (`UPDATE_BUDGET`, `GET_MEAL_PLAN`, `CHANGE_DIETARY_PREFERENCE`, `SET_NUTRITION_GOAL`, `SEARCH_FOOD`, `ADD_TO_CART`, `VIEW_CART`, `PLACE_ORDER`, `NAVIGATE_APP`, `QUERY_ORDER`, `GENERAL_CONVERSATION`).

---

## 2. Tested Utterances & Resolved Intents (`tests/phase_multilingual_voice.test.ts`)

| Utterance | Language | Resolved Intent | Extracted Entities |
| --- | --- | --- | --- |
| `"5000 ka"` (after budget turn) | Hinglish / Context | `UPDATE_BUDGET` | `amountInr: 5000` |
| `"Increase my budget to 5000"` | English | `UPDATE_BUDGET` | `amountInr: 5000` |
| `"Budget paanch hazaar set karna"` | Hinglish | `UPDATE_BUDGET` | `amountInr: 5000` |
| `"मेरा बजट पांच हजार कर दो"` | Hindi (Devanagari) | `detectLanguage -> hi`, `parseSpokenAmountInr -> 5000` | `amountInr: 5000` |
| `"Mujhe kuch high protein options dikhao"` | Hinglish | `SEARCH_FOOD` | — |
| `"Dusra wala add karo"` | Hinglish | `ADD_TO_CART` | Ordinal 2nd reference |
| `"Pichla order kahan tak pahucha?"` | Hinglish | `QUERY_ORDER` | — |
| `"Analytics kholo aur last month se compare karo"` | Hinglish | `NAVIGATE_APP` | Analytics target |

---

## 3. Single Male Voice (`en-IN-PrabhatNeural`) & Live Audio Observation

* **Configured Voice:** `en-IN-PrabhatNeural` (single server-approved voice, no female fallback).
* **Live Synthesis Status in This Environment:** Direct `edge_tts.Communicate.stream()` calls to `wss://speech.platform.bing.com` timed out (`ConnectionTimeoutError` / HTTP `504`) during the latest test run, so live Devanagari vs Roman-Hindi pronunciation quality for `en-IN-PrabhatNeural` could **not** be auditorily verified in this session.
* **Technical Note for Hindi Pronunciation:** `en-IN-PrabhatNeural` is an Indian English neural voice; while it handles Indian English and Romanized Hinglish terms (`paneer`, `rupaye`, `budget`), pure Devanagari script (`हिंदी`) is typically pronounced more naturally by `hi-IN-MadhurNeural` (male Hindi). Per the single-voice requirement, `en-IN-PrabhatNeural` remains locked; if Devanagari pronunciation is found suboptimal once `speech.platform.bing.com` is reachable, a recommended solution is either switching the single voice to a bilingual neural model or normalizing Devanagari replies into clean Hinglish/Latin script when `en-IN-PrabhatNeural` is active.

---

## 4. Known Limitations

* Browser `SpeechRecognition` (`en-IN` / `hi-IN`) accuracy for mixed code-switching varies across browsers/OSes and cannot be tested for live microphone acoustics in headless Chromium.
* Upstream network reachability to `wss://speech.platform.bing.com` and `aws-1-eu-west-1.pooler.supabase.com:5432` intermittently timed out in this environment.
