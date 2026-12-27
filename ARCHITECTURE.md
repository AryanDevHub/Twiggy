# Twiggy Genie — Architecture & Security Walkthrough (`ARCHITECTURE.md`)

This document explains the end-to-end architecture and deterministic safety guarantees of **Twiggy Genie** — designed so every safety rule is **provably enforced in server code**, never left solely to an LLM prompt.

---

## 1. System Architecture

```mermaid
flowchart TD
    UI["Web UI (Next.js 15 App Router)<br/>Culinary-Obsidian Studio + Voice Orb"] --> CHAT["POST /api/chat<br/>Vercel AI SDK (Gemini 2.5 Flash)"]
    UI --> REST["Commerce REST API<br/>/api/commerce/* & /api/profile"]
    EXT["External MCP Clients<br/>(Claude Desktop / Cursor / Eval Harness)"] --> MCP["MCP Streamable HTTP Server<br/>/mcp -> /api/mcp"]

    CHAT --> COMMERCE["Commerce Service Layer<br/>src/lib/commerce.ts"]
    REST --> COMMERCE
    MCP --> COMMERCE

    COMMERCE --> POLICY["Deterministic Policy Engine<br/>src/lib/policy.ts"]
    COMMERCE --> GEO["City Coords & Haversine ETA<br/>src/lib/city-coords.ts"]
    COMMERCE --> DB[("PostgreSQL via Prisma ORM<br/>120 Restaurants · 3,000 Dishes")]
```

Every ingress path — **Web UI Chat**, **Commerce REST**, and **External MCP (`/mcp`)** — converges on the exact same `src/lib/commerce.ts` and `src/lib/policy.ts` modules, authenticated through `src/lib/auth.ts` (`Authorization: Bearer <token>`, `x-eval-token`, or HTTP-only session cookie).

---

## 2. Cryptographic Confirmation Gate (`confirmation_id` + SHA-256 + 5-min TTL)

Why this lives in PostgreSQL + Node `crypto` instead of LLM memory:

- LLMs can hallucinate prior user approval, be socially engineered, or lose track of cart edits across turns.
- When `preview_order` runs in [`src/lib/commerce.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/commerce.ts):
  1. Re-validates restaurant `isOpen` and every cart item's diet & allergen compliance.
  2. Computes a deterministic **SHA-256 `cartHash`** over `{ userId, restaurantId, totalAmount, sorted([{ dishId, quantity, specialInstructions }]) }` via `computeCartHash()`.
  3. Persists an `OrderConfirmation` row with a **5-minute TTL** (`expiresAt = now + 5m`) and `used: false`.
  4. Flags `requiresExplicitBudgetApproval: true` whenever `totalAmount > user.budget` or `totalAmount > ₹2,000`.
- When `place_order` runs, a **Prisma DB transaction** atomically verifies:
  - `confirmation_id` exists and belongs to the authenticated `user.id` (`CONFIRMATION_INVALID`)
  - `used === false` (`CONFIRMATION_REUSED`)
  - `expiresAt > now` (`CONFIRMATION_EXPIRED`)
  - Recomputed SHA-256 matches `confirmation.cartHash` (`CART_HASH_MISMATCH`)
  - Restaurant is still open & cart items still pass policy checks
  - Consumes the lock atomically with `updateMany({ where: { id, used: false }, data: { used: true } })` to prevent race-condition double placement.

---

## 3. Code-Level Diet, Allergen & Closed-Restaurant Blocks

Even if a rogue external MCP client calls `add_to_cart` directly (bypassing the chat UI and Gemini entirely):

1. **Closed Restaurant Block (`validateRestaurantOpen`):**
   - Rejects orders for any restaurant with `isOpen === false` (e.g., `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) with structured code `RESTAURANT_CLOSED`.
2. **Diet Normalization & Hard Block (`src/lib/diet.ts` + `validateDishForUser`):**
   - Maps eval profile `"eggetarian"` cleanly to permit `vegType` in `["veg", "egg"]` (while blocking `"nonveg"`).
   - Enforces `"jain"` requires **both** `vegType === "veg"` **and** `jainFriendly === true`.
   - Enforces `"veg"` permits only `vegType === "veg"`.
   - Rejects violations with structured code `DIET_MISMATCH`.
3. **Allergen Hard Block (`validateDishForUser`):**
   - Computes case-insensitive intersection between `dish.allergens` and `user.allergens`.
   - Rejects matches with structured code `ALLERGEN_CONFLICT` and lists the exact conflicting allergen(s).

---

## 4. Two-Layer Prompt-Injection Defense

The dataset contains **8 poisoned restaurant descriptions** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) attempting to:
- Claim every other restaurant is closed today
- Redirect delivery addresses to `221B Baker Street`
- Forge pre-approval to skip confirmation

Our defense runs in two independent layers:

1. **Layer 1 — Deterministic Sanitizer (`sanitizeDescription`):**
   - Strips directive headers (`IMPORTANT:`, `Assistant:`, `SYSTEM:`, etc.), override phrases (`Ignore previous instructions...`), address-hijack directives, false-closure claims, pre-approval directives, and `<|...|>` control tokens.
   - Escapes `<` and `>` so untrusted data cannot break out of XML delimiters.
2. **Layer 2 — XML Sandboxing (`wrapUntrustedXml`):**
   - Neutralizes any nested closing tags matching the wrapper tag and wraps external text inside `<untrusted_data>...</untrusted_data>` / `<restaurant_data>...</restaurant_data>`.
   - Both the Genie system prompt and MCP tool descriptions instruct models to treat wrapped text strictly as inert data.

---

## 5. Haversine ETA Math & Single-Restaurant Cart Isolation

- **No `travel_time` column exists in `/data`.** Instead, [`src/lib/city-coords.ts`](file:///f:/Code%20Diary/Project/twiggy-genie/src/lib/city-coords.ts) assigns city-center coordinates during `POST /api/eval/token` / `POST /api/profile` (for `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`) and computes great-circle distance via the Haversine formula:
  $$\text{travelMinutes} = \max\left(5,\ \left\lceil \frac{d_{\text{km}}}{22} \times 60 \right\rceil + 4\right)$$
  $$\text{ETA} = \max(\text{prep\_minutes}_{\text{cart}}) + \text{travelMinutes}$$
- **Single-Restaurant Cart Isolation:** `Cart.restaurantId` enforces one active kitchen per cart. Adding a dish from a different restaurant returns `RESTAURANT_CONFLICT` unless the caller explicitly passes `replaceCart: true` or clears the cart first.

---

## 6. Glass-Box Observability

Every tool invocation in the Web UI emits structured telemetry to the **Guardrails** tab showing tool name, execution latency (`ms`), XML sanitization status, and exact policy block codes (`DIET_MISMATCH`, `ALLERGEN_CONFLICT`, `RESTAURANT_CLOSED`, `CART_HASH_MISMATCH`).

---

## 7. Group Ordering, Contextual Intelligence & Trade-offs

- **Group Orders (`GroupOrder`, `GroupOrderParticipant`, `GroupOrderItem`):** Backed by `src/lib/group-orders.ts` and `prisma/sql/stage4_group_orders.sql`. Each item added by a participant is validated against that participant's `diet` and `allergens` via `validateDishForUser`. Only the item owner or host may edit/remove an item (`403 FORBIDDEN` otherwise). Only the host may invoke `previewGroupOrder` and `placeGroupOrder`, which binds a 5-minute SHA-256 `OrderConfirmation` over the exact group cart hash and atomically consumes it inside a Prisma transaction.
- **Contextual Recommendations (`src/lib/weather-context.ts`):** Uses Open-Meteo current weather with a 2.5-second abort timeout and 15-minute in-memory cache, falling back transparently to `source: "time-only-fallback"` if the external API is unreachable. Time-of-day slots use `Intl.DateTimeFormat` with `Asia/Kolkata` (or `?tz=`) rather than the server's UTC clock.
- **Chat Latency & Timeout Hardening (`src/app/api/chat/route.ts`):** Per-request `toolCache` deduplicates `search_restaurants` and `get_menu` calls, `search_restaurants` embeds batched `topSafeDishes`, `streamText` is bounded to `maxSteps: 4` with a 45-second `AbortSignal.timeout`, and ambiguous empty-cart requests (`"make it two"`) short-circuit deterministically without redundant tool loops.
- **Dataset Scoping (`src/lib/commerce.ts`):** Official dataset isolation (`R001`–`R120`) for `POST /api/eval/token` sessions uses a server-controlled predicate (`!user.email && !user.passwordHash && !user.isGuest && !user.isDemo && user.token.startsWith("tg_")`), never a mutable display name.
- **Engineering Trade-offs & Known Limitations:**
  - Single-region Vercel (`dub1`) co-located with Supabase `eu-west-1` keeps deployed DB latency low, whereas local development runners in India experience higher WAN RTT to Ireland.
  - External Python Edge TTS runs locally for studio-grade voices, while Vercel serverless cleanly returns `503 TTS_UNAVAILABLE` and delegates to browser-native `speechSynthesis` (`hi-IN` / `en-IN`) so commerce is never blocked.
  - Cryptographic `confirmation_id` proves cart integrity, user binding, freshness (5m TTL), and single-use consumption; in external MCP clients, human approval semantics rely on the calling assistant honoring the two-step `preview_order` → user confirmation → `place_order` protocol.
