import type { PreferenceKind, PreferenceSource, User } from "@prisma/client";
import { prisma } from "./prisma";
import { sanitizeDescription } from "./policy";

export const INFERRED_HALF_LIFE_DAYS = 45;

/**
 * Exponential time-decay for inferred preferences so recent activity weighs more
 * while explicit preferences always stay at confidence 1.0.
 */
export function computeDecayedConfidence(params: {
  baseConfidence: number;
  lastObservedAt: Date;
  isExplicit: boolean;
  now?: Date;
}): number {
  if (params.isExplicit) return 1.0;
  const nowMs = (params.now ?? new Date()).getTime();
  const ageDays = Math.max(0, (nowMs - params.lastObservedAt.getTime()) / (24 * 60 * 60 * 1000));
  const decay = Math.pow(0.5, ageDays / INFERRED_HALF_LIFE_DAYS);
  return Math.round(Math.min(0.95, Math.max(0.05, params.baseConfidence * decay)) * 100) / 100;
}

/**
 * Pure confidence calculator based on supporting interactions (saturating curve).
 * A single unusual order never dominates a user's profile.
 */
export function confidenceFromCount(supportingCount: number, isExplicit: boolean): number {
  if (isExplicit) return 1.0;
  const n = Math.max(1, supportingCount);
  const raw = 1 - Math.exp(-0.45 * n);
  return Math.round(Math.min(0.92, Math.max(0.25, raw)) * 100) / 100;
}

export async function recordUserEvent(params: {
  userId: string;
  eventType: string;
  label: string;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { personalizationEnabled: true },
  });
  if (!user?.personalizationEnabled) return null;

  const cleanType = params.eventType.slice(0, 48);
  const cleanLabel = sanitizeDescription(params.label).slice(0, 120);

  // Deduplicate identical event within 30s (prevents UI pagination/refresh noise)
  const dedupeSince = new Date(Date.now() - 30_000);
  const recentDuplicate = await prisma.userEvent.findFirst({
    where: {
      userId: params.userId,
      eventType: cleanType,
      label: cleanLabel,
      createdAt: { gte: dedupeSince },
    },
    orderBy: { createdAt: "desc" },
  });
  if (recentDuplicate) return recentDuplicate;

  return prisma.userEvent.create({
    data: {
      userId: params.userId,
      eventType: cleanType,
      label: cleanLabel,
      metadata: params.metadata ?? undefined,
    },
  });
}

export async function upsertPreference(params: {
  userId: string;
  kind: PreferenceKind;
  value: string;
  source: PreferenceSource;
  isExplicit: boolean;
}) {
  const normalizedVal = sanitizeDescription(params.value).trim().toLowerCase().slice(0, 80);
  if (!normalizedVal) return null;

  if (!params.isExplicit) {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { personalizationEnabled: true },
    });
    if (!user?.personalizationEnabled) return null;

    // Never allow an inferred preference to override an explicit dislike
    const explicitDislike = await prisma.userPreference.findUnique({
      where: {
        userId_kind_value: {
          userId: params.userId,
          kind: "dislike",
          value: normalizedVal,
        },
      },
    });
    if (explicitDislike?.isExplicit) {
      return null;
    }
  }

  const existing = await prisma.userPreference.findUnique({
    where: {
      userId_kind_value: {
        userId: params.userId,
        kind: params.kind,
        value: normalizedVal,
      },
    },
  });

  // Never downgrade an explicit preference with an inferred one
  if (existing?.isExplicit && !params.isExplicit) {
    return existing;
  }

  const nextCount = (existing?.supportingCount ?? 0) + 1;
  const nextExplicit = params.isExplicit || Boolean(existing?.isExplicit);
  const nextConfidence = confidenceFromCount(nextCount, nextExplicit);

  return prisma.userPreference.upsert({
    where: {
      userId_kind_value: {
        userId: params.userId,
        kind: params.kind,
        value: normalizedVal,
      },
    },
    update: {
      source: nextExplicit ? "explicit" : params.source,
      isExplicit: nextExplicit,
      supportingCount: nextCount,
      confidence: nextConfidence,
      lastObservedAt: new Date(),
    },
    create: {
      userId: params.userId,
      kind: params.kind,
      value: normalizedVal,
      source: nextExplicit ? "explicit" : params.source,
      isExplicit: nextExplicit,
      supportingCount: 1,
      confidence: nextConfidence,
      lastObservedAt: new Date(),
    },
  });
}

export async function deletePreference(userId: string, preferenceId: string) {
  return prisma.userPreference.deleteMany({
    where: { id: preferenceId, userId },
  });
}

export async function clearInferredHistory(userId: string) {
  const [prefs, events] = await Promise.all([
    prisma.userPreference.deleteMany({ where: { userId, isExplicit: false } }),
    // Preserve agent conversation state rows — Taste DNA reset must not wipe active chats
    prisma.userEvent.deleteMany({
      where: { userId, eventType: { not: "agent_session_state" } },
    }),
  ]);
  return { deletedInferredPrefs: prefs.count, deletedEvents: events.count };
}

/**
 * Deterministic Taste DNA aggregation from REAL authenticated user data only.
 * Never fabricates orders, cuisines, or spend history.
 */
export async function buildTasteDna(user: User) {
  const [foodOrders, groceryOrders, storedPrefs, recentEvents] = await Promise.all([
    prisma.order.findMany({
      where: { userId: user.id, status: { not: "CANCELLED" } },
      include: { restaurant: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.groceryOrder.findMany({
      where: { userId: user.id, status: { not: "CANCELLED" } },
      include: { items: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.userPreference.findMany({
      where: { userId: user.id },
      orderBy: [{ isExplicit: "desc" }, { confidence: "desc" }, { lastObservedAt: "desc" }],
    }),
    prisma.userEvent.findMany({
      where: { userId: user.id, eventType: { not: "agent_session_state" } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  const cuisineCounts = new Map<string, number>();
  const dishCounts = new Map<string, number>();
  const restaurantCounts = new Map<string, { id: string; name: string; count: number }>();
  const timeBuckets = new Map<string, number>();
  let totalFoodSpend = 0;

  for (const o of foodOrders) {
    totalFoodSpend += o.totalAmount;
    const c = o.restaurant.cuisine;
    cuisineCounts.set(c, (cuisineCounts.get(c) ?? 0) + 1);
    const prevR = restaurantCounts.get(o.restaurantId);
    restaurantCounts.set(o.restaurantId, {
      id: o.restaurantId,
      name: o.restaurant.name,
      count: (prevR?.count ?? 0) + 1,
    });
    const hour = o.createdAt.getHours();
    const bucket =
      hour < 11 ? "Morning" : hour < 16 ? "Lunch" : hour < 19 ? "Evening" : "Dinner";
    timeBuckets.set(bucket, (timeBuckets.get(bucket) ?? 0) + 1);

    const items = Array.isArray(o.items)
      ? (o.items as Array<{ name?: string; quantity?: number }>)
      : [];
    for (const it of items) {
      if (it?.name) {
        dishCounts.set(it.name, (dishCounts.get(it.name) ?? 0) + (it.quantity ?? 1));
      }
    }
  }

  const groceryCounts = new Map<string, { productId: string; name: string; count: number }>();
  let totalGrocerySpendPaise = 0;
  for (const go of groceryOrders) {
    totalGrocerySpendPaise += go.subtotalPaise;
    for (const it of go.items) {
      const prev = groceryCounts.get(it.productId);
      groceryCounts.set(it.productId, {
        productId: it.productId,
        name: it.productName,
        count: (prev?.count ?? 0) + it.quantity,
      });
    }
  }

  const topCuisines = Array.from(cuisineCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([cuisine, count]) => ({
      cuisine,
      count,
      explanation: `Ordered ${count} time${count > 1 ? "s" : ""} in past food orders.`,
    }));

  const topDishes = Array.from(dishCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const topRestaurants = Array.from(restaurantCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const frequentGroceries = Array.from(groceryCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const peakOrderWindow =
    Array.from(timeBuckets.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const avgFoodOrderInr =
    foodOrders.length > 0 ? Math.round(totalFoodSpend / foodOrders.length) : null;
  const avgGroceryOrderInr =
    groceryOrders.length > 0
      ? Math.round(totalGrocerySpendPaise / 100 / groceryOrders.length)
      : null;

  const now = new Date();
  const preferences = storedPrefs.map((p) => ({
    id: p.id,
    kind: p.kind,
    value: p.value,
    source: p.source,
    isExplicit: p.isExplicit,
    supportingCount: p.supportingCount,
    effectiveConfidence: computeDecayedConfidence({
      baseConfidence: p.confidence,
      lastObservedAt: p.lastObservedAt,
      isExplicit: p.isExplicit,
      now,
    }),
    lastObservedAt: p.lastObservedAt.toISOString(),
  }));

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      diet: user.diet,
      allergens: user.allergens,
      city: user.city,
      budget: user.budget,
      fitnessGoal: user.fitnessGoal,
      isGuest: user.isGuest,
      isDemo: user.isDemo,
      personalizationEnabled: user.personalizationEnabled,
    },
    insights: {
      foodOrderCount: foodOrders.length,
      groceryOrderCount: groceryOrders.length,
      avgFoodOrderInr,
      avgGroceryOrderInr,
      peakOrderWindow,
      topCuisines,
      topDishes,
      topRestaurants,
      frequentGroceries,
    },
    preferences,
    recentEvents: recentEvents.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      label: e.label,
      createdAt: e.createdAt.toISOString(),
    })),
    safetyNote:
      "Allergies and dietary restrictions remain deterministic policy rules and are never overridden by inferred preferences.",
  };
}

export function formatTasteDnaForPrompt(
  dna: Awaited<ReturnType<typeof buildTasteDna>>,
): string {
  const explicitDislikes = dna.preferences
    .filter((p) => p.kind === "dislike" && p.isExplicit)
    .map((p) => p.value);
  const explicitLikes = dna.preferences
    .filter((p) => p.kind !== "dislike" && p.isExplicit)
    .map((p) => `${p.kind}: ${p.value}`);

  const lines: string[] = [];
  if (explicitDislikes.length > 0) {
    lines.push(
      `- Explicit Dislikes (SUPPRESS — do NOT recommend these unless user insists): ${explicitDislikes.join(", ")}`,
    );
  }
  if (explicitLikes.length > 0) {
    lines.push(`- Explicit Saved Preferences: ${explicitLikes.join(" | ")}`);
  }

  if (dna.user.personalizationEnabled) {
    const inferred = dna.preferences
      .filter(
        (p) =>
          !p.isExplicit &&
          p.effectiveConfidence >= 0.25 &&
          !explicitDislikes.includes(p.value),
      )
      .slice(0, 6)
      .map(
        (p) =>
          `${p.kind}:${p.value} (${Math.round(p.effectiveConfidence * 100)}% conf, ${p.supportingCount}x)`,
      );

    if (inferred.length > 0) {
      lines.push(
        `- Learned Behaviour & Order Signals (explain briefly when matching): ${inferred.join(" | ")}`,
      );
    }
    if (dna.insights.topCuisines.length > 0) {
      lines.push(
        `- Top Ordered Cuisines: ${dna.insights.topCuisines
          .slice(0, 3)
          .map((c) => `${c.cuisine} (${c.count}x)`)
          .join(", ")}`,
      );
    }
    if (dna.insights.frequentGroceries.length > 0) {
      lines.push(
        `- Frequently Purchased Groceries: ${dna.insights.frequentGroceries
          .slice(0, 4)
          .map((g) => `${g.name} (${g.count}x)`)
          .join(", ")}`,
      );
    }
  } else {
    lines.push("- Personalization is disabled by user (use explicit preferences only).");
  }

  return lines.length > 0
    ? `## Persistent Genie Taste DNA (Real User History & Controls)\n${lines.join("\n")}`
    : "";
}
