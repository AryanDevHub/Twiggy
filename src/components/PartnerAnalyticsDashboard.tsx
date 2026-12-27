"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { VOICE_CONTROL_EVENT, type VoiceUiAction } from "@/lib/voice-control";
import {
  ArrowUpDown,
  BarChart3,
  Clock,
  Download,
  Flame,
  IndianRupee,
  ShoppingBag,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  buildAnalyticsCsv,
  computePartnerAnalytics,
  type AnalyticsDishMeta,
  type AnalyticsOrderInput,
  type AnalyticsPeriod,
  type AnalyticsReviewInput,
} from "@/lib/partner-analytics";

interface PartnerAnalyticsDashboardProps {
  restaurantName: string;
  orders: AnalyticsOrderInput[];
  reviews: AnalyticsReviewInput[];
  dishes: AnalyticsDishMeta[];
  commissionBps?: number;
  isDemoMode?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  DELIVERED: "#10B981",
  PREPARING: "#F59E0B",
  ACCEPTED: "#EA580C",
  PLACED: "#8B5CF6",
  READY_FOR_PICKUP: "#06B6D4",
  HANDED_TO_RIDER: "#3B82F6",
  CANCELLED: "#F43F5E",
};

export function PartnerAnalyticsDashboard({
  restaurantName,
  orders,
  reviews,
  dishes,
  commissionBps = 1800,
  isDemoMode = false,
}: PartnerAnalyticsDashboardProps) {
  const [period, setPeriod] = useState<AnalyticsPeriod>("30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [sortBy, setSortBy] = useState<"revenueInr" | "orders" | "unitsSold" | "rating">(
    "revenueInr",
  );
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computePartnerAnalytics({
        orders,
        reviews,
        dishes,
        commissionBps,
        period,
        customStart: customStart || undefined,
        customEnd: customEnd || undefined,
      }),
    [orders, reviews, dishes, commissionBps, period, customStart, customEnd],
  );

  const sortedDishes = useMemo(() => {
    const copy = [...report.topDishes];
    copy.sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortDir === "desc" ? -diff : diff;
    });
    return copy;
  }, [report.topDishes, sortBy, sortDir]);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  const handleExportCsv = () => {
    const csv = buildAnalyticsCsv(report);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-analytics-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const onVoice = (ev: Event) => {
      const action = (ev as CustomEvent<VoiceUiAction>).detail;
      if (!action || action.type !== "ANALYTICS_CONTROL") return;
      if (action.period) setPeriod(action.period);
      if (action.exportCsv) {
        const csv = buildAnalyticsCsv(report);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-analytics-${action.period ?? period}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    };
    window.addEventListener(VOICE_CONTROL_EVENT, onVoice);
    return () => window.removeEventListener(VOICE_CONTROL_EVENT, onVoice);
  }, [period, report, restaurantName]);

  const maxTrendGross = Math.max(1, ...report.revenue.trend.map((t) => t.grossInr));
  const maxDishRev = Math.max(1, ...report.topDishes.map((d) => d.revenueInr));
  const maxHourOrders = Math.max(1, ...report.peakHours.map((h) => h.orders));
  const peakHour = report.peakHours.reduce(
    (best, h) => (h.orders > best.orders ? h : best),
    report.peakHours[0],
  );

  // SVG Donut segments for order status distribution
  const totalOrdersForDonut = Math.max(1, report.orders.total);
  let cumulativePct = 0;
  const donutSegments = report.orders.statusDistribution.map((s) => {
    const pct = (s.count / totalOrdersForDonut) * 100;
    const start = cumulativePct;
    cumulativePct += pct;
    return { ...s, start, pct, color: STATUS_COLORS[s.status] ?? "#A1A1AA" };
  });

  // SVG Line & Area Chart points for Revenue Trend
  const chartPoints = report.revenue.trend;
  const svgW = 540;
  const svgH = 180;
  const padX = 36;
  const padY = 18;
  const innerW = svgW - padX * 2;
  const innerH = svgH - padY * 2 - 14;

  const computedPts = chartPoints.map((pt, idx) => {
    const x =
      chartPoints.length <= 1
        ? padX + innerW / 2
        : padX + (idx / (chartPoints.length - 1)) * innerW;
    const grossY = padY + innerH - (pt.grossInr / maxTrendGross) * innerH;
    const netY = padY + innerH - (pt.netInr / maxTrendGross) * innerH;
    return { ...pt, x, grossY, netY };
  });

  const grossPathD = computedPts
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.grossY.toFixed(1)}`)
    .join(" ");

  const netPathD = computedPts
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.netY.toFixed(1)}`)
    .join(" ");

  const baseLineY = (padY + innerH).toFixed(1);
  const grossAreaD =
    computedPts.length > 1
      ? `${grossPathD} L${computedPts[computedPts.length - 1].x.toFixed(1)},${baseLineY} L${computedPts[0].x.toFixed(1)},${baseLineY} Z`
      : "";
  const netAreaD =
    computedPts.length > 1
      ? `${netPathD} L${computedPts[computedPts.length - 1].x.toFixed(1)},${baseLineY} L${computedPts[0].x.toFixed(1)},${baseLineY} Z`
      : "";

  const activeHoverPt =
    hoveredPointIdx !== null && computedPts[hoveredPointIdx]
      ? computedPts[hoveredPointIdx]
      : null;
  const activeDonutSeg =
    hoveredStatus !== null
      ? donutSegments.find((s) => s.status === hoveredStatus) ?? null
      : null;

  return (
    <div className="space-y-6 rounded-3xl border border-white/10 bg-[#0B0B10] p-4 text-zinc-100 shadow-2xl sm:p-6">
      {/* Header + Period Filters + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
              <BarChart3 className="h-3.5 w-3.5" />
              Restaurant Intelligence · {report.periodLabel}
            </span>
            {isDemoMode && (
              <span className="rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-300">
                DEMO DATASET
              </span>
            )}
          </div>
          <h2 className="mt-2 font-serif text-xl font-bold text-white sm:text-2xl">
            {restaurantName} — Revenue, Orders &amp; Customer Insights
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 text-xs">
            {(
              [
                { id: "today", label: "Today" },
                { id: "7d", label: "7D" },
                { id: "30d", label: "30D" },
                { id: "90d", label: "90D" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setHoveredPointIdx(null);
                    setPeriod(p.id);
                  }}
                  className={`relative min-h-[34px] rounded-lg px-2.5 py-1 font-semibold transition ${
                    active ? "text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="analytics-period-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 shadow"
                    />
                  )}
                  <span className="relative z-10">{p.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {period === "custom" && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs">
          <label className="flex items-center gap-2 text-zinc-300">
            From:
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-xs text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            To:
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-xs text-white"
            />
          </label>
        </div>
      )}

      {/* A & B: Revenue & Order KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Gross Sales",
            value: `₹${report.revenue.grossSalesInr.toLocaleString("en-IN")}`,
            sub: `Net ₹${report.revenue.netRevenueInr.toLocaleString("en-IN")} · Comm ₹${report.revenue.commissionInr.toLocaleString("en-IN")}`,
            icon: IndianRupee,
            accent: "text-amber-400",
          },
          {
            label: "Average Order Value",
            value: `₹${report.revenue.averageOrderValueInr}`,
            sub: `${report.revenue.growthPercent >= 0 ? "+" : ""}${report.revenue.growthPercent}% vs prior period`,
            icon: TrendingUp,
            accent: "text-emerald-400",
          },
          {
            label: "Orders & Prep Time",
            value: `${report.orders.total} orders`,
            sub: `${report.orders.delivered} delivered · ${report.orders.cancelled} cancelled · ${report.orders.avgPrepMinutes}m avg prep`,
            icon: ShoppingBag,
            accent: "text-violet-400",
          },
          {
            label: "Repeat Customer Rate",
            value: `${report.customers.repeatRatePct}%`,
            sub: `${report.customers.repeatCustomers} repeat / ${report.customers.totalCustomers} total · ₹${report.customers.avgSpendPerCustomerInr} avg spend`,
            icon: Users,
            accent: "text-fuchsia-400",
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={`${kpi.label}-${period}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: idx * 0.05, ease: "easeOut" }}
              whileHover={{ y: -2 }}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md transition-colors hover:border-amber-500/35 hover:bg-white/[0.06]"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>{kpi.label}</span>
                <span className="rounded-xl bg-white/[0.06] p-1.5">
                  <Icon className={`h-4 w-4 ${kpi.accent}`} />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-white">
                {kpi.value}
              </p>
              <p className="mt-1 text-[11px] text-zinc-400">{kpi.sub}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Financial Breakdown Strip */}
      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs sm:grid-cols-5">
        <div>
          <p className="text-zinc-400">Gross Sales</p>
          <p className="mt-0.5 font-mono font-bold text-white">₹{report.revenue.grossSalesInr}</p>
        </div>
        <div>
          <p className="text-zinc-400">Commission ({(commissionBps / 100).toFixed(0)}%)</p>
          <p className="mt-0.5 font-mono font-bold text-amber-300">-₹{report.revenue.commissionInr}</p>
        </div>
        <div>
          <p className="text-zinc-400">Discounts</p>
          <p className="mt-0.5 font-mono font-bold text-violet-300">-₹{report.revenue.discountsInr}</p>
        </div>
        <div>
          <p className="text-zinc-400">Refunds</p>
          <p className="mt-0.5 font-mono font-bold text-rose-400">-₹{report.revenue.refundsInr}</p>
        </div>
        <div>
          <p className="text-zinc-400">Net Revenue</p>
          <p className="mt-0.5 font-mono font-bold text-emerald-400">₹{report.revenue.netRevenueInr}</p>
        </div>
      </div>

      {/* Charts Row: Revenue Trend Line Chart + Order Status Donut Chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Revenue Trend (Gross vs Net)</h3>
              <p className="text-[11px] text-zinc-400">
                Daily/hourly revenue curve across {report.periodLabel}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Gross
              </span>
              <span className="inline-flex items-center gap-1 text-violet-300">
                <span className="h-2 w-2 rounded-full bg-violet-400" /> Net
              </span>
            </div>
          </div>

          {chartPoints.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-500">
              No orders in this date window.
            </p>
          ) : (
            <div className="relative w-full overflow-x-auto">
              {activeHoverPt && (
                <div className="pointer-events-none absolute right-2 top-1 z-10 rounded-xl border border-white/15 bg-zinc-950/90 px-3 py-1.5 text-[11px] shadow-xl backdrop-blur-md">
                  <p className="font-semibold text-white">{activeHoverPt.label}</p>
                  <p className="font-mono text-amber-300">
                    Gross: ₹{activeHoverPt.grossInr.toLocaleString("en-IN")}
                  </p>
                  <p className="font-mono text-violet-300">
                    Net: ₹{activeHoverPt.netInr.toLocaleString("en-IN")}
                  </p>
                </div>
              )}
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-48 w-full min-w-[320px]"
                role="img"
                aria-label="Revenue trend line chart"
                onMouseLeave={() => setHoveredPointIdx(null)}
              >
                <defs>
                  <linearGradient id="grossAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="netAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A855F7" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#A855F7" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Gridlines & Y-axis ticks */}
                <line x1={padX} y1={padY} x2={svgW - padX} y2={padY} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <line x1={padX} y1={padY + innerH / 2} x2={svgW - padX} y2={padY + innerH / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                <line x1={padX} y1={padY + innerH} x2={svgW - padX} y2={padY + innerH} stroke="rgba(255,255,255,0.14)" />
                <text x={padX - 4} y={padY + 3} textAnchor="end" fill="#71717A" fontSize="8">
                  ₹{Math.round(maxTrendGross)}
                </text>
                <text x={padX - 4} y={padY + innerH / 2 + 3} textAnchor="end" fill="#71717A" fontSize="8">
                  ₹{Math.round(maxTrendGross / 2)}
                </text>
                <text x={padX - 4} y={padY + innerH + 3} textAnchor="end" fill="#71717A" fontSize="8">
                  ₹0
                </text>

                {computedPts.length > 1 && (
                  <>
                    <motion.path
                      key={`gross-area-${period}`}
                      d={grossAreaD}
                      fill="url(#grossAreaGrad)"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.6 }}
                    />
                    <motion.path
                      key={`net-area-${period}`}
                      d={netAreaD}
                      fill="url(#netAreaGrad)"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.6, delay: 0.08 }}
                    />
                    <motion.path
                      key={`gross-line-${period}`}
                      d={grossPathD}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0, opacity: 0.3 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.75, ease: "easeOut" }}
                    />
                    <motion.path
                      key={`net-line-${period}`}
                      d={netPathD}
                      fill="none"
                      stroke="#A855F7"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0, opacity: 0.3 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.75, delay: 0.1, ease: "easeOut" }}
                    />
                  </>
                )}

                {activeHoverPt && (
                  <line
                    x1={activeHoverPt.x}
                    y1={padY}
                    x2={activeHoverPt.x}
                    y2={padY + innerH}
                    stroke="rgba(245, 158, 11, 0.45)"
                    strokeDasharray="3 3"
                  />
                )}

                {computedPts.map((pt, idx) => {
                  const isHovered = hoveredPointIdx === idx;
                  return (
                    <g
                      key={pt.label}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPointIdx(idx)}
                    >
                      <rect
                        x={pt.x - 14}
                        y={padY}
                        width="28"
                        height={innerH + 14}
                        fill="transparent"
                      />
                      {isHovered && (
                        <circle
                          cx={pt.x}
                          cy={pt.grossY}
                          r="7"
                          fill="rgba(245, 158, 11, 0.25)"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.grossY}
                        r={isHovered ? "4.5" : "3"}
                        fill="#F59E0B"
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.netY}
                        r={isHovered ? "4" : "2.5"}
                        fill="#A855F7"
                      />
                      <text
                        x={pt.x}
                        y={svgH - 4}
                        textAnchor="middle"
                        fill={isHovered ? "#FCD34D" : "#A1A1AA"}
                        fontSize="8.5"
                        fontWeight={isHovered ? "bold" : "normal"}
                      >
                        {pt.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Order Status Donut */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <h3 className="text-sm font-bold text-white">Order Status Distribution</h3>
          <p className="text-[11px] text-zinc-400">
            {report.orders.pending} active · {report.orders.delivered} delivered · {report.orders.cancelled} cancelled
          </p>
          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row lg:flex-col">
            <svg viewBox="0 0 100 100" className="h-36 w-36 shrink-0" role="img" aria-label="Order status donut chart">
              <circle cx="50" cy="50" r="36" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="14" />
              {donutSegments.map((seg, idx) => {
                const isActive = hoveredStatus === seg.status;
                const dimmed = hoveredStatus !== null && !isActive;
                return (
                  <motion.circle
                    key={`${seg.status}-${period}`}
                    cx="50"
                    cy="50"
                    r="36"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? 17 : 14}
                    strokeDashoffset={-((seg.start / 100) * 226.2)}
                    transform="rotate(-90 50 50)"
                    initial={{ strokeDasharray: `0 226.2`, opacity: 0.4 }}
                    animate={{
                      strokeDasharray: `${(seg.pct / 100) * 226.2} 226.2`,
                      opacity: dimmed ? 0.35 : 1,
                    }}
                    transition={{ duration: 0.65, delay: idx * 0.06, ease: "easeOut" }}
                    className="cursor-pointer transition-[stroke-width]"
                    onMouseEnter={() => setHoveredStatus(seg.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                  />
                );
              })}
              <text x="50" y="49" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="bold">
                {activeDonutSeg ? activeDonutSeg.count : report.orders.total}
              </text>
              <text x="50" y="61" textAnchor="middle" fill="#A1A1AA" fontSize="6.5">
                {activeDonutSeg ? activeDonutSeg.status.replace(/_/g, " ").slice(0, 11) : "TOTAL"}
              </text>
            </svg>
            <div className="w-full space-y-1.5 text-xs">
              {donutSegments.map((seg) => {
                const isActive = hoveredStatus === seg.status;
                return (
                  <div
                    key={seg.status}
                    onMouseEnter={() => setHoveredStatus(seg.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-0.5 transition ${
                      isActive ? "bg-white/10" : "hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-zinc-300">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                      {seg.status.replace(/_/g, " ")}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {seg.count} ({seg.pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* C & F: Top-Performing Dishes (Horizontal Bar + Sortable Table) & Category Contribution */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <h3 className="text-sm font-bold text-white">Top-Selling Dishes (Revenue Bar)</h3>
          <div className="mt-3 space-y-2.5">
            {report.topDishes.slice(0, 6).map((d, idx) => {
              const widthPct = Math.round((d.revenueInr / maxDishRev) * 100);
              return (
                <div key={`${d.name}-${period}`} className="group space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-zinc-200">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                        #{idx + 1}
                      </span>
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-amber-300">
                      ₹{d.revenueInr} · {d.unitsSold} sold
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${widthPct}%` }}
                      transition={{ duration: 0.55, delay: idx * 0.05, ease: "easeOut" }}
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-violet-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <h3 className="text-sm font-bold text-white">Category Performance</h3>
          <div className="mt-3 space-y-2.5">
            {report.categories.map((cat, idx) => {
              const widthPct = Math.min(100, Math.round(cat.contributionPct));
              return (
                <div key={`${cat.category}-${period}`} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-zinc-200">{cat.category}</span>
                    <span className="font-mono text-zinc-300">
                      ₹{cat.revenueInr} ({cat.contributionPct}%) · {cat.orders} orders
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${widthPct}%` }}
                      transition={{ duration: 0.55, delay: idx * 0.05, ease: "easeOut" }}
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sortable Top-Performing Dishes Table */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
        <h3 className="mb-3 text-sm font-bold text-white">Dish Performance Leaderboard</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-zinc-400">
                <th className="py-2 pr-3">Dish</th>
                <th className="py-2 pr-3">
                  <button type="button" onClick={() => toggleSort("orders")} className="inline-flex items-center gap-1 hover:text-white">
                    Orders <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3">
                  <button type="button" onClick={() => toggleSort("revenueInr")} className="inline-flex items-center gap-1 hover:text-white">
                    Revenue <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3">
                  <button type="button" onClick={() => toggleSort("unitsSold")} className="inline-flex items-center gap-1 hover:text-white">
                    Units Sold <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2">
                  <button type="button" onClick={() => toggleSort("rating")} className="inline-flex items-center gap-1 hover:text-white">
                    Rating <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sortedDishes.map((d) => (
                <tr key={d.name} className="text-zinc-200">
                  <td className="py-2.5 pr-3 font-medium">{d.name}</td>
                  <td className="py-2.5 pr-3 font-mono">{d.orders}</td>
                  <td className="py-2.5 pr-3 font-mono text-amber-300">₹{d.revenueInr}</td>
                  <td className="py-2.5 pr-3 font-mono">{d.unitsSold}</td>
                  <td className="py-2.5 font-mono text-emerald-400">★ {d.rating.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* E, D & G: Peak Hours Heatmap + Customer Segments + Reviews Sentiment */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Clock className="h-4 w-4 text-amber-400" /> Peak Ordering Hours
            </h3>
            {peakHour && peakHour.orders > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                <Flame className="h-3 w-3" /> Peak: {peakHour.label} ({peakHour.orders} orders)
              </span>
            )}
          </div>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
            {report.peakHours.map((h, idx) => {
              const intensity = h.orders / maxHourOrders;
              const isPeak = peakHour && peakHour.orders > 0 && peakHour.hour === h.hour;
              return (
                <motion.div
                  key={`${h.hour}-${period}`}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.25, delay: idx * 0.015 }}
                  whileHover={{ scale: 1.07 }}
                  title={`${h.label}: ${h.orders} orders (₹${h.revenueInr})`}
                  className={`flex flex-col items-center rounded-lg border p-1.5 text-center transition-colors ${
                    isPeak
                      ? "border-amber-400/70 ring-1 ring-amber-400/40"
                      : "border-white/5 hover:border-white/25"
                  }`}
                  style={{
                    backgroundColor:
                      h.orders === 0
                        ? "rgba(255,255,255,0.02)"
                        : `rgba(234, 88, 12, ${0.2 + intensity * 0.65})`,
                  }}
                >
                  <span className="font-mono text-[10px] text-zinc-300">
                    {String(h.hour).padStart(2, "0")}h
                  </span>
                  <div className="my-1 flex h-5 w-1.5 items-end overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.round(intensity * 100)}%` }}
                      transition={{ duration: 0.45, delay: idx * 0.015 }}
                      className="w-full rounded-full bg-amber-300"
                    />
                  </div>
                  <span className="font-mono text-xs font-bold text-white">
                    {h.orders}
                  </span>
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-xs">
            <h3 className="text-sm font-bold text-white">Customer Retention Summary</h3>
            <div className="mt-3 space-y-2">
              {report.customers.summaryRows.map((row) => (
                <div key={row.segment} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2">
                  <div>
                    <p className="font-semibold text-zinc-200">{row.segment}</p>
                    <p className="text-[11px] text-zinc-400">{row.orders} orders</p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="font-bold text-white">{row.customers} users</p>
                    <p className="text-[11px] text-amber-300">₹{row.avgSpendInr} avg</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Ratings &amp; Sentiment</h3>
              <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-400">
                <Star className="h-3.5 w-3.5 fill-current" />
                {report.reviews.averageRating.toFixed(1)} ({report.reviews.totalReviews})
              </span>
            </div>
            <p className="mt-2 text-[11px] text-zinc-400">
              Grounded in review text: {report.reviews.sentimentSummary.positiveCount} positive ·{" "}
              {report.reviews.sentimentSummary.neutralCount} neutral ·{" "}
              {report.reviews.sentimentSummary.negativeCount} negative
            </p>
            {report.reviews.sentimentSummary.topKeywords.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {report.reviews.sentimentSummary.topKeywords.map((kw) => (
                  <span key={kw} className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                    #{kw}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
