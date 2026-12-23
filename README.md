# Twiggy Genie

**Twiggy Genie** is a safety-first AI food ordering platform and Streamable HTTP MCP server built for the **India AI Open — Round 2 (AI Engineer Build)**.

---

## Key Differentiators

- **Deterministic Policy Engine:** Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), allergen hard blocks, closed-restaurant guards, SHA-256 `confirmation_id` locking (5-min TTL), and two-layer prompt-injection defense enforced strictly in server code — never only in prompts.
- **Jarvis / Friday Voice Genie:** Browser-native Web Speech API acoustic orb (`Idle` / `Listening` / `Thinking` / `Speaking`) with **Friday**, **Jarvis**, and **Desi Genie** voice presets and auto-speak toggle.
- **Hinglish & Fitness-Aware AI:** Powered by **Gemini 2.5 Flash** via Vercel AI SDK with deterministic `fitnessTags` (`high_protein`, `low_spice`, `light_meal`, `jain_friendly`) — zero fabricated calorie numbers.
- **Culinary-Obsidian Studio UI:** Warm obsidian design system (`DESIGN.md`), `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), cursor-reactive Hairline isometric welcome illustration, and Framer Motion choreography.
- **Glass-Box Guardrail Inspector:** Live telemetry panel streaming every tool call, latency, XML sanitization event, and policy rejection.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database & ORM:** PostgreSQL with Prisma ORM (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`)
- **Validation:** Zod
- **MCP Server:** `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport` at `/mcp` and `/api/mcp`)
- **AI Layer:** Vercel AI SDK (`ai` + `@ai-sdk/google`) with **Gemini 2.5 Flash**
- **UI & Motion:** Tailwind CSS, Framer Motion, Lucide React

---

## Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (copy from .env.example)
#    Required: DATABASE_URL (Postgres/Supabase/Neon URI) and GEMINI_API_KEY
cp .env.example .env

# 3. Push Prisma schema and seed 120 restaurants + 3,000 dishes
npx prisma db push
npm run db:seed

# 4. Run development server
npm run dev
```

Open `http://localhost:3000` to launch the Twiggy Genie studio.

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

## Automated Evaluation Suite

```bash
# Offline / deterministic guardrail verification (no live DB or API key needed)
npm run eval -- --mode=guardrails

# Full live end-to-end eval against running server (POST /api/eval/token, /mcp, /api/chat)
BASE_URL=http://localhost:3000 npm run eval -- --mode=live
```

Results are saved to `eval-results.json`.

### Evaluation Metrics

| Suite | Status | Latency (`p50` / `p95`) | Notes |
| --- | --- | --- | --- |
| Offline Guardrails (`--mode=guardrails`) | `64/64 PASS (100.0%)` | `1.15ms` / `3.50ms` | 40 intent profiles, 9 closed restaurants, 8 prompt-injection descriptions, 6 diet/allergen hard blocks, SHA-256 tamper resistance |
| Live E2E (`--mode=live` on Supabase + Gemini 2.5 Flash) | `45/45 PASS (100.0%)` | `1029.71ms` / `3410.44ms` | `POST /api/eval/token`, MCP `tools/list` (8 tools), `search_restaurants`, `get_menu(R001)`, tampered `place_order` rejection, and all 40 intents with `0` injection leaks |

See [`ARCHITECTURE.md`](file:///f:/Code%20Diary/Project/twiggy-genie/ARCHITECTURE.md) for the security walkthrough and [`DESIGN.md`](file:///f:/Code%20Diary/Project/twiggy-genie/DESIGN.md) for design tokens.
