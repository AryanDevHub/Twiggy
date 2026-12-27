export type AnalyticsPeriod = "today" | "7d" | "30d" | "90d" | "custom";

export interface AnalyticsOrderInput {
  id: string;
  status: string;
  customerId?: string;
  customerName?: string;
  items: Array<{
    dishId: string;
    name: string;
    category?: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  totalAmount: number; // INR
  discountInr?: number;
  refundInr?: number;
  prepMinutes?: number;
  timestamps: {
    createdAt: string;
  };
}

export interface AnalyticsReviewInput {
  id: string;
  customerName: string;
  orderRef: string;
  dishName?: string;
  rating: number;
  comment: string;
  ownerReply?: string | null;
  createdAt: string;
}

export interface AnalyticsDishMeta {
  id: string;
  name: string;
  category: string;
  rating?: number;
}

export interface PartnerAnalyticsReport {
  period: AnalyticsPeriod;
  periodLabel: string;
  revenue: {
    grossSalesInr: number;
    netRevenueInr: number;
    commissionInr: number;
    discountsInr: number;
    refundsInr: number;
    averageOrderValueInr: number;
    growthPercent: number;
    trend: Array<{ label: string; grossInr: number; netInr: number; orders: number }>;
  };
  orders: {
    total: number;
    delivered: number;
    cancelled: number;
    pending: number;
    avgPrepMinutes: number;
    statusDistribution: Array<{ status: string; count: number; pct: number }>;
  };
  topDishes: Array<{
    dishId: string;
    name: string;
    category: string;
    orders: number;
    unitsSold: number;
    revenueInr: number;
    rating: number;
  }>;
  customers: {
    totalCustomers: number;
    newCustomers: number;
    repeatCustomers: number;
    repeatRatePct: number;
    avgSpendPerCustomerInr: number;
    retentionTrend: Array<{ label: string; newCount: number; repeatCount: number }>;
    summaryRows: Array<{
      segment: string;
      customers: number;
      orders: number;
      avgSpendInr: number;
    }>;
  };
  peakHours: Array<{ hour: number; label: string; orders: number; revenueInr: number }>;
  categories: Array<{
    category: string;
    orders: number;
    revenueInr: number;
    contributionPct: number;
  }>;
  reviews: {
    averageRating: number;
    totalReviews: number;
    distribution: Record<1 | 2 | 3 | 4 | 5, number>;
    sentimentSummary: {
      positiveCount: number;
      neutralCount: number;
      negativeCount: number;
      topKeywords: string[];
    };
    recent: AnalyticsReviewInput[];
  };
}

function getPeriodBounds(
  period: AnalyticsPeriod,
  now: Date,
  customStart?: string,
  customEnd?: string,
): { start: Date; end: Date; prevStart: Date; prevEnd: Date; label: string } {
  const end =
    period === "custom" && customEnd
      ? new Date(`${customEnd}T23:59:59.999Z`)
      : now;

  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const prevStart = new Date(start.getTime() - 86_400_000);
    return { start, end, prevStart, prevEnd: start, label: "Today" };
  }

  const daysMap: Record<Exclude<AnalyticsPeriod, "today" | "custom">, number> = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
  };

  if (period === "custom" && customStart) {
    const start = new Date(`${customStart}T00:00:00.000Z`);
    const span = Math.max(86_400_000, end.getTime() - start.getTime());
    const prevStart = new Date(start.getTime() - span);
    return { start, end, prevStart, prevEnd: start, label: `${customStart} to ${customEnd || "Today"}` };
  }

  const days = period === "custom" ? 30 : daysMap[period];
  const start = new Date(end.getTime() - days * 86_400_000);
  const prevStart = new Date(start.getTime() - days * 86_400_000);
  return { start, end, prevStart, prevEnd: start, label: `Last ${days} days` };
}

const POSITIVE_WORDS = ["fresh", "great", "amazing", "crispy", "hot", "authentic", "loved", "fast", "best", "delicious"];
const NEGATIVE_WORDS = ["cold", "late", "soggy", "missing", "salty", "slow", "delay", "burnt"];

export function computePartnerAnalytics(input: {
  orders: AnalyticsOrderInput[];
  reviews: AnalyticsReviewInput[];
  dishes?: AnalyticsDishMeta[];
  commissionBps?: number;
  period: AnalyticsPeriod;
  customStart?: string;
  customEnd?: string;
  now?: Date;
}): PartnerAnalyticsReport {
  const now = input.now ?? new Date();
  const commissionBps = input.commissionBps ?? 1800;
  const bounds = getPeriodBounds(input.period, now, input.customStart, input.customEnd);

  const dishMetaMap = new Map<string, AnalyticsDishMeta>();
  for (const d of input.dishes ?? []) {
    dishMetaMap.set(d.id, d);
    dishMetaMap.set(d.name.toLowerCase(), d);
  }

  const currentOrders = input.orders.filter((o) => {
    const t = new Date(o.timestamps.createdAt).getTime();
    return t >= bounds.start.getTime() && t <= bounds.end.getTime();
  });

  const prevOrders = input.orders.filter((o) => {
    const t = new Date(o.timestamps.createdAt).getTime();
    return t >= bounds.prevStart.getTime() && t < bounds.prevEnd.getTime();
  });

  const activeNonCancelled = currentOrders.filter((o) => o.status !== "CANCELLED");
  const prevGross = prevOrders
    .filter((o) => o.status !== "CANCELLED")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const grossSalesInr = activeNonCancelled.reduce((sum, o) => sum + o.totalAmount, 0);
  const discountsInr = currentOrders.reduce((sum, o) => sum + (o.discountInr ?? 0), 0);
  const refundsInr = currentOrders.reduce((sum, o) => sum + (o.refundInr ?? 0), 0);
  const commissionInr = Math.round((grossSalesInr * commissionBps) / 10000);
  const netRevenueInr = Math.max(0, grossSalesInr - commissionInr - discountsInr - refundsInr);
  const averageOrderValueInr =
    activeNonCancelled.length > 0
      ? Math.round(grossSalesInr / activeNonCancelled.length)
      : 0;

  const growthPercent =
    prevGross > 0
      ? Math.round(((grossSalesInr - prevGross) / prevGross) * 1000) / 10
      : grossSalesInr > 0
        ? 100
        : 0;

  // Trend buckets
  const trendMap = new Map<string, { grossInr: number; netInr: number; orders: number; sortKey: number }>();
  for (const o of activeNonCancelled) {
    const dt = new Date(o.timestamps.createdAt);
    const label =
      input.period === "today"
        ? `${String(dt.getHours()).padStart(2, "0")}:00`
        : dt.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
    const sortKey =
      input.period === "today"
        ? dt.getHours()
        : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    const prev = trendMap.get(label) ?? { grossInr: 0, netInr: 0, orders: 0, sortKey };
    const comm = Math.round((o.totalAmount * commissionBps) / 10000);
    prev.grossInr += o.totalAmount;
    prev.netInr += Math.max(0, o.totalAmount - comm - (o.discountInr ?? 0) - (o.refundInr ?? 0));
    prev.orders += 1;
    trendMap.set(label, prev);
  }
  const trend = Array.from(trendMap.entries())
    .sort((a, b) => a[1].sortKey - b[1].sortKey)
    .map(([label, v]) => ({
      label,
      grossInr: v.grossInr,
      netInr: v.netInr,
      orders: v.orders,
    }));

  // Orders analytics
  const delivered = currentOrders.filter((o) => o.status === "DELIVERED").length;
  const cancelled = currentOrders.filter((o) => o.status === "CANCELLED").length;
  const pending = currentOrders.length - delivered - cancelled;
  const prepList = currentOrders
    .map((o) => o.prepMinutes)
    .filter((m): m is number => typeof m === "number" && m > 0);
  const avgPrepMinutes =
    prepList.length > 0
      ? Math.round(prepList.reduce((a, b) => a + b, 0) / prepList.length)
      : 19;

  const statusCounts = new Map<string, number>();
  for (const o of currentOrders) {
    statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
  }
  const statusDistribution = Array.from(statusCounts.entries()).map(([status, count]) => ({
    status,
    count,
    pct: currentOrders.length > 0 ? Math.round((count / currentOrders.length) * 100) : 0,
  }));

  // Top dishes & Category performance
  const dishAgg = new Map<
    string,
    { dishId: string; name: string; category: string; orders: Set<string>; unitsSold: number; revenueInr: number; rating: number }
  >();
  const catAgg = new Map<string, { orders: Set<string>; revenueInr: number }>();

  for (const o of activeNonCancelled) {
    for (const item of o.items) {
      const meta = dishMetaMap.get(item.dishId) ?? dishMetaMap.get(item.name.toLowerCase());
      const category = item.category ?? meta?.category ?? "Mains";
      const key = item.name;
      const dPrev = dishAgg.get(key) ?? {
        dishId: item.dishId,
        name: item.name,
        category,
        orders: new Set<string>(),
        unitsSold: 0,
        revenueInr: 0,
        rating: meta?.rating ?? 4.6,
      };
      dPrev.orders.add(o.id);
      dPrev.unitsSold += item.quantity;
      dPrev.revenueInr += item.lineTotal;
      dishAgg.set(key, dPrev);

      const cPrev = catAgg.get(category) ?? { orders: new Set<string>(), revenueInr: 0 };
      cPrev.orders.add(o.id);
      cPrev.revenueInr += item.lineTotal;
      catAgg.set(category, cPrev);
    }
  }

  const topDishes = Array.from(dishAgg.values())
    .map((d) => ({
      dishId: d.dishId,
      name: d.name,
      category: d.category,
      orders: d.orders.size,
      unitsSold: d.unitsSold,
      revenueInr: d.revenueInr,
      rating: d.rating,
    }))
    .sort((a, b) => b.revenueInr - a.revenueInr);

  const totalCatRev = Array.from(catAgg.values()).reduce((s, c) => s + c.revenueInr, 0);
  const categories = Array.from(catAgg.entries())
    .map(([category, v]) => ({
      category,
      orders: v.orders.size,
      revenueInr: v.revenueInr,
      contributionPct: totalCatRev > 0 ? Math.round((v.revenueInr / totalCatRev) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenueInr - a.revenueInr);

  // Customer insights
  const custOrdersAllTime = new Map<string, number>();
  for (const o of input.orders) {
    if (o.status === "CANCELLED") continue;
    const cid = o.customerId ?? o.customerName ?? o.id;
    custOrdersAllTime.set(cid, (custOrdersAllTime.get(cid) ?? 0) + 1);
  }
  const periodCustSpend = new Map<string, { spend: number; orders: number }>();
  for (const o of activeNonCancelled) {
    const cid = o.customerId ?? o.customerName ?? o.id;
    const prev = periodCustSpend.get(cid) ?? { spend: 0, orders: 0 };
    prev.spend += o.totalAmount;
    prev.orders += 1;
    periodCustSpend.set(cid, prev);
  }

  let newCustomers = 0;
  let repeatCustomers = 0;
  let newOrders = 0;
  let repeatOrders = 0;
  let newSpend = 0;
  let repeatSpend = 0;

  for (const [cid, stat] of periodCustSpend.entries()) {
    const totalCount = custOrdersAllTime.get(cid) ?? stat.orders;
    if (totalCount > 1) {
      repeatCustomers += 1;
      repeatOrders += stat.orders;
      repeatSpend += stat.spend;
    } else {
      newCustomers += 1;
      newOrders += stat.orders;
      newSpend += stat.spend;
    }
  }
  const totalCustomers = newCustomers + repeatCustomers;
  const repeatRatePct =
    totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 1000) / 10 : 0;
  const avgSpendPerCustomerInr =
    totalCustomers > 0 ? Math.round(grossSalesInr / totalCustomers) : 0;

  const retentionTrend = trend.map((pt) => ({
    label: pt.label,
    newCount: Math.max(0, Math.round(pt.orders * (1 - repeatRatePct / 100))),
    repeatCount: Math.max(0, Math.round(pt.orders * (repeatRatePct / 100))),
  }));

  // Peak ordering hours (0..23)
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, "0")}:00`,
    orders: 0,
    revenueInr: 0,
  }));
  for (const o of currentOrders) {
    const h = new Date(o.timestamps.createdAt).getHours();
    if (hourBuckets[h]) {
      hourBuckets[h].orders += 1;
      if (o.status !== "CANCELLED") hourBuckets[h].revenueInr += o.totalAmount;
    }
  }

  // Reviews & grounded sentiment
  const periodReviews = input.reviews.filter((r) => {
    const t = new Date(r.createdAt).getTime();
    return t >= bounds.start.getTime() && t <= bounds.end.getTime();
  });
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let ratingSum = 0;
  let positiveCount = 0;
  let neutralCount = 0;
  let negativeCount = 0;
  const keywordCounts = new Map<string, number>();

  for (const r of periodReviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
    ratingSum += clamped;
    const lower = r.comment.toLowerCase();
    let posHits = 0;
    let negHits = 0;
    for (const w of POSITIVE_WORDS) {
      if (lower.includes(w)) {
        posHits += 1;
        keywordCounts.set(w, (keywordCounts.get(w) ?? 0) + 1);
      }
    }
    for (const w of NEGATIVE_WORDS) {
      if (lower.includes(w)) {
        negHits += 1;
        keywordCounts.set(w, (keywordCounts.get(w) ?? 0) + 1);
      }
    }
    if (clamped >= 4 && posHits >= negHits) positiveCount += 1;
    else if (clamped <= 2 || negHits > posHits) negativeCount += 1;
    else neutralCount += 1;
  }

  const topKeywords = Array.from(keywordCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);

  return {
    period: input.period,
    periodLabel: bounds.label,
    revenue: {
      grossSalesInr,
      netRevenueInr,
      commissionInr,
      discountsInr,
      refundsInr,
      averageOrderValueInr,
      growthPercent,
      trend,
    },
    orders: {
      total: currentOrders.length,
      delivered,
      cancelled,
      pending,
      avgPrepMinutes,
      statusDistribution,
    },
    topDishes,
    customers: {
      totalCustomers,
      newCustomers,
      repeatCustomers,
      repeatRatePct,
      avgSpendPerCustomerInr,
      retentionTrend,
      summaryRows: [
        {
          segment: "Repeat Customers",
          customers: repeatCustomers,
          orders: repeatOrders,
          avgSpendInr: repeatCustomers > 0 ? Math.round(repeatSpend / repeatCustomers) : 0,
        },
        {
          segment: "New Customers",
          customers: newCustomers,
          orders: newOrders,
          avgSpendInr: newCustomers > 0 ? Math.round(newSpend / newCustomers) : 0,
        },
      ],
    },
    peakHours: hourBuckets,
    categories,
    reviews: {
      averageRating:
        periodReviews.length > 0
          ? Math.round((ratingSum / periodReviews.length) * 10) / 10
          : 0,
      totalReviews: periodReviews.length,
      distribution,
      sentimentSummary: {
        positiveCount,
        neutralCount,
        negativeCount,
        topKeywords,
      },
      recent: periodReviews.slice(0, 10),
    },
  };
}

export function buildAnalyticsCsv(report: PartnerAnalyticsReport): string {
  const lines: string[] = [
    "Section,Metric,Value",
    `Summary,Period,"${report.periodLabel}"`,
    `Revenue,Gross Sales (INR),${report.revenue.grossSalesInr}`,
    `Revenue,Net Revenue (INR),${report.revenue.netRevenueInr}`,
    `Revenue,Commission (INR),${report.revenue.commissionInr}`,
    `Revenue,Discounts (INR),${report.revenue.discountsInr}`,
    `Revenue,Refunds (INR),${report.revenue.refundsInr}`,
    `Revenue,Average Order Value (INR),${report.revenue.averageOrderValueInr}`,
    `Revenue,Growth (%),${report.revenue.growthPercent}`,
    `Orders,Total Orders,${report.orders.total}`,
    `Orders,Delivered Orders,${report.orders.delivered}`,
    `Orders,Cancelled Orders,${report.orders.cancelled}`,
    `Orders,Pending Orders,${report.orders.pending}`,
    `Orders,Average Prep Time (min),${report.orders.avgPrepMinutes}`,
    `Customers,Total Customers,${report.customers.totalCustomers}`,
    `Customers,New Customers,${report.customers.newCustomers}`,
    `Customers,Repeat Customers,${report.customers.repeatCustomers}`,
    `Customers,Repeat Rate (%),${report.customers.repeatRatePct}`,
    "",
    "Top Dishes,Category,Orders,Units Sold,Revenue (INR),Rating",
    ...report.topDishes.map(
      (d) => `"${d.name.replace(/"/g, '""')}","${d.category}",${d.orders},${d.unitsSold},${d.revenueInr},${d.rating}`,
    ),
    "",
    "Category,Orders,Revenue (INR),Contribution (%)",
    ...report.categories.map(
      (c) => `"${c.category}",${c.orders},${c.revenueInr},${c.contributionPct}`,
    ),
  ];
  return lines.join("\n");
}
