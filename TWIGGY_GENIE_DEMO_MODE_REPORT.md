# TWIGGY GENIE — DEMO MODE REPORT

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Demo Architecture & Isolation Guarantees

* **Customer Guest Demo (`POST /api/auth/guest?demo=1`):**
  * Provisions an ephemeral `User` record with `isGuest: true`, `isDemo: true`, `platformRoles: ["CUSTOMER"]`, and 24-hour `sessionExpiresAt` TTL.
  * Initialized with **Aarav Sharma** (`guest.customer@twiggy.demo`), `Bengaluru, Karnataka`, `Vegetarian`, `["peanut"]` allergen safety, `₹500` (`₹250–₹500`) budget, and `Balanced nutrition` fitness goal ([`src/lib/demo-fixtures.ts`](src/lib/demo-fixtures.ts)).
  * `GET /api/commerce/orders` appends 9 realistic sample orders (`DEMO-CUST-901`..`DEMO-CUST-909`) across `DELIVERED`, `PLACED`, `ACCEPTED`, `PREPARING`, `READY_FOR_PICKUP`, and `CANCELLED` states strictly in-memory for `user.isDemo === true` — never inserting fake rows into production `Order` or `Restaurant` tables.
  * Demo customers are blocked from submitting public reviews (`403 DEMO_REVIEWS_ISOLATED`), filing live disputes (`403 DEMO_DISPUTE_BLOCKED`), or accessing admin/partner resources.

* **Partner Restaurant Demo (`POST /api/partner/demo`):**
  * Supports both custom onboarding (`/partner/apply?demo=1`) and one-click **Explore Restaurant Dashboard (The Urban Tandoor)** from `/login` (`{ quickDefault: true }`).
  * Provisions an isolated `DemoPartnerSession` referencing immutable template `R_DEMO_TEMPLATE` with optimistic version locking (`version`) and DB-backed rate limiting (`checkDemoRateLimitDb`).
  * Populates **The Urban Tandoor** (`Bengaluru, Karnataka`, `North Indian`, `4.5/5`, `10:00-23:30`, `18%` commission) with **15 menu items**, **18 sample orders** across `Today` / `7D` / `30D` / `90D`, and **8 realistic reviews**.
  * All 8 partner sections (`Overview`, `Orders`, `Menu Management`, `Analytics`, `Reviews`, `Earnings & Settlements`, `Restaurant Profile`, `Settings`) mutate only `DemoPartnerSession` JSON state and are resettable via `Reset Demo Orders` or `DELETE /api/partner/demo`.

## 2. Entry Points & Tests

* Entry points: `/login` (`Continue as Guest User`, `Continue as Guest Restaurant`, `Explore Restaurant Dashboard`), `/guest/customer`, `/partner/apply?demo=1`, `/partner?demo=1`.
* Verified via [`tests/phase_demo_analytics.test.ts`](tests/phase_demo_analytics.test.ts) and [`tests/e2e/demo_analytics.spec.ts`](tests/e2e/demo_analytics.spec.ts).
