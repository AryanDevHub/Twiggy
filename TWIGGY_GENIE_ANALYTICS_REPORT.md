# TWIGGY GENIE — ANALYTICS DASHBOARD REPORT

**Date:** 2026-12-27  
**Engine:** [`src/lib/partner-analytics.ts`](src/lib/partner-analytics.ts)  
**UI Component:** [`src/components/PartnerAnalyticsDashboard.tsx`](src/components/PartnerAnalyticsDashboard.tsx)  

---

## 1. Metrics & Formulas

All KPIs, charts, tables, and CSV exports are derived from the same filtered order & review dataset:

* **Gross Sales (`grossSalesInr`):** Sum of `order.totalAmount` for all non-`CANCELLED` orders in the selected period.
* **Commission (`commissionInr`):** `Math.round((grossSalesInr * commissionBps) / 10000)` (default `1800` bps = `18%`).
* **Net Revenue (`netRevenueInr`):** `Math.max(0, grossSalesInr - commissionInr - discountsInr - refundsInr)`.
* **Average Order Value (`averageOrderValueInr`):** `Math.round(grossSalesInr / activeNonCancelled.length)`.
* **Revenue Growth (`growthPercent`):** Percentage change vs the immediately preceding window of equal duration.
* **Repeat Customer Rate (`repeatRatePct`):** Percentage of period customers with `> 1` total non-cancelled orders.
* **Category Contribution (`contributionPct`):** `(categoryRevenue / totalCategoryRevenue) * 100`.
* **Grounded Sentiment:** Classifies reviews using rating + keyword matching against actual review text (`POSITIVE_WORDS`, `NEGATIVE_WORDS`), never fabricating metrics.

## 2. Interactive Visualizations & Export

* **Dark Obsidian Glassmorphism UI:** `#0B0B10` canvas, `bg-white/[0.04]` frosted cards, amber/orange (`#F59E0B` / `#EA580C`) & violet/magenta (`#8B5CF6` / `#D946EF`) accents, zero external charting dependencies.
* **Charts & Tables:**
  * Revenue Trend SVG Line Chart (Gross vs Net)
  * Order Status SVG Donut Chart
  * Top-Selling Dishes Horizontal Bar Chart + Sortable Leaderboard Table (`Orders`, `Revenue`, `Units Sold`, `Rating`)
  * Category Contribution Progress Bars
  * 24-Hour Peak Ordering Hours Heatmap
  * Customer Retention Summary Table & Grounded Review Sentiment Panel
* **Period Filters & CSV Export:** `Today`, `7D`, `30D`, `90D`, `Custom` date range, plus 1-click `Export CSV` (`buildAnalyticsCsv`).
