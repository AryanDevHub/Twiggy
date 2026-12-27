import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  serializePartnerLedgerSummary,
  summarizePartnerLedger,
} from "@/lib/partner-ledger";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireRestaurantMember(req, id, ["OWNER", "MANAGER"]);
  if ("response" in auth) return auth.response;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const orders = await prisma.order.findMany({
    where: { restaurantId: id, archivedAt: null, user: { isDemo: false } },
    select: {
      id: true,
      userId: true,
      status: true,
      totalAmount: true,
      items: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  const snapshots = await prisma.orderFinancialSnapshot.findMany({
    where: { restaurantId: id },
    orderBy: { createdAt: "desc" },
  });
  const adjustments = await prisma.financialAdjustment.findMany({
    where: { restaurantId: id },
    orderBy: { createdAt: "desc" },
  });
  const settlements = await prisma.settlement.findMany({
    where: { restaurantId: id },
    orderBy: { createdAt: "desc" },
  });

  const ledger = serializePartnerLedgerSummary(
    summarizePartnerLedger(snapshots, adjustments, settlements),
  );

  const nonCancelled = orders.filter((o) => o.status !== "CANCELLED");
  const cancelledCount = orders.filter((o) => o.status === "CANCELLED").length;
  const pendingOrdersCount = orders.filter((o) =>
    ["PLACED", "CONFIRMED", "ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(
      o.status,
    ),
  ).length;

  const todaysOrders = nonCancelled.filter(
    (o) => o.createdAt >= startOfToday,
  );
  const todaysGrossRupees = todaysOrders.reduce(
    (sum, o) => sum + o.totalAmount,
    0,
  );
  const avgOrderValueRupees =
    nonCancelled.length > 0
      ? Math.round(
          nonCancelled.reduce((sum, o) => sum + o.totalAmount, 0) /
            nonCancelled.length,
        )
      : 0;

  const dishCounts = new Map<string, { name: string; count: number; revenueRupees: number }>();
  for (const ord of nonCancelled) {
    if (!Array.isArray(ord.items)) continue;
    for (const raw of ord.items as Array<{
      name?: string;
      quantity?: number;
      lineTotal?: number;
    }>) {
      const name = String(raw?.name ?? "").trim();
      if (!name) continue;
      const qty = Number(raw?.quantity ?? 1);
      const rev = Number(raw?.lineTotal ?? 0);
      const prev = dishCounts.get(name) ?? { name, count: 0, revenueRupees: 0 };
      prev.count += Number.isFinite(qty) ? qty : 1;
      prev.revenueRupees += Number.isFinite(rev) ? rev : 0;
      dishCounts.set(name, prev);
    }
  }

  const popularDishes = Array.from(dishCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const uniqueCustomers = new Set(nonCancelled.map((o) => o.userId)).size;
  const repeatCustomers = (() => {
    const counts = new Map<string, number>();
    for (const o of nonCancelled) {
      counts.set(o.userId, (counts.get(o.userId) ?? 0) + 1);
    }
    return Array.from(counts.values()).filter((c) => c >= 2).length;
  })();

  return NextResponse.json({
    isSimulatedLedger: true,
    metrics: {
      totalOrders: orders.length,
      completedOrActiveOrders: nonCancelled.length,
      cancelledOrders: cancelledCount,
      cancellationRatePct:
        orders.length > 0
          ? Number(((cancelledCount / orders.length) * 100).toFixed(1))
          : 0,
      todaysOrdersCount: todaysOrders.length,
      todaysGrossRupees,
      pendingOrdersCount,
      avgOrderValueRupees,
      uniqueCustomers,
      repeatCustomers,
      popularDishes,
    },
    ledger,
    settlements: settlements.map((s) => ({
      id: s.id,
      periodStart: s.periodStart.toISOString(),
      periodEnd: s.periodEnd.toISOString(),
      grossPaise: s.grossPaise.toString(),
      commissionPaise: s.commissionPaise.toString(),
      refundsPaise: s.refundsPaise.toString(),
      adjustmentsPaise: s.adjustmentsPaise.toString(),
      netPayoutPaise: s.netPayoutPaise.toString(),
      status: s.status,
      isSimulated: s.isSimulated,
      paidAt: s.paidAt?.toISOString() ?? null,
    })),
  });
}
