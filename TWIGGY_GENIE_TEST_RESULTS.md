# TWIGGY GENIE — TEST RESULTS

**Execution Date:** 2026-12-27  
**Environment:** Local development (Node.js + `tsx` + TypeScript 5.7.3 + Next.js 15.5.31)  
**Production Touched:** No  

| Command / Suite | Passed | Failed | Skipped | Exit Code | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| `npm test` (`tsx scripts/run-tests.ts`, all 16 `.test.ts` files) | 59 (16 files) | 0 | 0 | 0 | **PASS** |
| `npm run eval -- --mode=guardrails` | 64 | 0 | 0 | 0 | **PASS** |
| `npm run typecheck` (`tsc --noEmit`) | — | 0 | — | 0 | **PASS** |
| `npm run build` (`next build`, 40 routes) | — | 0 | — | 0 | **PASS** |
| `npm run test:e2e` (Playwright `stage2.spec.ts` + `stage3_mvp.spec.ts`) | 0 | 0 | 0 | — | **BLOCKED** (`.env.staging` requires rotated staging DB password) |
