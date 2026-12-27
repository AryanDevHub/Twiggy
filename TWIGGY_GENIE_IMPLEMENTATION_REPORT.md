# TWIGGY GENIE — IMPLEMENTATION REPORT

**Date:** 2026-12-27  
**Repository:** `f:\Code Diary\Project\twiggy-genie`  
**Branch:** `main` (`origin/main`)  

---

## 1. Phase 0 — Verified Baseline (Before Edits)

* **Staging Target Check:** `.env.staging` references `nbhnwpelwgdwplwasphl` (does **not** reference production `gpbmfafadxbvvxhrmgsi`). Timestamp: `2026-12-26T23:17:14.1712003+05:30` (pre-reset; live staging E2E remains **BLOCKED** until the rotated staging password is updated locally).
* **Production Target Check:** `.env` references `gpbmfafadxbvvxhrmgsi`. Production remained **completely untouched**.
* **Baseline Automated Test Results:** Stage 1 (10/10), Stage 2 (9/9 across 4 suites), `npm test` (24/24), Guardrails (64/64), `typecheck` (0), `build` (0, 32 routes), Playwright E2E (0/4 BLOCKED on `.env.staging`).

---

## 2. Features Implemented in This Completion Pass

### Phase 1 — Security Hardening & DB-Backed Rate Limiting
* Created [`src/lib/rate-limit.ts`](src/lib/rate-limit.ts) reusing the atomic PostgreSQL `checkDemoRateLimitDb()` (`RateLimitBucket` row-level `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`).
* Keys hash IP and normalized email with SHA-256 (`auth:login:ip:*`, `auth:login:acct:*`, `auth:signup:ip:*`, `auth:signup:acct:*`, `vision:user:*`, `vision:ip:*`) so no plaintext emails, IPs, passwords, or tokens are persisted in `RateLimitBucket`.
* Wired into [`/api/auth/login`](src/app/api/auth/login/route.ts), [`/api/auth/signup`](src/app/api/auth/signup/route.ts), and replaced the in-memory `visionHits` `Map` in [`/api/vision/analyze`](src/app/api/vision/analyze/route.ts).

### Phase 2 — Customer Reviews
* Created [`src/lib/reviews.ts`](src/lib/reviews.ts) reusing `validateReviewEligibility()` and `computeEffectiveOrderStatus()`. Enforces authenticated non-demo customers, `DELIVERED` order status, 1 review per order (`P2002` -> 409), 1–5 integer ratings, sanitized comments, and recalculates restaurant rating excluding hidden/demo reviews.
* Added APIs: [`/api/reviews`](src/app/api/reviews/route.ts), [`/api/partner/restaurants/[id]/reviews`](src/app/api/partner/restaurants/[id]/reviews/route.ts), [`/api/partner/restaurants/[id]/reviews/[reviewId]/reply`](src/app/api/partner/restaurants/[id]/reviews/[reviewId]/reply/route.ts) (`OWNER`/`MANAGER` only), and [`/api/admin/reviews/[reviewId]`](src/app/api/admin/reviews/[reviewId]/route.ts).
* Added UI: [`src/components/OrderReviewForm.tsx`](src/components/OrderReviewForm.tsx) inside [`src/components/CartDrawer.tsx`](src/components/CartDrawer.tsx), a **Reviews** tab with distribution bars inside [`src/components/MenuModal.tsx`](src/components/MenuModal.tsx), and replaced the "Coming Soon" placeholder in [`src/app/partner/page.tsx`](src/app/partner/page.tsx) with live reviews + partner reply UI.

### Phase 3 — Admin Platform Completion
* Created [`src/lib/admin-platform.ts`](src/lib/admin-platform.ts) with `PlatformSetting`, `CommissionChangeLog`, `Dispute`, `AdminAuditLog`, and `Restaurant.isSuspended` support.
* Commission updates (`0–5000` bps) write `CommissionChangeLog` + `AdminAuditLog` and **never** retroactively mutate historical `OrderFinancialSnapshot` rows.
* Dispute resolution validates refund/commission-reversal magnitudes against `validateAdjustmentWithinBounds()`, creates idempotent `FinancialAdjustment` rows atomically, logs `AdminAuditLog`, and notifies the customer.
* Added APIs: [`/api/admin/commissions`](src/app/api/admin/commissions/route.ts), [`/api/admin/restaurants`](src/app/api/admin/restaurants/route.ts), [`/api/admin/disputes`](src/app/api/admin/disputes/route.ts), [`/api/admin/disputes/[id]`](src/app/api/admin/disputes/[id]/route.ts), [`/api/admin/audit-logs`](src/app/api/admin/audit-logs/route.ts), and audit logging on [`/api/admin/partner-applications/[id]`](src/app/api/admin/partner-applications/[id]/route.ts).
* Upgraded [`src/app/admin/partners/page.tsx`](src/app/admin/partners/page.tsx) with **Applications**, **Restaurants & Commissions**, **Disputes & Ledger**, and **Audit Log** tabs.

### Phase 4 — Menu Variants & Add-ons
* Created [`src/lib/dish-variants.ts`](src/lib/dish-variants.ts) with Zod validation (`CustomizationGroupsSchema`) and server-side integer paise calculation (`validateAndPriceDishCustomizations()`, `computeUnitPriceInr()`).
* Wired into [`src/lib/commerce.ts`](src/lib/commerce.ts) (`addToCart`, `viewCart`, `placeOrder`, `getMenu`), [`/api/commerce/cart`](src/app/api/commerce/cart/route.ts), [`src/lib/partner-menu.ts`](src/lib/partner-menu.ts), [`src/types/twiggy.ts`](src/types/twiggy.ts), [`src/components/MenuModal.tsx`](src/components/MenuModal.tsx), and [`src/app/page.tsx`](src/app/page.tsx).

### Phase 5 — Customer Notifications
* Created [`src/lib/notifications.ts`](src/lib/notifications.ts) with idempotent `eventKey` deduplication (`createNotificationIdempotent`).
* Wired into `placeOrder`, `cancelOrder`, `transitionPartnerOrder`, and `resolveDisputeAsAdmin`.
* Added [`/api/notifications`](src/app/api/notifications/route.ts) and [`src/components/NotificationBell.tsx`](src/components/NotificationBell.tsx) mounted in [`src/components/MarketplaceNavbar.tsx`](src/components/MarketplaceNavbar.tsx).

### Phase 6 — Payments & Payouts Architecture
* Created [`src/lib/payments.ts`](src/lib/payments.ts) with server-validated `PaymentIntent` creation, constant-time HMAC-SHA256 webhook signature verification (`verifyWebhookSignature`), idempotent `PaymentWebhookEvent` recording, `isLivePaymentConfigured()` guard (disabled by default), and `attemptPartnerSettlementPayout()` boundary.
* Added [`/api/payments/intents`](src/app/api/payments/intents/route.ts) and [`/api/payments/webhook`](src/app/api/payments/webhook/route.ts).

### Database Schema & SQL Additions
* Updated [`prisma/schema.prisma`](prisma/schema.prisma) and created additive DDL at [`prisma/sql/stage3_mvp_completion.sql`](prisma/sql/stage3_mvp_completion.sql). Regenerated local Prisma client (`npx prisma generate`).

### Independent Verification Fixes Applied
* Updated [`package.json`](package.json) and created [`scripts/run-tests.ts`](scripts/run-tests.ts) so `npm test` discovers and runs all 16 `.test.ts` files (59 subtests).
* Wrapped `cancelOrder()` + `createNotificationIdempotent()` in a single `prisma.$transaction` in [`src/lib/commerce.ts`](src/lib/commerce.ts).
* Added `Restaurant.rating` recalculation to `moderateReviewAsAdmin()` in [`src/lib/reviews.ts`](src/lib/reviews.ts).
* Added non-snapshotted order refund cap in `resolveDisputeAsAdmin()` in [`src/lib/admin-platform.ts`](src/lib/admin-platform.ts).
* Included `SESSION_COOKIE_NAME` identity in `/api/vision/analyze` DB rate-limit keys.
* Added **Issue Refund** button to Disputes tab in [`src/app/admin/partners/page.tsx`](src/app/admin/partners/page.tsx).

---

## 3. Known Limitations & External Dependencies

1. **Staging Browser E2E (`BLOCKED`):** `.env.staging` still has timestamp `2026-12-26T23:17:14.1712003+05:30`; live PostgreSQL + Playwright browser execution requires the user to update `.env.staging` with the rotated staging password.
2. **Production Migration Pending:** Production (`gpbmfafadxbvvxhrmgsi`) remains on the pre-Stage-1 schema until explicit user approval.
3. **External Payment/Payout/Email/SMS Providers:** Live Razorpay charges, bank payouts, and external email/SMS/push notifications remain disabled until provider credentials are configured.
