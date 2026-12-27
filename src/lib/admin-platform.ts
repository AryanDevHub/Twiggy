import { Prisma } from "@prisma/client";
import { z } from "zod";
import { createNotificationIdempotent } from "@/lib/notifications";
import {
  buildFinancialAdjustmentEntry,
  serializePartnerLedgerSummary,
  summarizePartnerLedger,
  validateAdjustmentWithinBounds,
  type FinancialAdjustmentKind,
} from "@/lib/partner-ledger";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const CommissionUpdateSchema = z.object({
  restaurantId: z.string().trim().min(1).optional(),
  commissionBps: z.number().int().min(0).max(5000),
  effectiveAt: z.string().datetime().optional(),
  reason: z.string().trim().min(5).max(300),
});

export const RestaurantSuspensionSchema = z.object({
  restaurantId: z.string().trim().min(1),
  isSuspended: z.boolean(),
  reason: z.string().trim().min(5).max(300),
});

export const CreateDisputeSchema = z.object({
  orderId: z.string().trim().min(1),
  reason: z.string().trim().min(5).max(300),
  notes: z.string().trim().max(600).optional(),
});

export const ResolveDisputeSchema = z.object({
  status: z.enum([
    "UNDER_REVIEW",
    "RESOLVED_REFUND",
    "RESOLVED_ADJUSTMENT",
    "DISMISSED",
  ]),
  resolutionNotes: z.string().trim().min(5).max(500),
  adjustmentType: z
    .enum([
      "REFUND",
      "COMMISSION_REVERSAL",
      "PLATFORM_ADJUSTMENT",
      "PENALTY",
      "GOODWILL_CREDIT",
    ])
    .optional(),
  amountPaise: z.number().int().min(0).max(10_000_000).optional(),
  idempotencyKey: z.string().trim().min(4).max(140).optional(),
});

export class AdminPlatformError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const SENSITIVE_KEY_PATTERN = /(password|token|secret|apiKey|authorization|cookie)/i;

export function sanitizeAuditMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!metadata) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export async function recordAdminAuditLog(
  tx: Prisma.TransactionClient | typeof prisma,
  input: {
    actorUserId: string;
    action: string;
    targetType: string;
    targetId: string;
    reason: string;
    metadata?: Record<string, unknown>;
  },
) {
  return tx.adminAuditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: sanitizeDescription(input.reason),
      metadata: sanitizeAuditMetadata(input.metadata) as Prisma.InputJsonValue,
    },
  });
}

export async function getAdminCommissionOverview() {
  const [defaultSetting, restaurants, changeLogs] = await Promise.all([
    prisma.platformSetting.findUnique({ where: { key: "default_commission_bps" } }),
    prisma.restaurant.findMany({
      where: { isDemo: false, isDemoTemplate: false },
      orderBy: { name: "asc" },
      take: 150,
      select: {
        id: true,
        name: true,
        city: true,
        cuisine: true,
        isOpen: true,
        isSuspended: true,
        suspendedReason: true,
        commissionBps: true,
        commissionEffectiveAt: true,
      },
    }),
    prisma.commissionChangeLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { restaurant: { select: { name: true } } },
    }),
  ]);

  const defaultValue = defaultSetting?.value as { commissionBps?: number } | null;

  return {
    defaultCommissionBps: defaultValue?.commissionBps ?? 1800,
    restaurants: restaurants.map((r) => ({
      ...r,
      commissionEffectiveAt: r.commissionEffectiveAt?.toISOString() ?? null,
    })),
    changeLogs: changeLogs.map((c) => ({
      id: c.id,
      restaurantId: c.restaurantId,
      restaurantName: c.restaurant.name,
      previousBps: c.previousBps,
      newBps: c.newBps,
      effectiveAt: c.effectiveAt.toISOString(),
      reason: c.reason,
      actorUserId: c.actorUserId,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function updateCommissionAsAdmin(
  adminUserId: string,
  rawInput: unknown,
) {
  const parsed = CommissionUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AdminPlatformError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid commission update.",
      400,
    );
  }

  const effectiveAt = parsed.data.effectiveAt
    ? new Date(parsed.data.effectiveAt)
    : new Date();

  if (!parsed.data.restaurantId) {
    const setting = await prisma.$transaction(async (tx) => {
      const updated = await tx.platformSetting.upsert({
        where: { key: "default_commission_bps" },
        create: {
          key: "default_commission_bps",
          value: {
            commissionBps: parsed.data.commissionBps,
            effectiveAt: effectiveAt.toISOString(),
          },
          updatedByUserId: adminUserId,
        },
        update: {
          value: {
            commissionBps: parsed.data.commissionBps,
            effectiveAt: effectiveAt.toISOString(),
          },
          updatedByUserId: adminUserId,
        },
      });
      await recordAdminAuditLog(tx, {
        actorUserId: adminUserId,
        action: "PLATFORM_COMMISSION_UPDATED",
        targetType: "PlatformSetting",
        targetId: "default_commission_bps",
        reason: parsed.data.reason,
        metadata: {
          commissionBps: parsed.data.commissionBps,
          effectiveAt: effectiveAt.toISOString(),
        },
      });
      return updated;
    });
    return { scope: "platform", setting };
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: parsed.data.restaurantId },
    select: { id: true, commissionBps: true, isDemo: true, isDemoTemplate: true },
  });
  if (!restaurant) {
    throw new AdminPlatformError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }
  if (restaurant.isDemo || restaurant.isDemoTemplate) {
    throw new AdminPlatformError(
      "DEMO_IMMUTABLE",
      "Cannot modify commission on demo/template restaurants.",
      403,
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const r = await tx.restaurant.update({
      where: { id: restaurant.id },
      data: {
        commissionBps: parsed.data.commissionBps,
        commissionEffectiveAt: effectiveAt,
      },
      select: {
        id: true,
        name: true,
        commissionBps: true,
        commissionEffectiveAt: true,
      },
    });
    await tx.commissionChangeLog.create({
      data: {
        restaurantId: restaurant.id,
        previousBps: restaurant.commissionBps,
        newBps: parsed.data.commissionBps,
        effectiveAt,
        reason: sanitizeDescription(parsed.data.reason),
        actorUserId: adminUserId,
      },
    });
    await recordAdminAuditLog(tx, {
      actorUserId: adminUserId,
      action: "RESTAURANT_COMMISSION_UPDATED",
      targetType: "Restaurant",
      targetId: restaurant.id,
      reason: parsed.data.reason,
      metadata: {
        previousBps: restaurant.commissionBps,
        newBps: parsed.data.commissionBps,
        effectiveAt: effectiveAt.toISOString(),
      },
    });
    return r;
  });

  return { scope: "restaurant", restaurant: updated };
}

export async function toggleRestaurantSuspensionAsAdmin(
  adminUserId: string,
  rawInput: unknown,
) {
  const parsed = RestaurantSuspensionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AdminPlatformError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid suspension request.",
      400,
    );
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: parsed.data.restaurantId },
    select: { id: true, isDemo: true, isDemoTemplate: true },
  });
  if (!restaurant) {
    throw new AdminPlatformError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }
  if (restaurant.isDemo || restaurant.isDemoTemplate) {
    throw new AdminPlatformError(
      "DEMO_IMMUTABLE",
      "Cannot suspend demo/template restaurants.",
      403,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.restaurant.update({
      where: { id: restaurant.id },
      data: {
        isSuspended: parsed.data.isSuspended,
        suspendedReason: parsed.data.isSuspended
          ? sanitizeDescription(parsed.data.reason)
          : null,
      },
      select: {
        id: true,
        name: true,
        isSuspended: true,
        suspendedReason: true,
      },
    });
    await recordAdminAuditLog(tx, {
      actorUserId: adminUserId,
      action: parsed.data.isSuspended
        ? "RESTAURANT_SUSPENDED"
        : "RESTAURANT_REACTIVATED",
      targetType: "Restaurant",
      targetId: restaurant.id,
      reason: parsed.data.reason,
    });
    return updated;
  });
}

export async function createDisputeRecord(
  actorUser: { id: string; isDemo: boolean; platformRoles: string[] },
  rawInput: unknown,
) {
  if (actorUser.isDemo) {
    throw new AdminPlatformError(
      "DEMO_DISPUTE_BLOCKED",
      "Demo accounts cannot file live disputes.",
      403,
    );
  }

  const parsed = CreateDisputeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AdminPlatformError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid dispute payload.",
      400,
    );
  }

  const order = await prisma.order.findUnique({
    where: { id: parsed.data.orderId },
    select: { id: true, userId: true, restaurantId: true },
  });
  if (!order) {
    throw new AdminPlatformError("ORDER_NOT_FOUND", "Order not found.", 404);
  }

  const isAdmin = actorUser.platformRoles.includes("PLATFORM_ADMIN");
  if (!isAdmin && order.userId !== actorUser.id) {
    const member = await prisma.restaurantMember.findUnique({
      where: {
        userId_restaurantId: {
          userId: actorUser.id,
          restaurantId: order.restaurantId,
        },
      },
      select: { isActive: true },
    });
    if (!member?.isActive) {
      throw new AdminPlatformError(
        "FORBIDDEN",
        "You are not authorized to open a dispute for this order.",
        403,
      );
    }
  }

  return prisma.dispute.create({
    data: {
      orderId: order.id,
      restaurantId: order.restaurantId,
      raisedByUserId: actorUser.id,
      reason: sanitizeDescription(parsed.data.reason),
      notes: parsed.data.notes ? sanitizeDescription(parsed.data.notes) : null,
    },
  });
}

export async function listDisputesAsAdmin() {
  const [disputes, snapshots, adjustments, settlements] = await Promise.all([
    prisma.dispute.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        restaurant: { select: { name: true } },
        order: { select: { totalAmount: true, status: true, userId: true } },
      },
    }),
    prisma.orderFinancialSnapshot.findMany(),
    prisma.financialAdjustment.findMany(),
    prisma.settlement.findMany(),
  ]);

  const ledgerSummary = serializePartnerLedgerSummary(
    summarizePartnerLedger(snapshots, adjustments, settlements),
  );

  return {
    ledgerSummary,
    disputes: disputes.map((d) => ({
      id: d.id,
      orderId: d.orderId,
      restaurantId: d.restaurantId,
      restaurantName: d.restaurant.name,
      orderTotalInr: d.order.totalAmount,
      orderStatus: d.order.status,
      status: d.status,
      reason: d.reason,
      notes: d.notes,
      resolutionNotes: d.resolutionNotes,
      adjustmentId: d.adjustmentId,
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    })),
  };
}

export async function resolveDisputeAsAdmin(
  adminUserId: string,
  disputeId: string,
  rawInput: unknown,
) {
  const parsed = ResolveDisputeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AdminPlatformError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid dispute resolution payload.",
      400,
    );
  }

  const dispute = await prisma.dispute.findUnique({
    where: { id: disputeId },
    include: {
      order: {
        select: {
          id: true,
          userId: true,
          restaurantId: true,
          totalAmount: true,
          financialSnapshot: true,
          financialAdjustments: true,
        },
      },
    },
  });
  if (!dispute) {
    throw new AdminPlatformError("DISPUTE_NOT_FOUND", "Dispute not found.", 404);
  }

  if (
    dispute.status === "RESOLVED_REFUND" ||
    dispute.status === "RESOLVED_ADJUSTMENT" ||
    dispute.status === "DISMISSED"
  ) {
    throw new AdminPlatformError(
      "DISPUTE_ALREADY_RESOLVED",
      "This dispute has already been resolved.",
      409,
    );
  }

  const needsAdjustment =
    parsed.data.status === "RESOLVED_REFUND" ||
    parsed.data.status === "RESOLVED_ADJUSTMENT";

  let adjustmentEntry:
    | {
        type: FinancialAdjustmentKind;
        amountPaise: bigint;
        commissionDelta: bigint;
        taxDelta: bigint;
        idempotencyKey: string;
      }
    | undefined;

  if (needsAdjustment) {
    const amountPaise = parsed.data.amountPaise ?? 0;
    const adjType: FinancialAdjustmentKind =
      parsed.data.adjustmentType ??
      (parsed.data.status === "RESOLVED_REFUND"
        ? "REFUND"
        : "PLATFORM_ADJUSTMENT");

    if (amountPaise <= 0) {
      throw new AdminPlatformError(
        "VALIDATION_ERROR",
        "Resolution with refund or adjustment requires a positive amountPaise.",
        400,
      );
    }

    if (
      (adjType === "REFUND" || adjType === "COMMISSION_REVERSAL") &&
      dispute.order.financialSnapshot
    ) {
      const boundCheck = validateAdjustmentWithinBounds(
        {
          type: adjType,
          magnitudePaise: amountPaise,
          commissionMagnitudePaise:
            adjType === "COMMISSION_REVERSAL" ? amountPaise : 0,
        },
        dispute.order.financialSnapshot,
        dispute.order.financialAdjustments,
      );
      if (!boundCheck.valid) {
        throw new AdminPlatformError(boundCheck.code, boundCheck.reason, 400);
      }
    } else if (adjType === "REFUND") {
      const maxOrderPaise = BigInt(Math.round(dispute.order.totalAmount * 100));
      const priorRefundedPaise = dispute.order.financialAdjustments
        .filter((a) => a.type === "REFUND")
        .reduce((acc, a) => acc + (a.amountPaise < 0n ? -a.amountPaise : a.amountPaise), 0n);
      if (BigInt(amountPaise) > maxOrderPaise - priorRefundedPaise) {
        throw new AdminPlatformError(
          "REFUND_EXCEEDS_ORDER_TOTAL",
          "Requested refund exceeds remaining order total.",
          400,
        );
      }
    }

    const built = buildFinancialAdjustmentEntry({
      type: adjType,
      magnitudePaise: amountPaise,
      commissionMagnitudePaise:
        adjType === "COMMISSION_REVERSAL" ? amountPaise : 0,
    });

    adjustmentEntry = {
      type: adjType,
      amountPaise: built.amountPaise,
      commissionDelta: built.commissionDelta,
      taxDelta: built.taxDelta,
      idempotencyKey:
        parsed.data.idempotencyKey ?? `dispute:${dispute.id}:${parsed.data.status}`,
    };
  }

  return prisma.$transaction(async (tx) => {
    let createdAdjId: string | null = null;
    if (adjustmentEntry) {
      const existingAdj = await tx.financialAdjustment.findUnique({
        where: { idempotencyKey: adjustmentEntry.idempotencyKey },
        select: { id: true },
      });
      if (existingAdj) {
        createdAdjId = existingAdj.id;
      } else {
        const adj = await tx.financialAdjustment.create({
          data: {
            idempotencyKey: adjustmentEntry.idempotencyKey,
            orderId: dispute.orderId,
            restaurantId: dispute.restaurantId,
            type: adjustmentEntry.type,
            amountPaise: adjustmentEntry.amountPaise,
            commissionDelta: adjustmentEntry.commissionDelta,
            taxDelta: adjustmentEntry.taxDelta,
            reason: sanitizeDescription(parsed.data.resolutionNotes),
            createdByUserId: adminUserId,
          },
          select: { id: true },
        });
        createdAdjId = adj.id;
      }
    }

    const updated = await tx.dispute.update({
      where: { id: dispute.id },
      data: {
        status: parsed.data.status,
        resolutionNotes: sanitizeDescription(parsed.data.resolutionNotes),
        resolvedByUserId: adminUserId,
        resolvedAt: new Date(),
        ...(createdAdjId ? { adjustmentId: createdAdjId } : {}),
      },
    });

    await recordAdminAuditLog(tx, {
      actorUserId: adminUserId,
      action: `DISPUTE_${parsed.data.status}`,
      targetType: "Dispute",
      targetId: dispute.id,
      reason: parsed.data.resolutionNotes,
      metadata: {
        orderId: dispute.orderId,
        restaurantId: dispute.restaurantId,
        adjustmentId: createdAdjId,
      },
    });

    await createNotificationIdempotent(
      {
        userId: dispute.order.userId,
        type: "DISPUTE_UPDATED",
        title: `Dispute Update (${parsed.data.status.replace(/_/g, " ")})`,
        message: sanitizeDescription(parsed.data.resolutionNotes),
        orderId: dispute.orderId,
        eventKey: `dispute:${dispute.id}:${parsed.data.status}`,
      },
      tx,
    );

    return updated;
  });
}

export async function listAdminAuditLogs(limit = 80) {
  const logs = await prisma.adminAuditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 200),
  });
  return logs.map((l) => ({
    ...l,
    createdAt: l.createdAt.toISOString(),
  }));
}
