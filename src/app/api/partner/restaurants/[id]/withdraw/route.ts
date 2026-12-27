import { NextRequest, NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  buildSettlementAllocationPlan,
  summarizePartnerLedger,
} from "@/lib/partner-ledger";
import { attemptPartnerSettlementPayout } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireRestaurantMember(req, id, ["OWNER"], {
    isMutation: true,
  });
  if ("response" in auth) return auth.response;

  const payoutBoundary = attemptPartnerSettlementPayout();

  const result = await prisma.$transaction(async (tx) => {
    const [snapshots, adjustments, settlements] = await Promise.all([
      tx.orderFinancialSnapshot.findMany({ where: { restaurantId: id } }),
      tx.financialAdjustment.findMany({ where: { restaurantId: id } }),
      tx.settlement.findMany({ where: { restaurantId: id } }),
    ]);

    const summary = summarizePartnerLedger(snapshots, adjustments, settlements);
    if (summary.pendingSettlementPaise <= 0n) {
      return { ok: false as const, message: "No pending settlement balance available to withdraw." };
    }

    const plan = buildSettlementAllocationPlan(snapshots, adjustments);
    if (plan.snapshotIds.length === 0 && plan.adjustmentIds.length === 0) {
      return { ok: false as const, message: "No unsettled ledger items found." };
    }

    const now = new Date();
    const settlement = await tx.settlement.create({
      data: {
        restaurantId: id,
        periodStart: now,
        periodEnd: now,
        grossPaise: plan.grossPaise,
        commissionPaise: plan.commissionPaise,
        refundsPaise: plan.refundsPaise,
        adjustmentsPaise: plan.adjustmentsPaise,
        netPayoutPaise: plan.netPayoutPaise,
        status: "PENDING",
        isSimulated: true,
      },
    });

    if (plan.snapshotIds.length > 0) {
      await tx.orderFinancialSnapshot.updateMany({
        where: { id: { in: plan.snapshotIds }, settlementId: null },
        data: { settlementId: settlement.id },
      });
    }
    if (plan.adjustmentIds.length > 0) {
      await tx.financialAdjustment.updateMany({
        where: { id: { in: plan.adjustmentIds }, settlementId: null },
        data: { settlementId: settlement.id },
      });
    }

    return {
      ok: true as const,
      settlement: {
        id: settlement.id,
        netPayoutPaise: settlement.netPayoutPaise.toString(),
        status: settlement.status,
        isSimulated: settlement.isSimulated,
        createdAt: settlement.createdAt.toISOString(),
      },
      payoutBoundary,
    };
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: "NO_PENDING_BALANCE", message: result.message },
      { status: 400 },
    );
  }

  return NextResponse.json(result, { status: 201 });
}
