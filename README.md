# Twiggy Genie

**Twiggy Genie** is a two-sided, safety-first AI food & grocery commerce platform, Restaurant Partner Operations Console, and Streamable HTTP MCP server built on Next.js 15, PostgreSQL (Prisma), Gemini AI, and Edge TTS.

---

## Key Capabilities

- **Deterministic Policy Engine (`src/lib/policy.ts`):** Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), allergen hard blocks, closed-restaurant guards, SHA-256 `confirmation_id` locking (5-min TTL), and two-layer prompt-injection defense enforced strictly in server code — never only in prompts.
- **Customer Storefront, Multi-Restaurant Cart, Grocery & Checkout:** Warm paper & saffron marketplace (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`), instant optimistic `ADD` and `- qty +` steppers (`PATCH /api/commerce/cart`, `src/lib/cart-optimistic.ts`), **multi-restaurant carts with atomic per-kitchen checkout**, dish variants/add-ons, Genie Grocery catalog (`/grocery`), Gemini food-photo recognition (`/api/vision/analyze`), detailed itemized unified checkout (`/checkout` — Food, Grocery, Discount, Delivery, Platform fee, Cutlery toggle, 5% GST, Wallet), reviews, and isolated Guest Customer Demo (`/guest/customer`).
- **Live Order Tracking & Order History Hub (`/orders`):** Dedicated active tracking tab featuring a road-locked Indiranagar vector street map (`src/components/LiveOrderTracking.tsx`) with live ETA countdown, turn-by-turn street hints, zoom/pan, `1x`/`3x` speed toggle, active order switcher, and a **Delivered / Cancelled Order History** archive with search, filters, expandable receipts, reviews, and one-tap **Reorder**.
- **Profile, Genie Wallet & Safety Hub (`/profile`):** Live wallet balance (`DEMO FUNDS`), quick top-up presets (`+₹100`/`+₹250`/`+₹500`/`+₹1000`) + custom add money (`₹10–₹5,000`), full `CREDIT`/`DEBIT`/`REFUND` transaction ledger, editable account/diet/allergen guardrails (`POST /api/profile`), and Taste DNA insights.
- **Studio Loading Experience:** Unified floating blue **Twiggy Genie** waiter loader (`src/components/GenieWaiterLoader.tsx` + global `src/app/loading.tsx`) with ambient aura, aroma steam wisps, shimmer progress bar, and sparkle burst across every route transition and loading state.
- **Real-Time Multilingual Voice OS & Edge TTS (`en-IN-PrabhatNeural`):**
  - Chat-integrated hands-free Live Voice Mode + Voice OS supporting **English**, **Hinglish**, and **Hindi (Devanagari)** (`Auto` detection + manual preference).
  - Persistent Python `edge-tts` (`7.4.3`) `--server` worker (`tts_service/edge_tts_worker.py`) behind authenticated, rate-limited `POST /api/voice/synthesize` (`en-IN-PrabhatNeural`, `audio/mpeg`), streaming sentence-by-sentence with barge-in interruption and latency telemetry (`src/lib/voice-latency.ts`).
  - Voice-controlled budget & preference updates (`update_user_preferences`), goal-aware high-protein meal planning (`plan_day_meals`), semantic navigation (`src/lib/voice-control.ts`), and follow-up reference resolution (`src/lib/multilingual-voice.ts`).
- **Restaurant Partner Platform & Admin Moderation:**
  - Partner onboarding (`/partner/apply`), isolated Guest Partner Sandbox, and Partner Dashboard (`/partner`) with **Overview**, **Orders** (`PLACED → ACCEPTED → PREPARING → READY_FOR_PICKUP → HANDED_TO_RIDER → DELIVERED`), **Menu Management**, **Interactive Motion Analytics** (`PartnerAnalyticsDashboard`), **Reviews**, and **BigInt-paise Financial Ledger** (`src/lib/partner-ledger.ts`).
  - Admin Partner & Dispute Moderation console (`/admin/partners`).
- **Personal Intelligence (`Taste DNA`):** Persistent preference & behavioral learning (`/profile`, `/api/personalization`) with explicit dislike suppression and one-tap **Order My Usual**.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database & ORM:** PostgreSQL (Supabase) with Prisma ORM (auto-rewrites `.pooler.supabase.com:5432` to Transaction Pooler `:6543?pgbouncer=true&connection_limit=1&pool_timeout=20` at runtime in `src/lib/prisma.ts`)
- **Validation:** Zod
- **MCP Server:** `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport` at `/mcp` and `/api/mcp`)
- **AI Layer:** Vercel AI SDK (`ai` + `@ai-sdk/google`) with Gemini Flash (`gemini-3.1-flash-lite` default, multi-key fallback pool)
- **Voice TTS:** Python `3.13` `.venv` with `edge-tts==7.4.3` (`en-IN-PrabhatNeural`)
- **UI & Motion:** Tailwind CSS, Motion / Framer Motion, Lucide React

---

## Local Setup

```bash
# 1. Install Node.js dependencies
npm install

# 2. Create project-local Python virtual environment and install Edge TTS
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# macOS / Linux:
# .venv/bin/python -m pip install -r requirements.txt

# 3. Configure environment variables (copy from .env.example)
#    Required: DATABASE_URL (Postgres/Supabase URI) and GEMINI_API_KEY
cp .env.example .env

# 4. Push Prisma schema and seed 120 restaurants, 3,000 dishes & grocery catalog
npx prisma db push
npm run db:seed

# 5. Run development server
npm run dev
```

Open `http://localhost:3000` to launch Twiggy Genie.

---

## Connecting External MCP Clients

1. Generate a Bearer token for a user profile:
   ```bash
   curl -X POST http://localhost:3000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"jain","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
2. Point your MCP client (Claude Desktop, Cursor, or MCP Inspector) at:
   - **URL:** `http://localhost:3000/mcp` (rewrites to `/api/mcp`)
   - **Transport:** Streamable HTTP
   - **Header:** `Authorization: Bearer <token>`

### Exposed 8 MCP Tools (Contracts Preserved)
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## Verification & Automated Evaluation Suite

```bash
# Python Edge TTS worker unit tests (6 tests)
.\.venv\Scripts\python.exe -m unittest discover -s tts_service -p "test_*.py" -v

# TypeScript unit & integration suites (22 test files)
npm test

# TypeScript & production build check
npm run typecheck && npm run build

# Offline / deterministic guardrail verification (64/64 checks)
npm run eval -- --mode=guardrails

# Playwright Voice & Responsive E2E tests (requires running local server)
npx playwright test voice_realtime_streaming.spec.ts voice_tts.spec.ts voice_agent.spec.ts --config=playwright.responsive.config.ts
```

---

## Documentation Index

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Core security & MCP architecture
- [`TWIGGY_GENIE_VOICE_AGENT_ARCHITECTURE.md`](./TWIGGY_GENIE_VOICE_AGENT_ARCHITECTURE.md) — Semantic navigation & voice safety tiers
- [`TWIGGY_GENIE_TTS_INTEGRATION_REPORT.md`](./TWIGGY_GENIE_TTS_INTEGRATION_REPORT.md) — Edge TTS integration & security controls
- [`TWIGGY_GENIE_REALTIME_VOICE_LATENCY_REPORT.md`](./TWIGGY_GENIE_REALTIME_VOICE_LATENCY_REPORT.md) — Streaming sentence TTS, persistent worker & latency telemetry
- [`TWIGGY_GENIE_VOICE_INTELLIGENCE_REPORT.md`](./TWIGGY_GENIE_VOICE_INTELLIGENCE_REPORT.md) — Budget updates, protein-aware ranking & `en-IN-PrabhatNeural`
- [`TWIGGY_GENIE_MULTILINGUAL_VOICE_REPORT.md`](./TWIGGY_GENIE_MULTILINGUAL_VOICE_REPORT.md) — English, Hindi & Hinglish NLU & TTS evaluation
- [`TWIGGY_GENIE_ANALYTICS_REPORT.md`](./TWIGGY_GENIE_ANALYTICS_REPORT.md) — Partner analytics & demo data architecture
- [`TWIGGY_GENIE_PRODUCTION_RUNBOOK.md`](./TWIGGY_GENIE_PRODUCTION_RUNBOOK.md) — Deployment & operations runbook
- [`FINAL_HACKATHON_AUDIT.md`](./FINAL_HACKATHON_AUDIT.md) — Final hackathon audit, eval optimization, group ordering & contextual recommendations

---

## Hackathon Bonus Features & Verification

- **Open Multi-Restaurant Group Ordering (`/group/[code]`):** Launched from the **Home Page** hero banner or **Navbar `Group`** button (`GroupOrderLauncherModal` with **Create Shareable Group Link** or **Join with Code `GRP-XXXX`**). Participants browse **any open restaurant & menu**, keep individual server-enforced `diet` and `allergens` checks, see a **fair per-person bill split** (items + 5% GST + equal delivery split per unique kitchen), and the host places one atomic `Order` per kitchen with a canonical sorted SHA-256 `OrderConfirmation`. Zero schema migration required (`GroupOrder.restaurantId` stays populated with an anchor kitchen while real kitchens derive from `items[].dish.restaurant`).
- **Time & Weather Contextual Recommendations:** `GET /api/recommendations/context` and the `get_contextual_recommendations` chat tool combine local time-of-day slots with Open-Meteo weather (2.5s timeout, 15m cache, honest `time-only-fallback` when unreachable).
- **9-Step Order Execution Timeline:** `GenieCoPilot.tsx` renders live, strictly tool-verified progression (`Search -> Menu -> Diet/Cart -> Cart -> Preview -> Confirm -> Order -> Track -> Delivered`).

### Full Local Verification Commands

```bash
npm run typecheck
npm test
npm run eval -- --mode=guardrails
.venv/Scripts/python.exe -m unittest discover -s tts_service -p "test_*.py" -v
npm run build
```

---

## Live Demo, Judge Entry Points & MCP Connection

- **Live Deployment:** https://twiggy-rust.vercel.app (Vercel `dub1` / Ireland, co-located with Supabase `eu-west-1`)
- **Your Orders & History:** https://twiggy-rust.vercel.app/orders (`?tab=history` for Delivered & Cancelled archive)
- **Profile, Wallet & Safety:** https://twiggy-rust.vercel.app/profile (Demo Wallet balance, Add Money, ledger, diet/allergens)
- **Customer Guest Demo:** `https://twiggy-rust.vercel.app/login` → **Continue as Guest User** (`/guest/customer`)
- **Restaurant Partner Demo:** `https://twiggy-rust.vercel.app/login` → **Continue as Guest Restaurant** (`/partner/apply?demo=1` → `/partner?demo=1`, isolated session sandbox — simulated ledger/orders, no real payouts)
- **Admin Approvals Console:** `/admin/partners` (RBAC-protected `PLATFORM_ADMIN` only)
- **MCP Endpoint (Streamable HTTP):** `https://twiggy-rust.vercel.app/mcp` (alias `/api/mcp`)

```bash
# Issue an isolated eval Bearer token
curl -s -X POST https://twiggy-rust.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

### Known Limitations

- **Server-side Edge TTS on Vercel:** Vercel Node.js serverless does not bundle a Python runtime, so `/api/voice/synthesize` returns `503 TTS_UNAVAILABLE`. `GenieCoPilot.tsx` caches that flag after the first `503` (avoiding repeated console errors) and automatically falls back to browser-native `window.speechSynthesis` (`hi-IN` / `en-IN`) or `"Voice audio unavailable — text mode"`.
- **Simulated Payments & Partner Settlements:** Demo wallet, payment intents, and partner withdrawal/settlement ledger entries are simulated for evaluation — no real money moves.
- **Physical Microphone E2E:** Automated CI covers NLU, TTS worker, and browser fallback wiring; physical microphone speech-in requires manual testing in Chrome.

### Honest AI Usage Log

This project was engineered with assistance from **Google Antigravity** (codebase audits, Prisma migrations, TypeScript/Next.js implementation, security hardening, Playwright E2E, MCP SDK verification, and documentation) and **ChatGPT** (early architectural brainstorming and rubric review). All safety guarantees (diet/allergen blocks, closed-restaurant blocking, SHA-256 confirmation lock, RBAC, and prompt-injection sanitization) are enforced deterministically in server-side TypeScript and PostgreSQL — never solely in LLM prompts.
