# TWIGGY GENIE — FINAL ACCEPTANCE MATRIX

**Date:** 2026-12-27

| Functional Area | Status | Evidence (Code / Routes / Tests) |
| --- | --- | --- |
| Customer Auth, Sessions & Rate Limiting | **IMPLEMENTED & VERIFIED** | `src/app/api/auth/login/route.ts`, `src/app/api/auth/signup/route.ts`, `src/lib/rate-limit.ts`, `tests/phase_security_ratelimit.test.ts` (3/3 PASS) |
| Guest & Customer Demo Isolation | **IMPLEMENTED BUT UNVERIFIED** (Browser) | `src/app/api/auth/guest/route.ts`, `src/app/guest/customer/page.tsx` (Playwright Journey A blocked on `.env.staging`) |
| Restaurant Discovery, Menus & Safety Policy | **IMPLEMENTED & VERIFIED** | `src/lib/commerce.ts`, `src/lib/policy.ts`, `tests/policy.test.ts` (6/6 PASS), Guardrails (64/64 PASS) |
| Menu Variants & Add-ons (Paise Pricing) | **IMPLEMENTED & VERIFIED** | `src/lib/dish-variants.ts`, `src/lib/commerce.ts`, `src/components/MenuModal.tsx`, `tests/phase_variants_addons.test.ts` (3/3 PASS) |
| Cart, SHA-256 Preview & Order Placement | **IMPLEMENTED & VERIFIED** | `src/lib/commerce.ts`, `src/app/checkout/page.tsx`, `tests/policy.test.ts`, Guardrails (64/64 PASS) |
| Genie Grocery Marketplace, Wallet & Coupons | **IMPLEMENTED & VERIFIED** | `src/lib/grocery.ts`, `src/app/grocery/page.tsx`, `tests/grocery.test.ts` (6/6 PASS) |
| AI Companion, Vision (DB Rate Limit) & Taste DNA | **IMPLEMENTED & VERIFIED** | `src/app/api/chat/route.ts`, `src/app/api/vision/analyze/route.ts`, `src/lib/personalization.ts`, `tests/phase1_intelligence.test.ts` (6/6), `tests/phase2_auth_dna.test.ts` (3/3) |
| Customer Reviews & Partner Replies | **IMPLEMENTED & VERIFIED** (Unit/API) | `src/lib/reviews.ts`, `src/app/api/reviews/route.ts`, `src/components/OrderReviewForm.tsx`, `src/components/MenuModal.tsx`, `src/app/partner/page.tsx`, `tests/phase_reviews.test.ts` (3/3 PASS) |
| In-App Customer Notifications | **IMPLEMENTED & VERIFIED** (Unit/API) | `src/lib/notifications.ts`, `src/app/api/notifications/route.ts`, `src/components/NotificationBell.tsx`, `tests/phase_notifications.test.ts` (1/1 PASS) |
| Partner Onboarding, Orders, Menu & Demo Sandbox | **IMPLEMENTED BUT UNVERIFIED** (Browser) | `src/lib/partner-*.ts`, `src/app/partner/page.tsx`, `tests/stage1_partner_foundation.test.ts` (10/10), `tests/stage2_*.test.ts` (9/9); Playwright B/D blocked on `.env.staging` |
| Admin Approvals, Commissions, Disputes & Audit Log | **IMPLEMENTED & VERIFIED** (Unit/API) | `src/lib/admin-platform.ts`, `src/app/api/admin/*`, `src/app/admin/partners/page.tsx`, `tests/phase_admin_platform.test.ts` (3/3 PASS); Playwright C blocked on `.env.staging` |
| MCP Server (Exact 8 Tools + XML Sanitizer) | **IMPLEMENTED & VERIFIED** | `src/app/api/mcp/route.ts`, `tests/policy.test.ts`, Guardrails (64/64 PASS) |
| Payment Provider Abstraction & Webhook HMAC | **IMPLEMENTED & VERIFIED** (Mocked) | `src/lib/payments.ts`, `src/app/api/payments/*`, `tests/phase_payments.test.ts` (3/3 PASS) |
| Live Payment Gateway, Bank Payouts & Email/SMS/Push | **BLOCKED BY EXTERNAL DEPENDENCY** | Disabled (`isLivePaymentConfigured() === false`); requires Razorpay merchant keys & notification provider keys |
