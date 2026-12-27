# TWIGGY GENIE — INDEPENDENT POST-IMPLEMENTATION VERIFICATION

**Verification Date:** 2026-12-27  
**Repository:** `f:\Code Diary\Project\twiggy-genie`  
**Production Touched:** No (`gpbmfafadxbvvxhrmgsi` untouched)  
**Staging Touched:** No (`nbhnwpelwgdwplwasphl` `.env.staging` timestamp `2026-12-26T23:17:14.1712003+05:30` still pre-reset; live staging E2E marked `BLOCKED`)

---

## 1. Verified Implementation vs Claimed Implementation

* **Prior Claim:** `37/38 (97.4%)` functional implementation, `31/38 (81.6%)` verified, `npm test` = 24/24.
* **Independent Finding:**
  * **Test Discovery Defect Found & Fixed:** `package.json#scripts.test` previously executed only **5 of 16** `.test.ts` files (`24` subtests), leaving 11 Stage 1/2/3 suites (`35` subtests) out of `npm test`. Created [`scripts/run-tests.ts`](scripts/run-tests.ts) and updated [`package.json`](package.json) so `npm test` now discovers and runs **all 16 test files (59 subtests)**.
  * **Verified Completion Recalculation (38 functional areas):**
    * **Functional implementation completion:** **37 / 38 (97.4%)** (only live external payment/payout/notification providers are disabled awaiting credentials; note minor UI gaps remain for Partner Variant Editor & Customer Dispute Submission form, documented below).
    * **Verified completion (code + unit/API/guardrail/typecheck/build):** **31 / 38 (81.6%)** — 7 areas remain unverified in a live browser/staging PostgreSQL environment (`npm run test:e2e` blocked on `.env.staging`) or blocked by external provider keys.

## 2. Test Discovery & Actual Coverage

* **Total `.test.ts` files in `tests/`:** **16** (`59` subtests total, `0` skipped, `0` failed, exit `0`).
* **Guardrails (`npm run eval -- --mode=guardrails`):** **64/64 PASS** (exit `0`).
* **TypeScript (`npm run typecheck`):** **PASS** (exit `0`).
* **Production Build (`npm run build`):** **PASS** (exit `0`, `40` routes).
* **Playwright (`tests/e2e/stage2.spec.ts`, `tests/e2e/stage3_mvp.spec.ts`):** **BLOCKED** (`0` executed; `.env.staging` requires rotated password).

## 3. Schema / SQL Equivalence Findings

Compared [`prisma/schema.prisma`](prisma/schema.prisma) against [`prisma/sql/stage1_partner_foundation.sql`](prisma/sql/stage1_partner_foundation.sql) + [`prisma/sql/stage3_mvp_completion.sql`](prisma/sql/stage3_mvp_completion.sql):
* **Enums:** `PlatformRole`, `RestaurantMemberRole`, `ApplicationStatus`, `FinancialAdjustmentType`, `SettlementStatus`, `DisputeStatus`, `PaymentIntentStatus` — **100% equivalent**.
* **Models & Columns:** All Stage 1 (`RestaurantMember`, `RestaurantApplication`, `Review`, `OrderFinancialSnapshot`, `FinancialAdjustment`, `Settlement`, `DemoPartnerSession`, `RateLimitBucket`) and Stage 3 (`PlatformSetting`, `CommissionChangeLog`, `Dispute`, `AdminAuditLog`, `Notification`, `PaymentIntent`, `PaymentWebhookEvent`, plus nullable/defaulted columns on `Restaurant`, `Dish`, `CartItem`, `Review`) match `prisma/schema.prisma` in column types, defaults, indexes, and `ON DELETE RESTRICT` / `CASCADE` / `SET NULL` rules.
* **Production Safety:** Additive-only DDL (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`); safe for existing 120 restaurants and 3,000 dishes.

## 4. Security Findings (Ranked & Resolved)

1. **Medium — Vision Rate-Limit Cookie Bypass (FIXED):** `POST /api/vision/analyze` previously checked only `Authorization` header and fell back to `X-Forwarded-For` IP for cookie-authenticated users. Fixed in [`src/app/api/vision/analyze/route.ts`](src/app/api/vision/analyze/route.ts) to also hash `SESSION_COOKIE_NAME` cookie identity.
2. **Medium — Silent Notification Failure on Cancel (FIXED):** `cancelOrder()` previously called `createNotificationIdempotent(...).catch(() => {})` outside a transaction. Fixed in [`src/lib/commerce.ts`](src/lib/commerce.ts) by wrapping `order.update` and `createNotificationIdempotent` inside `prisma.$transaction`.
3. **Medium — Non-Snapshotted Dispute Refund Bounds (FIXED):** `resolveDisputeAsAdmin()` skipped `validateAdjustmentWithinBounds` when `order.financialSnapshot` was `null`. Fixed in [`src/lib/admin-platform.ts`](src/lib/admin-platform.ts) by enforcing `order.totalAmount * 100 - priorRefundedPaise` as a hard cap.
4. **Low — Moderated Review Rating Drift (FIXED):** `moderateReviewAsAdmin()` hid reviews without recalculating `Restaurant.rating`. Fixed in [`src/lib/reviews.ts`](src/lib/reviews.ts) inside the moderation transaction.
5. **Low — Auth Rate Limit Note:** `/api/auth/login` and `/api/auth/signup` use SHA-256 hashed IP + account keys in `RateLimitBucket`; no plaintext emails/passwords/tokens are stored.

## 5. Financial Integrity Findings

* All monetary snapshot, ledger, adjustment, and payment-intent fields use integer paise / `BigInt`.
* `Dish` customization pricing (`validateAndPriceDishCustomizations`, `computeUnitPriceInr`) is derived 100% server-side in [`src/lib/commerce.ts`](src/lib/commerce.ts) and locked into `OrderConfirmation.totalAmount` + `Order.items` snapshot.
* `processVerifiedPaymentWebhook()` enforces constant-time HMAC-SHA256 verification, `PaymentWebhookEvent.eventId` uniqueness (anti-replay), strict state transitions, and server-side `amountPaise` equality.

## 6. UI / API Integration Gaps

* **Fixed:** Added **Issue Refund** action to Disputes tab in [`src/app/admin/partners/page.tsx`](src/app/admin/partners/page.tsx).
* **Remaining Minor UI Gaps (API-ready, UI deferred):** Partner Menu UI (`src/app/partner/page.tsx`) does not yet render a form builder for `customizationGroups`, and customer UI does not yet include a standalone "Open Dispute" button (API `POST /api/admin/disputes` is implemented and protected).

## 7. Browser E2E Status

* **BLOCKED:** `.env.staging` timestamp remains `2026-12-26T23:17:14.1712003+05:30` (pre-reset). No live DB connection was attempted.

## 8. Exact Files Changed to Correct Defects

1. [`scripts/run-tests.ts`](scripts/run-tests.ts) (created — dynamic test runner for all 16 `.test.ts` files)
2. [`package.json`](package.json) (`test` script updated to `tsx scripts/run-tests.ts`)
3. [`src/lib/commerce.ts`](src/lib/commerce.ts) (atomic transaction for `cancelOrder` + `ORDER_CANCELLED` notification)
4. [`src/lib/reviews.ts`](src/lib/reviews.ts) (recalculate `Restaurant.rating` on `moderateReviewAsAdmin`)
5. [`src/lib/admin-platform.ts`](src/lib/admin-platform.ts) (refund cap on non-snapshotted orders)
6. [`src/app/api/vision/analyze/route.ts`](src/app/api/vision/analyze/route.ts) (cookie-aware `buildVisionRateLimitKey`)
7. [`src/app/admin/partners/page.tsx`](src/app/admin/partners/page.tsx) (added **Issue Refund** control in Disputes tab)

## 9. Final Test Results

* `npm test`: **16 / 16 test files PASS** (`59` subtests, `0` failed, `0` skipped, exit `0`)
* `npm run eval -- --mode=guardrails`: **64 / 64 PASS** (exit `0`)
* `npm run typecheck`: **PASS** (exit `0`)
* `npm run build`: **PASS** (exit `0`, `40` routes)
* `npm run test:e2e`: **BLOCKED** (`.env.staging` pending rotated password)

## 10. Remaining Blockers

1. Update `.env.staging` with the rotated staging password for `nbhnwpelwgdwplwasphl` and execute `npm run test:e2e`.
2. Manual Supabase backup + additive SQL execution on production (`gpbmfafadxbvvxhrmgsi`) upon explicit approval.
3. Optional external provider keys (`RAZORPAY_*`, `PAYMENT_LIVE_MODE=true`) if activating live payments.
