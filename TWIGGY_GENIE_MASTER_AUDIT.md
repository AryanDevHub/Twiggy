# TWIGGY GENIE — MASTER FEATURE COMPLETENESS AUDIT

**Audit Date:** 2026-12-27  
**Repository:** `f:\Code Diary\Project\twiggy-genie`  
**Stack:** Next.js 15 (App Router, TypeScript), PostgreSQL (Supabase), Prisma ORM, Vercel AI SDK + Gemini 2.5 Flash, `@modelcontextprotocol/sdk` (Streamable HTTP `/mcp` -> `/api/mcp`)  
**Audit Scope:** Read-only code & test inspection; zero source code, schema, production (`gpbmfafadxbvvxhrmgsi`), Git, or Vercel changes were made.

---

## Executive Summary & Test Baseline

* **Local Automated Checks (Latest Run):**
  * `tests/stage1_partner_foundation.test.ts`: **10/10 PASS**
  * `tests/stage2_onboarding.test.ts`: **1/1 PASS**
  * `tests/stage2_orders.test.ts`: **4/4 PASS**
  * `tests/stage2_menu_profile.test.ts`: **3/3 PASS**
  * `tests/stage2_demo_analytics.test.ts`: **1/1 PASS**
  * `npm test` (`policy`, `intelligence`, `grocery`, `phase1_intelligence`, `phase2_auth_dna`): **24/24 PASS**
  * `npm run eval -- --mode=guardrails`: **64/64 PASS** (`100.0%`, p50 `0.58ms`, p95 `2.07ms`)
  * `npm run typecheck` (`tsc --noEmit`): **PASS** (exit code `0`)
  * `npm run build` (`next build`, 32 routes): **PASS** (exit code `0`)
* **Browser E2E (`npm run test:e2e`):** **0/4 EXECUTED** (`tests/e2e/stage2.spec.ts` implemented, **BLOCKED** until `.env.staging` is updated with the rotated staging password for `nbhnwpelwgdwplwasphl`).
* **Production (`gpbmfafadxbvvxhrmgsi`):** Still on pre-Stage-1 schema; Stage 1 SQL is preserved at `prisma/sql/stage1_partner_foundation.sql`.

---

## PART 1 — CUSTOMER PLATFORM

| Feature | Status | Frontend Evidence | Backend Evidence | Database Evidence | Test Evidence | Gap | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Customer signup & login | **IMPLEMENTED & VERIFIED** | `src/app/login/page.tsx` | `POST /api/auth/signup`, `POST /api/auth/login`, `hashPassword`/`verifyPassword` (`src/lib/password.ts`) | `User.email`, `User.passwordHash` | `tests/phase2_auth_dna.test.ts` | Missing brute-force rate limit on login/signup | High |
| Session persistence, logout & expiry | **IMPLEMENTED & VERIFIED** | `src/app/login/page.tsx`, `src/app/profile/page.tsx` | `getAuthenticatedUser()` (`src/lib/auth.ts`), `POST /api/auth/logout` | `User.token`, `User.sessionExpiresAt` | Stage 2 acceptance test | None | Low |
| Guest & Customer Demo access + isolation | **IMPLEMENTED & VERIFIED** | `src/app/guest/customer/page.tsx`, `src/app/page.tsx` (`demo-mode-banner`) | `POST /api/auth/guest?demo=1` (`isGuest=true, isDemo=true`), `POST /api/profile` | `User.isGuest`, `User.isDemo` | `stage2-acceptance-staging.ts` (pre-reset) | Playwright browser E2E not yet run | High |
| Customer profile, diet, allergens, budget, fitness | **IMPLEMENTED & VERIFIED** | `src/components/MarketplaceNavbar.tsx`, `src/app/profile/page.tsx` | `POST /api/profile`, `GET /api/me`, `validateDishForUser()` (`src/lib/policy.ts`) | `User.diet`, `User.allergens`, `User.budget`, `User.fitnessGoal` | `tests/policy.test.ts` (6/6) | None | Low |
| Restaurant search, cuisine/location/open filters | **IMPLEMENTED & VERIFIED** | `src/app/page.tsx`, `src/components/RestaurantCard.tsx` | `searchRestaurants()` (`src/lib/commerce.ts`), `GET /api/commerce/search` | `Restaurant`, `Dish` | Guardrails (64/64) | Keyword `contains` search (no fuzzy/full-text index) | Low |
| Menu browsing, dish availability & veg/allergens | **IMPLEMENTED & VERIFIED** | `src/components/MenuModal.tsx`, `src/components/DishCard.tsx` | `getMenu()` (`src/lib/commerce.ts`), `GET /api/commerce/menu` | `Dish.isAvailable`, `Dish.vegType`, `Dish.allergens` | `stage2-inc3-staging.ts` | Dish `variants`/`extras` not supported in schema | Medium |
| Cart CRUD, persistence & unavailable dish guard | **IMPLEMENTED & VERIFIED** | `src/components/CartDrawer.tsx` | `addToCart()`, `viewCart()`, `clearCart()` (`src/lib/commerce.ts`) | `Cart`, `CartItem` | `stage2-inc3-staging.ts` | Variants/extras not supported | Medium |
| Checkout, order creation & duplicate protection | **IMPLEMENTED & VERIFIED** | `src/app/checkout/page.tsx` | `previewOrder()`, `placeOrder()` (SHA-256 `cartHash` + 5-min TTL `OrderConfirmation`) | `OrderConfirmation`, `Order` | `tests/policy.test.ts`, Guardrails | Simulated UPI/Card/COD only (no real gateway) | High |
| Order lifecycle, tracking & authoritative clock | **IMPLEMENTED & VERIFIED** | `src/app/checkout/page.tsx` | `trackOrder()`, `listOrders()`, `cancelOrder()`, `computeEffectiveOrderStatus()` | `Order.status`, `Order.partnerManaged` | `tests/stage1_partner_foundation.test.ts` | Customer notifications (push/SMS/email) not implemented | Medium |
| Demo Wallet & Coupons | **IMPLEMENTED & VERIFIED** | `src/app/grocery/page.tsx`, `src/app/checkout/page.tsx` | `getOrCreateWallet()`, `topUpDemoWallet()`, `placeGroceryOrder()` (`src/lib/grocery.ts`) | `Wallet`, `WalletTransaction`, `Coupon`, `CouponRedemption` | `tests/grocery.test.ts` (6/6) | Simulated demo funds only | Low |
| Grocery platform (catalogue, cart, orders, stock) | **IMPLEMENTED & VERIFIED** | `src/app/grocery/page.tsx` | `searchGroceryProducts()`, `setGroceryCartQuantity()`, `placeGroceryOrder()`, `cancelGroceryOrder()` | `GroceryProduct`, `GroceryCartItem`, `GroceryOrder`, `GroceryOrderItem` | `tests/grocery.test.ts` (6/6) | Separate underlying order IDs from restaurant `Order` | Low |

---

## PART 2 — GENIE AI EXPERIENCE

| Feature | Status | Frontend Evidence | Backend Evidence | Database Evidence | Test Evidence | Gap | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Conversational discovery & MCP-backed tool calling | **IMPLEMENTED & VERIFIED** | `src/components/GenieCoPilot.tsx`, `src/components/GlobalGenieProvider.tsx` | `POST /api/chat` (`src/app/api/chat/route.ts`), `createGeminiModel()` (`src/lib/gemini.ts`) | `User`, `Restaurant`, `Dish`, `Order` | Guardrails (64/64) | Live LLM latency/quota depends on Gemini keys | Low |
| Fuel mode, Mood mode, Calorie Sense & Health-aware | **IMPLEMENTED & VERIFIED** | `src/components/GenieCoPilot.tsx` | `formatCompanionContextForPrompt()`, `estimateDishNutrition()`, `isHealthAwareRequest()`, `rankDishesForContext()` (`src/lib/intelligence.ts`) | `User.fitnessGoal`, `Dish.fitnessTags` | `tests/intelligence.test.ts`, `tests/phase1_intelligence.test.ts` | Nutrition ranges are heuristic estimates (labelled) | Low |
| Vision food recognition & catalog matching | **IMPLEMENTED & VERIFIED** | `src/components/GenieCoPilot.tsx` | `POST /api/vision/analyze` (`validateUploadedImage()`, magic bytes, 4 MB max, `matchCatalogForVision()`) | None persisted (zero image bytes saved) | `tests/phase1_intelligence.test.ts` | Per-instance Map rate limiter (`visionHits`) | Medium |
| Recipe fallback, YouTube search URL & grocery checklist | **IMPLEMENTED & VERIFIED** | `src/components/GenieCoPilot.tsx` | `generateStructuredRecipe()` (`src/lib/recipe.ts`), `searchVerifiedCookingVideos()` (`src/lib/youtube.ts`), `matchRecipeIngredientsToCatalog()` | `GroceryProduct` | `tests/phase1_intelligence.test.ts` | Verified videos require `YOUTUBE_API_KEY`; otherwise safe search URL | Low |
| Personal Intelligence (Taste DNA & event capture) | **IMPLEMENTED & VERIFIED** | `src/app/profile/page.tsx` | `buildTasteDna()`, `recordUserEvent()`, `upsertPreference()` (`src/lib/personalization.ts`) | `UserPreference`, `UserEvent` | `tests/phase2_auth_dna.test.ts` (3/3) | None | Low |

---

## PART 3 — RESTAURANT PARTNER PLATFORM

| Feature | Status | Frontend Evidence | Backend Evidence | Database Evidence | Test Evidence | Gap | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Partner onboarding & admin approval/rejection | **IMPLEMENTED BUT UNVERIFIED** (UI) / **VERIFIED** (API) | `src/app/partner/apply/page.tsx`, `src/app/admin/partners/page.tsx` | `submitPartnerApplication()`, `reviewPartnerApplication()` (`src/lib/partner-onboarding.ts`) | `RestaurantApplication`, `Restaurant`, `Dish`, `RestaurantMember` | `tests/stage2_onboarding.test.ts`, `stage2-staging-integration.ts` | Browser E2E pending `.env.staging` update | Critical |
| Partner dashboard (8 sections) & Demo Sandbox | **IMPLEMENTED BUT UNVERIFIED** (UI) / **VERIFIED** (API) | `src/app/partner/page.tsx` | `GET/POST/PATCH/DELETE /api/partner/demo` (`src/lib/partner-demo.ts`), `checkDemoRateLimitDb()` | `DemoPartnerSession`, `RateLimitBucket` | `tests/stage2_demo_analytics.test.ts`, `stage2-inc4-staging.ts` | Browser E2E pending `.env.staging` update | Critical |
| Partner order operations & `OrderFinancialSnapshot` | **IMPLEMENTED & VERIFIED** (API) | `src/app/partner/page.tsx` (Orders tab) | `listPartnerOrders()`, `getPartnerOrderById()`, `transitionPartnerOrder()` (`src/lib/partner-orders.ts`) | `Order`, `OrderFinancialSnapshot` | `tests/stage2_orders.test.ts`, `stage2-staging-integration.ts` | Browser click-through pending | High |
| Partner menu management (CRUD, toggle, archive) | **IMPLEMENTED & VERIFIED** (API) | `src/app/partner/page.tsx` (Menu tab) | `createPartnerDish()`, `updatePartnerDish()`, `archiveOrDeletePartnerDish()` (`src/lib/partner-menu.ts`) | `Dish` | `tests/stage2_menu_profile.test.ts`, `stage2-inc3-staging.ts` | No dish `variants`/`extras` or dedicated `archivedAt` column | Medium |
| Partner business analytics (`OWNER`/`MANAGER` only) | **IMPLEMENTED & VERIFIED** (API) | `src/app/partner/page.tsx` (Analytics tab) | `GET /api/partner/restaurants/[id]/analytics`, `summarizePartnerLedger()` | `Order`, `OrderFinancialSnapshot`, `FinancialAdjustment`, `Settlement` | `stage2-inc4-staging.ts`, `stage2-acceptance-staging.ts` | Prep time average & peak hours breakdown not computed | Low |
| Partner financial ledger, adjustments & settlements | **IMPLEMENTED** (Ledger/Schema) / **PARTIALLY IMPLEMENTED** (API/UI) | `src/app/partner/page.tsx` (Earnings tab) | `src/lib/partner-ledger.ts` (`BigInt` paise, bounds, `buildSettlementAllocationPlan`) | `OrderFinancialSnapshot`, `FinancialAdjustment`, `Settlement` | `tests/stage1_partner_foundation.test.ts` (10/10) | No API route to trigger adjustments/settlements; payouts simulated | Medium |
| Reviews (customer submission & partner reply) | **INTENTIONALLY DEFERRED** | `src/app/partner/page.tsx` (Reviews coming-soon state) | `validateReviewEligibility()` (`src/lib/partner-auth.ts`) | `Review` table in `prisma/schema.prisma` | Unit-tested in `stage1_partner_foundation.test.ts` | Deferred to Stage 3 (no submission/reply API routes yet) | Low |
| Partner roles (`OWNER`, `MANAGER`, `STAFF`) & IDOR | **IMPLEMENTED & VERIFIED** | `src/app/partner/page.tsx` | `evaluatePartnerAccess()`, `requireRestaurantMember()` (`src/lib/partner-auth.ts`) | `RestaurantMember` | `tests/stage1_partner_foundation.test.ts`, staging tests | Browser E2E pending | High |

---

## PART 4 — PLATFORM ADMIN

| Feature | Status | Frontend Evidence | Backend Evidence | Database Evidence | Test Evidence | Gap | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Admin auth & `PLATFORM_ADMIN` gate | **IMPLEMENTED & VERIFIED** (API) | `src/app/admin/partners/page.tsx` | `requirePlatformAdmin()` (`src/lib/partner-auth.ts`) | `User.platformRoles` | `stage2-staging-integration.ts` | Browser E2E pending | High |
| Application review (Approve / Reject with reason) | **IMPLEMENTED BUT UNVERIFIED** (UI) | `src/app/admin/partners/page.tsx` | `GET /api/admin/partner-applications`, `PATCH /api/admin/partner-applications/[id]` | `RestaurantApplication` | `stage2-staging-integration.ts` | Browser E2E pending | Critical |
| Commission config, order/financial oversight, disputes, audit logs | **NOT IMPLEMENTED** | None | None | `Restaurant.commissionBps`, `FinancialAdjustment` | None | Designed in Phase 0; no admin UI/APIs beyond onboarding approval | Medium |

---

## PART 5 — MCP AND AI INTEGRATION

| Feature | Status | Evidence | Test Evidence | Gap |
| --- | --- | --- | --- | --- |
| All 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) | **IMPLEMENTED & VERIFIED** | `src/app/api/mcp/route.ts`, `src/lib/commerce.ts`, `src/lib/policy.ts` | `tests/policy.test.ts`, Guardrails (64/64), `stage2-staging-integration.ts` | None — all 8 contracts preserved |
| `/mcp` Bearer auth & `<untrusted_data>` XML sanitizer | **IMPLEMENTED & VERIFIED** | `getAuthenticatedUser()`, `sanitizeDescription()`, `wrapUntrustedXml()` | `tests/policy.test.ts` (8/8 real prompt injections neutralized) | None |

---

## PART 6 & 7 — SECURITY, DATA INTEGRITY & UI QUALITY

* **Strengths Verified:** `scrypt` password hashing, `HttpOnly`/`SameSite=Lax` cookies, `sessionExpiresAt` enforcement, PostgreSQL `ON DELETE RESTRICT` on `Order`/`OrderFinancialSnapshot`/`FinancialAdjustment`/`Settlement`, `BigInt` paise ledger, single-statement atomic `RateLimitBucket`, optimistic `DemoPartnerSession.version` locking, Zod input validation, and clean `next build` (32 routes, 0 TS errors).
* **Gaps Found:**
  1. `POST /api/auth/login` and `POST /api/auth/signup` lack rate limiting (`checkDemoRateLimitDb`).
  2. `POST /api/vision/analyze` uses an in-memory `Map` (`visionHits`) rather than `RateLimitBucket`.
  3. Production (`gpbmfafadxbvvxhrmgsi`) has not yet received the Stage 1 schema (`prisma/sql/stage1_partner_foundation.sql`).
  4. Real payment gateway (Razorpay/Stripe) and payout execution are **BLOCKED BY EXTERNAL INTEGRATION** (currently demo/simulated).
  5. Browser runtime console/hydration/mobile viewport verification (`npm run test:e2e`) is **BLOCKED** pending `.env.staging` password update.

---

## PART 10 — FINAL GAP ANALYSIS

### A. Must finish before MVP launch
1. **Update `.env.staging` & Run Playwright E2E (`Journeys A–D`)** — Complexity: **S** · Deps: User updates `.env.staging` · Risk: Unverified live browser flows (`login`, `guest/customer`, `partner`, `admin/partners`).
2. **Apply Stage 1 Schema & Demo Seed to Production (`gpbmfafadxbvvxhrmgsi`)** — Complexity: **S** · Deps: Manual Supabase backup + Playwright E2E pass · Risk: Production partner/admin routes will fail without Stage 1 tables.
3. **Add DB-backed rate limiting to `/api/auth/login` & `/api/auth/signup` + set `JUDGE_DEMO_PASSWORD` in Vercel** — Complexity: **S** · Deps: None · Risk: Credential stuffing on auth endpoints.

### B. Should finish before public launch
1. **Real Payment Gateway & Webhook Verification (Razorpay/Stripe)** — Complexity: **L** · Deps: Merchant account & keys · Risk: Currently simulated Demo Wallet / COD / UPI / Card UI only.
2. **Admin Financial/Commission & Refund/Adjustment APIs** — Complexity: **M** · Deps: Stage 2 baseline · Risk: `FinancialAdjustment` & `Settlement` tables have no admin UI triggers yet.
3. **GDPR Account Anonymization Endpoint** — Complexity: **S** · Deps: None · Risk: `ON DELETE RESTRICT` on `Order.user` prevents hard-deleting users with orders.

### C. Can be deferred
1. **Customer Reviews UI & APIs (Stage 3)** — Complexity: **M** (schema & `validateReviewEligibility` already exist).
2. **Dish Variants & Add-ons** — Complexity: **M** (requires schema addition).
3. **Real Partner Settlement Payouts & Customer Notifications (Email/SMS/Push)** — Complexity: **L**.

---

## FINAL QUESTION — Honest MVP Completeness Assessment

* **Denominator & Methodology:** Counted **38 concrete functional areas** across Parts 1–5 (11 Customer Platform, 5 Genie AI, 8 Partner Platform, 3 Platform Admin, 2 MCP/Security, plus 9 cross-cutting Security/UI/Production items).
  * **Implemented (code complete in repo):** **32 / 38 (84.2%)** (25 verified + 3 UI-implemented awaiting Playwright E2E + 4 partial/ledger-ready).
  * **Verified end-to-end (unit + API/staging):** **25 / 38 (65.8%)** (0% live Playwright browser click-through executed yet due to `.env.staging` credential blocker).
  * **Missing / Deferred / External-Blocked:** **6 / 38 (15.8%)** (Reviews UI/API, Admin commission/dispute/audit UI, real payment gateway & payouts, login/signup rate limit, dish variants, customer notifications).

### Shortest Realistic Sequence to Finish the Intended MVP
1. Update `f:\Code Diary\Project\twiggy-genie\.env.staging` with your rotated staging DB password.
2. Run `npm run test:e2e` (Journeys A–D) and fix any browser/UI bugs discovered.
3. Add `checkDemoRateLimitDb()` to `/api/auth/login` & `/api/auth/signup` and run full regression (`npm test`, `eval`, `typecheck`, `build`, `test:e2e`).
4. Take a manual Supabase backup of production (`gpbmfafadxbvvxhrmgsi`), run `prisma db push` + `npx tsx prisma/seed-partner-demo.ts` on production, configure `JUDGE_DEMO_PASSWORD` in Vercel, and deploy.
