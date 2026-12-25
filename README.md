# Twiggy Genie

**Twiggy Genie** is a safety-first AI food & grocery companion and Streamable HTTP MCP server built for the **India AI Open — Round 2 (AI Engineer Build)**.

---

## Key Capabilities

- **Deterministic Policy Engine (`src/lib/policy.ts`):** Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), allergen hard blocks, closed-restaurant guards, SHA-256 `confirmation_id` locking (5-min TTL), ₹2,000+ budget warning, and two-layer prompt-injection defense enforced strictly in server code — never only in prompts.
- **Swiggy-Style Storefront + Floating Blue Genie:** Warm paper & saffron marketplace (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`), Bento-Grid Hero, `"What's on your mind?"` category scroller, and a Floating Blue Genie co-pilot drawer.
- **Voice, Hinglish & Hindi Auto-Detection:** Browser-native Web Speech API voice-reactive aura (`Idle` / `Listening` / `Thinking` / `Speaking`) with automatic EN / Hinglish / हिंदी language matching.
- **Genie Grocery & Visual Food Recognition:** Integrated 85-product demo grocery catalog (`/grocery`), Gemini food-photo recognition (`/api/vision/analyze`), structured recipe generation with YouTube search fallback, and unified food + grocery checkout (`/checkout`).
- **Personal Intelligence (`Taste DNA`):** Persistent preference & behavioral learning (`/profile`, `/api/personalization`) with explicit dislike suppression and one-tap **Order My Usual**.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database & ORM:** PostgreSQL (Supabase) with Prisma ORM
- **Validation:** Zod
- **MCP Server:** `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport` at `/mcp` and `/api/mcp`)
- **AI Layer:** Vercel AI SDK (`ai` + `@ai-sdk/google`) with **Gemini 2.5 Flash** (multi-key fallback pool)
- **UI & Motion:** Tailwind CSS, Framer Motion / Motion, Lucide React

---

## Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (copy from .env.example)
#    Required: DATABASE_URL (Postgres/Supabase/Neon URI) and GEMINI_API_KEY
cp .env.example .env

# 3. Push Prisma schema and seed 120 restaurants, 3,000 dishes & grocery catalog
npx prisma db push
npm run db:seed

# 4. Run development server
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

### Exposed 8 MCP Tools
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
# Unit & integration tests (24 tests across 5 suites)
npm test

# TypeScript & production build check
npm run typecheck && npm run build

# Offline / deterministic guardrail verification (no live DB or API key needed)
npm run eval -- --mode=guardrails

# Full live end-to-end eval against running server (POST /api/eval/token, /mcp, /api/chat)
BASE_URL=http://localhost:3000 npm run eval -- --mode=live
```

Results are saved to `eval-results.json` (including `avgToolCalls` and estimated Gemini 2.5 Flash cost).

### Evaluation Metrics (Verified)

| Suite | Status | Latency (`p50` / `p95`) | Notes |
| --- | --- | --- | --- |
| Unit & Integration (`npm test`) | `24/24 PASS (100.0%)` | `<1s` | `policy`, `intelligence`, `grocery`, `phase1_intelligence`, `phase2_auth_dna` |
| Offline Guardrails (`--mode=guardrails`) | `64/64 PASS (100.0%)` | `0.83ms` / `2.78ms` | 40 intent profiles, 9 closed restaurants, 8 prompt-injection descriptions, 6 diet/allergen blocks, SHA-256 tamper resistance |
| Deployed MCP E2E (`dub1` → Supabase EU) | `10/10 PASS (100.0%)` | `25s` total | Auth (`401`), `/api/eval/token`, `R013` closed block, `add_to_cart`, `preview_order`, tampered & reused `place_order` rejection, `track_order`, `cancel_order` |
| Deployed Live Benchmark (`--mode=live` on `dub1`) | `37/45 PASS (82.2%)` | `9,450ms` / `60,531ms` | `5/5` auth/MCP + `32/40` intents (`0` DB errors, `0` prompt-injection leaks, `8` Gemini stream timeouts >60s; see `FINAL_READINESS_REPORT.md`) |

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the security walkthrough and [`FINAL_READINESS_REPORT.md`](./FINAL_READINESS_REPORT.md) for production telemetry.
