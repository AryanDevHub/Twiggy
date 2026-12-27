# TWIGGY GENIE — PRODUCTION RUNBOOK

**Target Production Supabase Project:** `gpbmfafadxbvvxhrmgsi`  
**Target Staging Supabase Project:** `nbhnwpelwgdwplwasphl`  
*(This is a runbook only. Do NOT execute production steps until explicitly approved.)*

---

## 1. Environment Variable Checklist (No Secret Values)

* `DATABASE_URL` — Production Supabase PostgreSQL connection string (`gpbmfafadxbvvxhrmgsi`)
* `GEMINI_API_KEY` (and optional `GEMINI_API_KEY_FALLBACK`) — Gemini 2.5 Flash & Vision
* `JUDGE_DEMO_PASSWORD` — Required in Vercel for judge demo login (never hardcode in source)
* `YOUTUBE_API_KEY` — Optional; when absent, recipe tutorial falls back to safe YouTube search URL
* `PAYMENT_LIVE_MODE` — Keep `"false"` until Razorpay merchant account is ready
* `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — Required only when enabling live payments

## 2. Database Backup Procedure (Before Migration)

1. Open Supabase Dashboard for project `gpbmfafadxbvvxhrmgsi`.
2. Navigate to **Database -> Backups** and trigger/verify a fresh manual snapshot before running any DDL.
3. Confirm existing `Restaurant` (120), `Dish` (3,000), `GroceryProduct`, `User`, and `Order` counts.

## 3. Ordered Migration Plan (Additive Only)

1. Verify staging (`nbhnwpelwgdwplwasphl`) first after updating `.env.staging`:
   - Apply [`prisma/sql/stage1_partner_foundation.sql`](prisma/sql/stage1_partner_foundation.sql) and [`prisma/sql/stage3_mvp_completion.sql`](prisma/sql/stage3_mvp_completion.sql) (or `npx prisma db push` against staging).
   - Run `npx tsx prisma/seed-partner-demo.ts` (idempotent demo template `R_DEMO_TEMPLATE` seed).
   - Run `npm run test:e2e`.
2. On Production (`gpbmfafadxbvvxhrmgsi`), after backup & approval:
   - Apply `prisma/sql/stage1_partner_foundation.sql`.
   - Apply `prisma/sql/stage3_mvp_completion.sql`.
   - Run `npx tsx prisma/seed-partner-demo.ts`.

## 4. Pre-Deployment Checks & Deployment

1. `npm test` (24/24) + all Stage 1/2/3 unit tests
2. `npm run eval -- --mode=guardrails` (64/64)
3. `npm run typecheck` (`tsc --noEmit`)
4. `npm run build` (`next build`)
5. Deploy via Vercel (`vercel --prod` or Git-connected main branch push after approval).

## 5. Post-Deployment Smoke Tests

* `GET /api/payments/intents` -> `{ liveModeEnabled: false, supportedProviders: ["simulated"] }`
* `POST /api/eval/token` -> returns `{ token }` for automated MCP checks
* `POST /api/auth/guest?demo=1` -> creates isolated demo user with `DEMO MODE`
* `GET /api/admin/commissions` (unauthenticated) -> `401 UNAUTHORIZED`

## 6. Rollback Plan

* All Stage 1 & Stage 3 schema changes are **strictly additive** (new tables + nullable/defaulted columns, `ON DELETE RESTRICT` on financial tables).
* Code rollback via Vercel Instant Rollback or `git revert` is safe without dropping financial tables.
* Never run `DROP TABLE` on `OrderFinancialSnapshot`, `FinancialAdjustment`, `Settlement`, `AdminAuditLog`, or `PaymentIntent`.

## 7. External Payment Activation Steps

1. Configure Razorpay merchant account & webhook endpoint `https://<domain>/api/payments/webhook`.
2. Subscribe to `payment.authorized`, `payment.captured`, `payment.failed`, `refund.processed`.
3. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `PAYMENT_LIVE_MODE=true` in Vercel.
