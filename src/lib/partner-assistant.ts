import {
  computePartnerAnalytics,
  type AnalyticsDishMeta,
  type AnalyticsOrderInput,
  type AnalyticsPeriod,
  type AnalyticsReviewInput,
} from "@/lib/partner-analytics";
import { prisma } from "@/lib/prisma";

export interface PartnerMenuPriceItem {
  id: string;
  name: string;
  category: string;
  price: number;
  isAvailable: boolean;
  vegType: string;
}

export interface ScopedPartnerContext {
  isPartner: true;
  isDemo: boolean;
  role: "OWNER" | "MANAGER" | "STAFF";
  restaurantId: string;
  restaurantName: string;
  city: string;
  cuisine: string;
  commissionBps: number;
  orders: AnalyticsOrderInput[];
  dishes: AnalyticsDishMeta[];
  menuItems: PartnerMenuPriceItem[];
  reviews: AnalyticsReviewInput[];
}

/**
 * Resolves authenticated restaurant partner scope strictly server-side.
 * Never trusts client-supplied restaurantId, role, or demo flags.
 */
export async function resolveScopedPartnerContext(
  userId: string,
): Promise<ScopedPartnerContext | null> {
  const now = new Date();
  const demoSession = await prisma.demoPartnerSession.findUnique({
    where: { userId },
    include: {
      templateRestaurant: {
        include: { dishes: { orderBy: { id: "asc" } } },
      },
    },
  });

  if (demoSession && demoSession.expiresAt.getTime() > now.getTime()) {
    const meta = (demoSession.customMeta ?? {}) as Record<string, unknown>;
    const dishObj = (demoSession.dishOverrides ?? {}) as {
      customDishes?: Array<{ id: string; name: string; category?: string }>;
      dishes?: Array<{ id: string; name: string; category?: string }>;
    };
    const ordersObj = (demoSession.ordersState ?? {}) as {
      orders?: AnalyticsOrderInput[];
    };
    const reviewsObj = (demoSession.reviewsState ?? {}) as {
      reviews?: AnalyticsReviewInput[];
    };

    const rawDishes =
      dishObj.customDishes ??
      dishObj.dishes ??
      demoSession.templateRestaurant.dishes;

    return {
      isPartner: true,
      isDemo: true,
      role: "OWNER",
      restaurantId: demoSession.templateRestaurantId,
      restaurantName: String(
        meta.restaurantName ?? demoSession.templateRestaurant.name,
      ),
      city: String(meta.city ?? demoSession.templateRestaurant.city),
      cuisine: String(meta.cuisine ?? demoSession.templateRestaurant.cuisine),
      commissionBps: Number(meta.commissionBps ?? 1800),
      orders: Array.isArray(ordersObj.orders) ? ordersObj.orders : [],
      dishes: rawDishes.map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category ?? "Mains",
        rating: 4.6,
      })),
      menuItems: rawDishes.map((d) => {
        const rec = d as { id: string; name: string; category?: string; price?: number; isAvailable?: boolean; vegType?: string };
        return {
          id: rec.id,
          name: rec.name,
          category: rec.category ?? "Mains",
          price: Number(rec.price ?? 0),
          isAvailable: rec.isAvailable !== false,
          vegType: rec.vegType ?? "veg",
        };
      }).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)),
      reviews: Array.isArray(reviewsObj.reviews) ? reviewsObj.reviews : [],
    };
  }

  const membership = await prisma.restaurantMember.findFirst({
    where: {
      userId,
      isActive: true,
      restaurant: { isDemo: false, isDemoTemplate: false },
    },
    include: {
      restaurant: {
        include: {
          dishes: { select: { id: true, name: true, category: true, rating: true, price: true, isAvailable: true, vegType: true } },
          orders: {
            where: { archivedAt: null, user: { isDemo: false } },
            orderBy: { createdAt: "desc" },
            take: 250,
            select: {
              id: true,
              status: true,
              userId: true,
              items: true,
              totalAmount: true,
              createdAt: true,
            },
          },
          reviews: {
            where: { isHidden: false, user: { isDemo: false } },
            orderBy: { createdAt: "desc" },
            take: 50,
            include: { user: { select: { name: true } } },
          },
        },
      },
    },
  });

  if (!membership) return null;

  const rest = membership.restaurant;
  return {
    isPartner: true,
    isDemo: false,
    role: membership.role,
    restaurantId: rest.id,
    restaurantName: rest.name,
    city: rest.city,
    cuisine: rest.cuisine,
    commissionBps: rest.commissionBps,
    orders: rest.orders.map((o) => ({
      id: o.id,
      status: o.status,
      customerId: o.userId,
      items: Array.isArray(o.items)
        ? (o.items as AnalyticsOrderInput["items"])
        : [],
      totalAmount: o.totalAmount,
      timestamps: { createdAt: o.createdAt.toISOString() },
    })),
    dishes: rest.dishes.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      rating: d.rating,
    })),
    menuItems: rest.dishes
      .map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        price: d.price,
        isAvailable: d.isAvailable,
        vegType: d.vegType,
      }))
      .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)),
    reviews: rest.reviews.map((r) => ({
      id: r.id,
      customerName: r.user.name,
      orderRef: r.orderId,
      rating: r.rating,
      comment: r.comment,
      ownerReply: r.ownerReply,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export function queryPartnerAnalyticsForDays(
  ctx: ScopedPartnerContext,
  days: number,
  now = new Date(),
) {
  const clampedDays = Math.min(Math.max(Math.round(days), 1), 90);
  const period: AnalyticsPeriod =
    clampedDays === 1
      ? "today"
      : clampedDays === 7
        ? "7d"
        : clampedDays === 30
          ? "30d"
          : clampedDays === 90
            ? "90d"
            : "custom";

  const customStart =
    period === "custom"
      ? new Date(now.getTime() - clampedDays * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : undefined;
  const customEnd =
    period === "custom" ? now.toISOString().slice(0, 10) : undefined;

  const report = computePartnerAnalytics({
    orders: ctx.orders,
    reviews: ctx.reviews,
    dishes: ctx.dishes,
    commissionBps: ctx.commissionBps,
    period,
    customStart,
    customEnd,
    now,
  });

  const nonZeroPeakHours = [...report.peakHours]
    .filter((h) => h.orders > 0)
    .sort((a, b) => b.orders - a.orders)
    .slice(0, 5);

  // STAFF cannot view revenue/commission financials
  const canViewFinancials = ctx.role === "OWNER" || ctx.role === "MANAGER";

  return {
    restaurantName: ctx.restaurantName,
    isDemo: ctx.isDemo,
    role: ctx.role,
    windowLabel:
      period === "custom" ? `Last ${clampedDays} days` : report.periodLabel,
    orders: report.orders,
    peakHoursTop5: nonZeroPeakHours,
    topDishes: report.topDishes.slice(0, 6),
    categories: report.categories,
    customers: canViewFinancials
      ? report.customers
      : {
          totalCustomers: report.customers.totalCustomers,
          newCustomers: report.customers.newCustomers,
          repeatCustomers: report.customers.repeatCustomers,
          repeatRatePct: report.customers.repeatRatePct,
        },
    reviews: {
      averageRating: report.reviews.averageRating,
      totalReviews: report.reviews.totalReviews,
      sentimentSummary: report.reviews.sentimentSummary,
      recent: report.reviews.recent.slice(0, 4),
    },
    ...(canViewFinancials
      ? {
          revenue: {
            grossSalesInr: report.revenue.grossSalesInr,
            netRevenueInr: report.revenue.netRevenueInr,
            commissionInr: report.revenue.commissionInr,
            discountsInr: report.revenue.discountsInr,
            refundsInr: report.revenue.refundsInr,
            averageOrderValueInr: report.revenue.averageOrderValueInr,
            growthPercent: report.revenue.growthPercent,
          },
        }
      : { financialAccessRestricted: true }),
  };
}
