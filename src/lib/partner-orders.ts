import type { OrderStatus } from "@prisma/client";
import { z } from "zod";
import { createNotificationIdempotent } from "@/lib/notifications";
import type { PartnerMemberRole } from "@/lib/partner-auth";
import { computeOrderFinancialSnapshot } from "@/lib/partner-ledger";
import {
  canTransitionPartnerOrder,
  type PartnerOrderStatus,
} from "@/lib/partner-lifecycle";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const PartnerOrderActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ACCEPT") }),
  z.object({
    action: z.literal("REJECT"),
    reason: z
      .string()
      .trim()
      .min(3, "Rejection reason must be at least 3 characters.")
      .max(300),
  }),
  z.object({ action: z.literal("MARK_PREPARING") }),
  z.object({ action: z.literal("MARK_READY_FOR_PICKUP") }),
  z.object({ action: z.literal("MARK_HANDED_TO_RIDER") }),
  z.object({ action: z.literal("MARK_DELIVERED") }),
]);

export type PartnerOrderActionInput = z.infer<typeof PartnerOrderActionSchema>;

export const ACTION_TARGET_STATUS: Record<
  PartnerOrderActionInput["action"],
  PartnerOrderStatus
> = {
  ACCEPT: "ACCEPTED",
  REJECT: "CANCELLED",
  MARK_PREPARING: "PREPARING",
  MARK_READY_FOR_PICKUP: "READY_FOR_PICKUP",
  MARK_HANDED_TO_RIDER: "HANDED_TO_RIDER",
  MARK_DELIVERED: "DELIVERED",
};

export class PartnerOrderError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function canRoleViewOrderFinancials(role: PartnerMemberRole): boolean {
  return role === "OWNER" || role === "MANAGER";
}

interface OrderLineItemLike {
  dishId?: unknown;
  name?: unknown;
  unitPrice?: unknown;
  quantity?: unknown;
  lineTotal?: unknown;
}

/**
 * Pure financial extraction from persisted Order.items (rupees -> integer paise BigInt).
 * Throws PartnerOrderError if items are empty or malformed so unsafe orders never transition.
 */
export function computeSnapshotFromOrderRecord(order: {
  items: unknown;
  totalAmount: number;
  commissionBps: number;
}) {
  if (!Array.isArray(order.items) || order.items.length === 0) {
    throw new PartnerOrderError(
      "INVALID_ORDER_FINANCIAL_DATA",
      "Order has no line items to snapshot.",
      422,
    );
  }

  let grossFoodRupees = 0;
  for (const rawItem of order.items as OrderLineItemLike[]) {
    const qty = Number(rawItem?.quantity ?? 0);
    const unit = Number(rawItem?.unitPrice ?? 0);
    const lineTotal =
      rawItem?.lineTotal !== undefined ? Number(rawItem.lineTotal) : unit * qty;
    if (!Number.isFinite(lineTotal) || lineTotal < 0 || !Number.isFinite(qty) || qty <= 0) {
      throw new PartnerOrderError(
        "INVALID_ORDER_FINANCIAL_DATA",
        "Order contains invalid line item pricing or quantity.",
        422,
      );
    }
    grossFoodRupees += Math.round(lineTotal);
  }

  if (grossFoodRupees <= 0) {
    throw new PartnerOrderError(
      "INVALID_ORDER_FINANCIAL_DATA",
      "Order gross food subtotal must be positive.",
      422,
    );
  }

  const grossFoodPaise = BigInt(grossFoodRupees) * 100n;
  const taxPaise = BigInt(Math.round(grossFoodRupees * 0.05)) * 100n;

  return computeOrderFinancialSnapshot({
    grossFoodPaise,
    restaurantDiscountPaise: 0n,
    platformDiscountPaise: 0n,
    taxPaise,
    commissionBps: order.commissionBps,
  });
}

export function serializePartnerOrder(
  order: {
    id: string;
    restaurantId: string;
    status: OrderStatus;
    partnerManaged: boolean;
    items: unknown;
    totalAmount: number;
    deliveryAddress: string;
    etaMinutes: number;
    rejectionReason: string | null;
    acceptedAt: Date | null;
    preparingAt: Date | null;
    readyAt: Date | null;
    handedOverAt: Date | null;
    deliveredAt: Date | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    financialSnapshot?: {
      id: string;
      grossFoodPaise: bigint;
      restaurantDiscountPaise: bigint;
      platformDiscountPaise: bigint;
      taxPaise: bigint;
      commissionBps: number;
      commissionPaise: bigint;
      netPayablePaise: bigint;
      settlementStatus: string;
      createdAt: Date;
    } | null;
  },
  role: PartnerMemberRole,
) {
  const showFinancials = canRoleViewOrderFinancials(role);

  return {
    id: order.id,
    restaurantId: order.restaurantId,
    status: order.status,
    partnerManaged: order.partnerManaged,
    items: order.items,
    totalAmount: order.totalAmount,
    deliveryAddress: sanitizeDescription(order.deliveryAddress),
    etaMinutes: order.etaMinutes,
    rejectionReason: order.rejectionReason,
    timestamps: {
      createdAt: order.createdAt.toISOString(),
      acceptedAt: order.acceptedAt?.toISOString() ?? null,
      preparingAt: order.preparingAt?.toISOString() ?? null,
      readyAt: order.readyAt?.toISOString() ?? null,
      handedOverAt: order.handedOverAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
      updatedAt: order.updatedAt.toISOString(),
    },
    financialSnapshot:
      showFinancials && order.financialSnapshot
        ? {
            id: order.financialSnapshot.id,
            grossFoodPaise: order.financialSnapshot.grossFoodPaise.toString(),
            restaurantDiscountPaise:
              order.financialSnapshot.restaurantDiscountPaise.toString(),
            platformDiscountPaise:
              order.financialSnapshot.platformDiscountPaise.toString(),
            taxPaise: order.financialSnapshot.taxPaise.toString(),
            commissionBps: order.financialSnapshot.commissionBps,
            commissionPaise: order.financialSnapshot.commissionPaise.toString(),
            netPayablePaise: order.financialSnapshot.netPayablePaise.toString(),
            settlementStatus: order.financialSnapshot.settlementStatus,
            createdAt: order.financialSnapshot.createdAt.toISOString(),
          }
        : null,
  };
}

export async function listPartnerOrders(
  restaurantId: string,
  role: PartnerMemberRole,
  opts?: { status?: string | null; limit?: number },
) {
  const includeFinancials = canRoleViewOrderFinancials(role);
  const validStatuses = new Set<string>([
    "PLACED",
    "CONFIRMED",
    "ACCEPTED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "OUT_FOR_DELIVERY",
    "HANDED_TO_RIDER",
    "DELIVERED",
    "CANCELLED",
  ]);
  const statusFilter =
    opts?.status && validStatuses.has(opts.status)
      ? (opts.status as OrderStatus)
      : undefined;

  const orders = await prisma.order.findMany({
    where: {
      restaurantId,
      archivedAt: null,
      user: { isDemo: false },
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    include: {
      financialSnapshot: includeFinancials,
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(opts?.limit ?? 50, 1), 100),
  });

  return orders.map((o) => serializePartnerOrder(o, role));
}

export async function getPartnerOrderById(
  restaurantId: string,
  orderId: string,
  role: PartnerMemberRole,
) {
  const includeFinancials = canRoleViewOrderFinancials(role);
  const order = await prisma.order.findFirst({
    where: { id: orderId, restaurantId, archivedAt: null, user: { isDemo: false } },
    include: {
      financialSnapshot: includeFinancials,
    },
  });
  if (!order) {
    throw new PartnerOrderError("ORDER_NOT_FOUND", "Order not found for this restaurant.", 404);
  }
  return serializePartnerOrder(order, role);
}

/**
 * Atomically transitions an order through the partner lifecycle with:
 * - Conditional update on current status (prevents concurrent double-advance)
 * - Atomic OrderFinancialSnapshot creation on ACCEPT (idempotent, never duplicated)
 * - Lifecycle timestamp recording and partnerManaged=true lock
 */
export async function transitionPartnerOrder(
  restaurantId: string,
  orderId: string,
  role: PartnerMemberRole,
  rawInput: unknown,
) {
  const parsed = PartnerOrderActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerOrderError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid order transition payload.",
      400,
    );
  }

  const input = parsed.data;
  const targetStatus = ACTION_TARGET_STATUS[input.action];
  const now = new Date();

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const [order, restaurant] = await Promise.all([
      tx.order.findFirst({
        where: { id: orderId, restaurantId, archivedAt: null },
        include: { financialSnapshot: true },
      }),
      tx.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          commissionBps: true,
          isDemo: true,
          isDemoTemplate: true,
        },
      }),
    ]);

    if (!restaurant) {
      throw new PartnerOrderError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
    }
    if (restaurant.isDemo || restaurant.isDemoTemplate) {
      throw new PartnerOrderError(
        "DEMO_TEMPLATE_IMMUTABLE",
        "Demo restaurant templates cannot mutate real orders.",
        403,
      );
    }
    if (!order) {
      throw new PartnerOrderError("ORDER_NOT_FOUND", "Order not found for this restaurant.", 404);
    }

    const currentStatus = order.status as PartnerOrderStatus;
    if (!canTransitionPartnerOrder(currentStatus, targetStatus)) {
      throw new PartnerOrderError(
        "INVALID_STATUS_TRANSITION",
        `Cannot transition order from ${currentStatus} to ${targetStatus}.`,
        409,
      );
    }

    if (input.action === "ACCEPT" && !order.financialSnapshot) {
      const snapshot = computeSnapshotFromOrderRecord({
        items: order.items,
        totalAmount: order.totalAmount,
        commissionBps: restaurant.commissionBps,
      });
      await tx.orderFinancialSnapshot.create({
        data: {
          orderId: order.id,
          restaurantId: restaurant.id,
          ...snapshot,
        },
      });
    }

    const timestampData: Record<string, unknown> = {
      status: targetStatus as OrderStatus,
      partnerManaged: true,
    };
    if (targetStatus === "ACCEPTED") timestampData.acceptedAt = now;
    if (targetStatus === "PREPARING") timestampData.preparingAt = now;
    if (targetStatus === "READY_FOR_PICKUP") timestampData.readyAt = now;
    if (targetStatus === "HANDED_TO_RIDER") timestampData.handedOverAt = now;
    if (targetStatus === "DELIVERED") timestampData.deliveredAt = now;
    if (targetStatus === "CANCELLED") {
      timestampData.cancelledAt = now;
      if (input.action === "REJECT") {
        timestampData.rejectionReason = sanitizeDescription(input.reason);
      }
    }

    const condUpdate = await tx.order.updateMany({
      where: {
        id: order.id,
        restaurantId,
        status: order.status,
      },
      data: timestampData,
    });

    if (condUpdate.count !== 1) {
      throw new PartnerOrderError(
        "CONCURRENT_ORDER_MODIFICATION",
        "Order status was modified concurrently. Refresh and try again.",
        409,
      );
    }

    const updatedOrder = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { financialSnapshot: canRoleViewOrderFinancials(role) },
    });

    const notifType =
      parsed.data.action === "REJECT" ? "ORDER_REJECTED" : `ORDER_${targetStatus}`;
    const notifTitle =
      parsed.data.action === "REJECT"
        ? "Order Rejected by Restaurant"
        : `Order ${targetStatus.replace(/_/g, " ")}`;
    const notifMsg =
      parsed.data.action === "REJECT"
        ? `Your order was rejected: ${sanitizeDescription(parsed.data.reason)}`
        : `Your order status is now ${targetStatus.replace(/_/g, " ").toLowerCase()}.`;

    await createNotificationIdempotent(
      {
        userId: order.userId,
        type: notifType,
        title: notifTitle,
        message: notifMsg,
        orderId: order.id,
        eventKey: `order:${order.id}:${notifType}`,
      },
      tx,
    );

    return updatedOrder;
  }, { maxWait: 10000, timeout: 15000 });

  return serializePartnerOrder(updatedOrder, role);
}
