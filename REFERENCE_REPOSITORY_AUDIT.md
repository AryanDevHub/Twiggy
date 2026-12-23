# Twiggy Genie — Open-Source Repository Intelligence Audit

> **Audit Scope & Integrity:** All 6 reference repositories were shallow-cloned and inspected at source-code level in an isolated scratch directory. No external source files were copied, no dependencies were installed, and no Twiggy Genie application code, Prisma schema, or MCP tool contracts were modified.

---

## 1. Repository-by-Repository Analysis

### 1.1 `NutriGenie-Ai` (HimanshuMohanty-Git24)
- **Status:** Accessible (4 files)
- **Stack:** Python, Streamlit, `google-generativeai`, Pillow (`PIL`)
- **Key Files Inspected:** `app.py`, `requirements.txt`, `README.md`
- **Verified Findings:**
  - Single-file Streamlit app (`app.py`) accepting either file upload or camera capture (`st.camera_input`) and forwarding bytes to `gemini-pro-vision` (`generate_content`).
  - Uses a structured plain-text prompt (`app.py:73-97`) requesting: `FOOD ITEMS AND CALORIES`, `TOTAL CALORIES`, `NUTRITIONAL ANALYSIS` (`Carbohydrates %`, `Protein %`, `Fat %`), and `RECOMMENDATION`.
  - **Notable gaps/risks:** No uncertainty framing (outputs exact single numbers like `XXX calories` with no range or disclaimer), uses deprecated `gemini-pro-vision` model, zero error handling on `FileNotFoundError` / JSON parsing, and `requirements.txt` lists unused packages (`langchain`, `PyPDF2`, `chromadb`, `faiss-cpu`).
- **Reusable Pattern:** Structured prompt template separating per-item breakdown → meal total → macro ratios → qualitative health recommendation (reimplemented with **honest estimated ranges**, never exact fake numbers).

---

### 1.2 `AI-Chef-Mate-FYP` (pranav-0309)
- **Status:** Accessible (89 files)
- **Stack:** Next.js `15.2.4`, React 19, Tailwind v4, Radix/shadcn UI, Zod, Supabase SSR, plus a separate Python FastAPI backend (`api/main.py`) using CrewAI, `sentence-transformers` (`all-MiniLM-L6-v2`), Qdrant, Cohere embeddings, and SambaNova Llama 3.3 70B.
- **Key Files Inspected:** `package.json`, `api/main.py` (lines 1–160), `src/app/api/analyze-food-macros/route.ts`, `src/app/api/identify-ingredients/route.ts`, `src/app/api/save-macros/route.ts`, `src/app/api/chat/route.ts`
- **Verified Findings:**
  - Next.js routes act as thin proxies forwarding to a separate FastAPI server (`http://127.0.0.1:8000`).
  - **Defensive IPv4 localhost note:** `identify-ingredients/route.ts:7` explicitly uses `127.0.0.1` instead of `localhost` to avoid IPv6 `::1` failures.
  - **Health-check + timeout pattern:** `isFastAPIAvailable()` (`identify-ingredients/route.ts:10-39`) wraps `/health` with `AbortController` (5s timeout).
  - **Macro sanitization:** `save-macros/route.ts:18-24` explicitly rounds `calories`, `proteins`, `fats`, and `carbs` to integers before persistence.
  - **Critical anti-pattern to reject:** When FastAPI is unreachable, `analyze-food-macros/route.ts:27-35` returns `{ success: true, macros: { calories: 0, ... } }`, `save-macros/route.ts:66-69` returns simulated `{ success: true }`, and `identify-ingredients/route.ts:116-143` returns **random mock ingredients** (`mockIdentifyIngredients`). **Never silently fake success or fabricate data.**
  - **Multi-service overhead:** CrewAI + PyTorch + Qdrant + Cohere + SambaNova is far too heavy for a single Next.js deployment.

---

### 1.3 `swiggy-voice-ai-agent-videosdk-mcp` (DeepBhupatkar)
- **Status:** Accessible (11 files)
- **Stack:** Python, `videosdk-agents`, Deepgram STT, Cartesia TTS, Silero VAD, `TurnV2`, Google LLM, official `mcp` client SDK.
- **Key Files Inspected:** `instructions.py`, `swiggy_mcp.py`, `swiggy_agent_one.py`, `requirement.txt`
- **Verified Findings:**
  - **Gold-standard voice UX prompt (`instructions.py:1-154`):**
    - *"Keep responses concise and voice-friendly (2–3 short sentences max per turn). Never dump long lists — summarize the top 2–3 options and ask if the user wants more."*
    - *"Ask for ONE piece of missing information at a time."*
    - *"Say prices as 'two hundred and fifty rupees' not symbols."*
    - *"No markdown, no bullet points, no special characters"* in spoken replies.
    - Explicit ordered workflow: Intent → Address → Search → Menu → Add → Review → Checkout Confirm → Track.
    - Explicit anti-hallucination rule: *"If a tool call returns an error or empty result, tell the user honestly and suggest alternatives."*
  - **Google LLM Schema Sanitizer (`swiggy_mcp.py:199-217`):** `_sanitize_schema()` recursively normalizes list-typed JSON schema `type` fields and converts enum values to strings for Google Gemini tool compatibility.
  - **Unified MCP Adapter (`swiggy_mcp.py:239-348`):** Deduplicates tool names across sessions and caches tool definitions.
  - **Heavy voice stack to reject:** VideoSDK + Deepgram + Cartesia + Silero VAD requires 4 extra paid API keys and a separate Python worker process.

---

### 1.4 `AI-Food-Recommendation-System-` (isikakd)
- **Status:** Accessible (19 files)
- **Stack:** Pure Python standard library (`http.server.BaseHTTPRequestHandler`), Ollama local LLM (`urllib.request`), vanilla HTML/CSS/JS frontend.
- **Key Files Inspected:** `ai/prompts.py`, `ai/client.py`, `routes/handler.py`, `requirements.txt`
- **Verified Findings:**
  - **Zero-dependency structured JSON cleaner (`ai/client.py:50-59`):** Strips markdown code fences (` ```json ... ``` `) before `json.loads`.
  - **Health probe (`ai/client.py:61-71`):** Clean 3-second `/api/tags` availability check.
  - **Minimalist recipe prompt (`ai/prompts.py`):** Structured JSON schema with `meal`, `diet`, `cuisine`, and fridge-ingredient mode. (Turkish-language prompts; local Ollama only.)
  - **No real recommendation ranking, DB, or safety layer.** Good reminder of clean JSON fence stripping, not a stack to adopt.

---

### 1.5 `swiggy-party-agent` (Siddhant-K-code)
- **Status:** Accessible (13 files)
- **Stack:** **TypeScript + Node.js >=20**, Vercel AI SDK (`ai@^4.0.0`), `@modelcontextprotocol/sdk@^1.0.0`, Zod `^3.23.8`, `csv-parse`, `inquirer`, `chalk`, `ora`. *(Closest tech match to Twiggy Genie!)*
- **Key Files Inspected:** `package.json`, `src/types.ts`, `src/parser.ts`, `src/agent.ts`, `src/cli.ts`
- **Verified Findings:**
  - **Cleanest Group Ordering Architecture:**
    - `TeamMember` type (`src/types.ts:1-7`): `name`, `dietaryRestrictions[]`, `cuisinePreferences[]`, `dishPreferences[]`, `spiceLevel`.
    - `normaliseDiet()` & `normaliseSpice()` (`src/parser.ts:15-35`): canonicalizes messy free-text tags (`veg`/`vegetarian`, `jain`, `no-peanuts`, `eggetarian`, `mild`/`medium`/`spicy`).
    - `buildGroupSummary()` (`src/parser.ts:84-117`): computes mixed veg + non-veg group requirements so the agent picks a restaurant that satisfies **everyone**.
    - `splitIntoGroups()` (`src/parser.ts:121-134`): splits a large group into multiple carts that respect a hard ₹ cart cap (`maxBudgetPerPerson`, default cap `₹5,000`).
  - **Critical Separation of Powers (`src/agent.ts:11, 45, 180-222`):**
    - Cart-building agent is **forbidden** from calling `place_food_order`.
    - Placement runs only in a separate `placeOrder()` function **after explicit confirmation**, with a **check-then-retry idempotency rule** (*"If place_food_order returns 5xx or network error, call get_food_orders to check if the order went through before retrying."*).
  - **Explicit per-member cart item allocation (`src/types.ts:21-28`):** Tracks `memberName`, `dish`, `restaurantItem`, `itemId`, `quantity`, `price`.

---

### 1.6 `Food-Ordering-App` (SohamShinde160)
- **Status:** Accessible (43 files)
- **Stack:** React 18, Parcel 2, Redux Toolkit, React Router v6, Tailwind CSS 3, Jest.
- **Key Files Inspected:** `package.json`, `src/utilis/cartSlice.js`, `src/components/Body.js`
- **Verified Findings:**
  - Educational React project (`"description": "These is Namaste React Episode 13 - Time for the Test"`).
  - Basic Redux Toolkit slice (`cartSlice.js`: `addItem`, `removeItem`, `clearCart` — no quantity tracking, no persistence, no restaurant isolation).
  - Calls Swiggy's unofficial live web endpoint directly from the browser (`Body.js:25`), which breaks on CORS/anti-bot checks.
  - **Known bug in `Body.js:72-74`:** `.filter((res) => { res.info.name.toLowerCase().includes(...) })` is missing a `return` statement!
  - **Useful pattern:** Dedicated `useOnlineStatus` hook + Jest/RTL test structure + clean `Shimmer` skeleton pattern (Twiggy Genie already has skeletons in `src/app/page.tsx` and `MenuModal.tsx`).

---

## 2. Feature Comparison Matrix (Verified Source-Code Findings vs. Twiggy Genie)

| Capability | NutriGenie-Ai | AI-Chef-Mate-FYP | swiggy-voice-ai | AI-Food-Rec | swiggy-party-agent | Food-Ordering-App | **Twiggy Genie (Current)** |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Next.js 15 / TypeScript | — | ✅ | — | — | ✅ (CLI TS) | — (JS) | **✅** |
| Official MCP Server | — | — | Client only | — | Client only | — | **✅ 8 tools** |
| Deterministic Policy Engine | — | — | Prompt only | — | Prompt + cap | — | **✅ Code-level** |
| Diet / Allergen Hard Block | — | Prompt | — | Prompt | Prompt | — | **✅ DB + Policy** |
| SHA-256 `confirmation_id` Lock | — | — | — | — | Separate call | — | **✅ 5-min TTL** |
| Prompt-Injection Defense | — | — | — | — | — | — | **✅ 2-layer XML** |
| Voice Interaction | — | — | ✅ Deepgram/Cartesia | — | — | — | **✅ Web Speech + Aura** |
| Voice-Friendly Pricing/Rules | — | — | **✅ Strong prompt** | — | — | — | Partial |
| Estimated Calorie / Macros | Prompt only | FastAPI proxy | — | Prompt only | — | — | **✅ Heuristic `est.`** |
| Multi-Person Group Planner | — | — | — | — | **✅ Best-in-class** | — | Not yet |
| Check-Then-Retry Idempotency | — | — | — | — | **✅ Strong pattern** | — | Not yet |
| JSON Fence Sanitizer | — | — | — | **✅ Clean regex** | ✅ Regex extract | — | Zod-typed |
| Offline Status Detection | — | Health probe | — | Health probe | — | ✅ Hook | Not yet |

---

## 3. Recommended Reusable Engineering Patterns (Exact Mapping to Twiggy Genie)

### Pattern 1 — Voice-First Output Rules & Verbal Price Formatting (**P0**)
- **Source:** `swiggy-voice-ai-agent-videosdk-mcp` (`instructions.py:6-8, 18, 67, 136-145`)
- **What code does:** Forces 2–3 short sentences, no markdown/bullets/symbols in spoken mode, verbalizes prices (`"two hundred and fifty rupees"`), asks **one** missing question at a time.
- **Why useful:** Right now our `speakReply()` strips markdown characters client-side, but the LLM still occasionally emits bullet lists or `₹` symbols that sound awkward in TTS.
- **Reimplement in:** `src/app/api/chat/route.ts` (inside `buildSystemPrompt`, conditional on `voiceMode: true` or compact spoken summary) + `src/components/GenieCoPilot.tsx` (pass `voiceMode: viewMode === "voice"`).
- **Dependencies:** None. **Complexity:** Low (1 hour). **Risk:** None.

### Pattern 2 — Check-Then-Retry Idempotency Guard for `place_order` (**P0**)
- **Source:** `swiggy-party-agent` (`src/agent.ts:208`)
- **What code does:** If `place_food_order` encounters a `5xx`/network error, check existing orders before retrying so a user is never double-charged.
- **Why useful:** Protects against transient Supabase `P1001`/`P1017` pooler hiccups when a user taps **Place Order** twice.
- **Reimplement in:** `src/app/page.tsx` (`handlePlaceOrder`) & `src/app/api/chat/route.ts` system prompt (if `place_order` throws network error, call `fetchOrders()` / `track_order` before allowing retry).
- **Dependencies:** None. **Complexity:** Low (1–2 hours). **Risk:** Low.

### Pattern 3 — Pure-TS Group Ordering Helper (No New MCP Tools / No Schema Change!) (**P1**)
- **Source:** `swiggy-party-agent` (`src/types.ts`, `src/parser.ts:15-134`)
- **What code does:** Normalizes member diets/spice (`normaliseDiet`, `normaliseSpice`), builds mixed-group summary (`buildGroupSummary`), and partitions large groups under a hard ₹ cap (`splitIntoGroups`).
- **Why useful:** Unlocks a genuinely impressive **"Party / Team Split Mode"** inside Genie without modifying `prisma/` or adding a 9th MCP tool — just compose multiple dishes from one restaurant inside the existing `add_to_cart` + `preview_order` flow!
- **Reimplement in:** New pure helper `src/lib/group-planner.ts` + optional quick preset / collapsible mini-builder inside `src/components/GenieCoPilot.tsx`.
- **Dependencies:** None (skip `csv-parse`, `inquirer`, `chalk`, `ora`). **Complexity:** Medium (3–4 hours). **Risk:** Low (ensure every individual member's dish passes `validateDishForUser` before adding).

### Pattern 4 — Structured Nutrition Breakdown Card (Honest Ranges) (**P1**)
- **Source:** `NutriGenie-Ai` (`app.py:73-97`) & `AI-Chef-Mate-FYP` (`save-macros/route.ts:18-24`)
- **What code does:** Breaks meal nutrition into per-item → total → macro ratio summary and rounds numeric values cleanly to integers.
- **Why useful:** Upgrades our existing `estimateDishNutrition()` in `src/lib/intelligence.ts` to also sum a **Cart Total Estimated Calorie Range** (`~680–940 kcal est. across 2 items`) inside `CartDrawer.tsx` — clearly labeled *illustrative estimate only*!
- **Reimplement in:** `src/lib/intelligence.ts` (`estimateCartNutrition`) + subtle summary line in `src/components/CartDrawer.tsx`.
- **Dependencies:** None. **Complexity:** Low (1–2 hours). **Risk:** Low (must keep disclaimer visible so estimates are never confused with lab-verified macros).

### Pattern 5 — Network / Offline Status Banner Hook (**P1**)
- **Source:** `Food-Ordering-App` (`src/utilis/useOnlineStatus.js`) + `AI-Food-Recommendation-System-` (`ai/client.py:61-71`)
- **What code does:** Detects browser offline state (`navigator.onLine` + `online`/`offline` events) and cleanly warns the user instead of firing failing API calls.
- **Why useful:** Eliminates confusing console errors when a demo venue's Wi-Fi drops temporarily.
- **Reimplement in:** `src/hooks/useOnlineStatus.ts` + subtle non-blocking offline pill in `src/app/page.tsx`.
- **Dependencies:** None. **Complexity:** Low (30 min). **Risk:** None.

### Pattern 6 — Reusable JSON Fence Stripper Utility (**P2**)
- **Source:** `AI-Food-Recommendation-System-` (`ai/client.py:50-59`)
- **What code does:** Strips ` ```json ... ``` ` wrappers before parsing structured LLM responses.
- **Why useful:** Useful defensive helper if we ever parse structured meal-plan JSON from Gemini text.
- **Reimplement in:** `src/lib/intelligence.ts` (`parseLlmJson<T>`).
- **Dependencies:** None. **Complexity:** Trivial (15 min). **Risk:** None.

### Pattern 7 — Explainable Score Function for Restaurant/Dish Ranking (**P2**)
- **Source:** Synthesized from `swiggy-party-agent` (`src/agent.ts:32-38`) + `AI-Chef-Mate-FYP` (`api/main.py:89-97`). *(Recommendation, not copied code.)*
- **What it does:** Deterministic TypeScript ranker weighting diet safety, budget fit, ETA speed, rating, and active Fuel/Mood context, returning a plain-English `why` string for every recommendation.
- **Reimplement in:** `src/lib/intelligence.ts` (`rankDishesForContext`).
- **Dependencies:** None. **Complexity:** Low-Medium (2 hours). **Risk:** None.

---

## 4. What to Reject & Dependencies to Avoid

| Item / Dependency | Source Repo | Why Reject |
| --- | --- | --- |
| Silent mock fallbacks returning `success: true` or random ingredients | `AI-Chef-Mate-FYP` | **Dangerous anti-pattern** — violates trust & safety rules; always surface real errors honestly. |
| Separate Python FastAPI + CrewAI + PyTorch + Qdrant + Cohere stack | `AI-Chef-Mate-FYP` | Huge infra/deploy overhead; unnecessary when Next.js + Supabase + Gemini 3.1 already handle everything cleanly. |
| VideoSDK + Deepgram + Cartesia + Silero VAD pipeline | `swiggy-voice-ai-agent-videosdk-mcp` | Adds 4 paid external APIs and a separate Python worker process; browser Web Speech + fallback chips already work. |
| Local Ollama HTTP server | `AI-Food-Recommendation-System-` | Cannot deploy cleanly on Vercel serverless for judges. |
| Calling Swiggy's unofficial web API from browser (`Body.js:25`) | `Food-Ordering-App` | Breaks on CORS/anti-bot checks and violates the competition dataset contract (`R001`–`R120`, `D0001`–`D3000`). |
| Redux Toolkit (`@reduxjs/toolkit`, `react-redux`) | `Food-Ordering-App` | Redundant — our cart & orders live in PostgreSQL/Supabase as the single source of truth. |
| `csv-parse`, `inquirer`, `chalk`, `ora` | `swiggy-party-agent` | CLI-only packages; unnecessary in a Next.js web app. |
| `streamlit`, `langchain`, `chromadb`, `faiss-cpu`, `PyPDF2` | `NutriGenie-Ai` | Unused Python packages unrelated to our TS stack. |

---

## 5. Security Considerations
- **Never copy external system prompts wholesale** without preserving our `<untrusted_data>` XML sandboxing rule (`src/lib/policy.ts`).
- **Never bypass server-side validation for Group Mode:** Every member's dish must still pass `validateDishForUser` and `validateRestaurantOpen` inside the existing commerce handlers.
- **No silent fake-success on DB errors:** Surface explicit retryable errors during Supabase `P1001`/`P1017` hiccups.
- **Never embed API keys in client code:** Keep all Gemini keys strictly in `.env` server-side via `src/lib/gemini.ts`.

---

## 6. Realistic 4-Day Implementation Roadmap

- **Day 1 (Quick Wins — P0):**
  - Add voice-mode prompt optimization (2–3 crisp sentences, no markdown, spoken rupee numbers) in `src/app/api/chat/route.ts`.
  - Add check-then-retry idempotency guard for `place_order` in `src/app/page.tsx`.
  - Add `useOnlineStatus` hook + offline banner.
- **Day 2 (Nutrition & Ranking — P1):**
  - Add `estimateCartNutrition()` (cart total `~kcal est.` range + disclaimer) in `src/lib/intelligence.ts` and display in `CartDrawer.tsx`.
  - Add deterministic `rankDishesForContext()` returning plain-English ranking reasons.
- **Day 3 (Group / Party Split Mode — P1):**
  - Add pure-TS `src/lib/group-planner.ts` (`normaliseDiet`, `buildGroupSummary`, `splitIntoGroups`, per-person budget calculation).
  - Add a compact **"Group Order"** mini-flow inside `GenieCoPilot.tsx` using only the existing 8 MCP tools.
- **Day 4 (Hardening, Evals & Demo Polish):**
  - Add unit tests for `group-planner.ts` and `estimateCartNutrition()`.
  - Re-run `npx tsx scripts/run-evals.ts --mode=guardrails` and `--mode=live`, verify `npm run typecheck && npm run build`, and rehearse the 3 live judge walkthroughs.
