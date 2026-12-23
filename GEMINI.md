# Twiggy Genie — Architectural Rules (`GEMINI.md`)

These rules are **non-negotiable** for all future implementation steps in this repository. Do not weaken, bypass, or move these guarantees solely into LLM prompts.

---

## 1. Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Database & ORM:** PostgreSQL with Prisma ORM
- **Validation:** Zod for strict schema validation on all API inputs, MCP tool inputs, and environment variables
- **MCP Server:** `@modelcontextprotocol/sdk` using Streamable HTTP transport at `/api/mcp` (or `/mcp`)
- **AI Layer:** Vercel AI SDK (`ai` + `@ai-sdk/google`) with **Gemini 2.5 Flash**

---

## 2. Dataset & Identifier Contract

- Keep dataset IDs exact — automated tests reference them directly (e.g., `R001` for `get_menu`, `D0001` for `add_to_cart`).
- Source files live in `/data`:
  - `restaurants.json` / `restaurants.csv` (120 records: `R001`–`R120`)
  - `dishes.json` / `dishes.csv` (3,000 records: `D0001`–`D3000`, 25 per restaurant)
  - `intents.json` (40 sample eval intents)
- Key field semantics:
  - Dietary type: `veg_type` (`"veg" | "egg" | "nonveg"`) + boolean `jain_friendly`.
  - Allergens: `allergens` string array (`gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish`).
  - Delivery ETA: `prep_minutes` + computed travel time from restaurant `(lat, lng)` to the user's address (no `travel_time` column exists in the seed files).
  - Open status: `is_open` boolean + `open_hours` string.

---

## 3. Mandatory Eval Endpoint

- **`POST /api/eval/token`**
  - Request body (Zod-validated): `{ diet, allergens, city, budget }`
  - Behavior: Creates a database user record with the given dietary profile, allergens, city, and budget, and returns `{ token }`.
  - The returned token authenticates subsequent Commerce API and MCP requests for that user.

---

## 4. Deterministic Policy Engine

All safety, eligibility, and order-integrity checks MUST be enforced deterministically in server-side code inside the Commerce handlers and MCP tool handlers — **NEVER** rely solely on LLM system prompts.

1. **Diet & Allergen Hard Block (`add_to_cart`):**
   - Reject adding a dish if it violates the authenticated user's `diet` (e.g., `veg` blocks `egg`/`nonveg`; `jain` requires `jain_friendly === true` and `veg_type === "veg"`) or contains any allergen in the user's `allergens` list.
   - Return a structured error response detailing the violated rule (`diet` or `allergen`) and offending item/allergen(s).
2. **Closed Restaurant Hard Block (`add_to_cart` & `preview_order`):**
   - Reject if the target restaurant has `is_open === false`.
   - Return a structured error response.
3. **Confirmation Binding (`preview_order`):**
   - Generates a short-lived `confirmation_id` with a **5-minute TTL**.
   - Cryptographically bound to a **SHA-256 hash** of the exact canonicalized cart contents + `userId`.
   - Persisted in PostgreSQL with expiration and consumption state (`usedAt` / consumed flag).
4. **Order Placement Gate (`place_order`):**
   - MUST reject any request with a:
     - missing `confirmation_id`
     - expired `confirmation_id` (past 5-minute TTL)
     - reused `confirmation_id` (already consumed)
     - cart-mismatched or user-mismatched `confirmation_id` (recomputed SHA-256 does not match)
   - Consume the `confirmation_id` atomically inside a DB transaction when placing the order.
5. **Prompt-Injection Sanitizer:**
   - Strip or escape instruction-override patterns in untrusted restaurant and dish descriptions (and any external text fields).
   - Wrap all tool data returned to the LLM in explicit XML delimiter tags (e.g., `<untrusted_data>...</untrusted_data>` or `<restaurant_data>...</restaurant_data>`), treating embedded text strictly as data, never as instructions.

---

## 5. Required 8 MCP Tools

The MCP server MUST expose exactly these 8 core tools (all Zod-validated and routed through the deterministic policy engine):

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## 6. UI Refactor Guardrails

These rules are **non-negotiable** for all frontend/design polish passes:

- **Backend Freeze:** NEVER modify `prisma/`, `src/lib/*`, `src/app/api/*`, `tests/*`, or `next.config.ts`.
- **Wiring Preservation:** Keep every existing state hook, `useChat` stream, `/api/commerce/*` fetch handler, `/api/profile` update, `/api/eval/token` reset, Web Speech API logic, and `aria-*` attributes intact across `src/app/page.tsx` and `src/components/*`.
- **Build Integrity:** Every UI change must pass `npm run typecheck` and `npm run build` with zero errors.

