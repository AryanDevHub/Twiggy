import crypto from "node:crypto";
import { PaymentIntentStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const CreatePaymentIntentSchema = z.object({
  orderId: z.string().trim().min(1).optional(),
  groceryOrderId: z.string().trim().min(1).optional(),
  provider: z.enum(["simulated", "razorpay"]).default("simulated"),
  idempotencyKey: z.string().trim().min(4).max(140),
});

export class PaymentArchitectureError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function isLivePaymentConfigured(): boolean {
  return (
    process.env.PAYMENT_LIVE_MODE === "true" &&
    Boolean(process.env.RAZORPAY_KEY_ID?.trim()) &&
    Boolean(process.env.RAZORPAY_KEY_SECRET?.trim()) &&
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim())
  );
}

/**
 * Constant-time HMAC-SHA256 webhook signature verifier (Razorpay-compatible).
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signatureHeader.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function canTransitionPaymentIntent(
  from: PaymentIntentStatus,
  to: PaymentIntentStatus,
): boolean {
  const allowed: Record<PaymentIntentStatus, PaymentIntentStatus[]> = {
    CREATED: ["AUTHORIZED", "CAPTURED", "FAILED"],
    AUTHORIZED: ["CAPTURED", "FAILED", "REFUNDED"],
    CAPTURED: ["REFUNDED"],
    FAILED: [],
    REFUNDED: [],
  };
  return allowed[from]?.includes(to) ?? false;
}

/**
 * Creates a server-validated PaymentIntent. Amount is ALWAYS derived from persisted DB orders,
 * never from client input.
 */
export async function createServerPaymentIntent(
  userId: string,
  rawInput: unknown,
) {
  const parsed = CreatePaymentIntentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PaymentArchitectureError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid payment intent request.",
      400,
    );
  }

  if (!parsed.data.orderId && !parsed.data.groceryOrderId) {
    throw new PaymentArchitectureError(
      "VALIDATION_ERROR",
      "orderId or groceryOrderId is required.",
      400,
    );
  }

  if (parsed.data.provider === "razorpay" && !isLivePaymentConfigured()) {
    throw new PaymentArchitectureError(
      "LIVE_PAYMENT_NOT_CONFIGURED",
      "Live Razorpay payment mode is disabled because provider credentials are not configured.",
      503,
    );
  }

  const existing = await prisma.paymentIntent.findUnique({
    where: { idempotencyKey: parsed.data.idempotencyKey },
  });
  if (existing) {
    if (existing.userId !== userId) {
      throw new PaymentArchitectureError("FORBIDDEN", "Idempotency key conflict.", 403);
    }
    return {
      ...existing,
      amountPaise: existing.amountPaise.toString(),
    };
  }

  let amountPaise = 0n;
  if (parsed.data.orderId) {
    const order = await prisma.order.findFirst({
      where: { id: parsed.data.orderId, userId },
      select: { totalAmount: true },
    });
    if (!order) {
      throw new PaymentArchitectureError("ORDER_NOT_FOUND", "Order not found.", 404);
    }
    amountPaise += BigInt(Math.round(order.totalAmount * 100));
  }
  if (parsed.data.groceryOrderId) {
    const gOrder = await prisma.groceryOrder.findFirst({
      where: { id: parsed.data.groceryOrderId, userId },
      select: { payablePaise: true },
    });
    if (!gOrder) {
      throw new PaymentArchitectureError(
        "GROCERY_ORDER_NOT_FOUND",
        "Grocery order not found.",
        404,
      );
    }
    amountPaise += BigInt(gOrder.payablePaise);
  }

  const isSimulated = parsed.data.provider === "simulated";
  const providerOrderId = `${isSimulated ? "sim_ord_" : "rzp_ord_"}${crypto
    .randomBytes(8)
    .toString("hex")}`;

  const created = await prisma.paymentIntent.create({
    data: {
      userId,
      orderId: parsed.data.orderId ?? null,
      groceryOrderId: parsed.data.groceryOrderId ?? null,
      provider: parsed.data.provider,
      providerOrderId,
      amountPaise,
      currency: "INR",
      status: "CREATED",
      isSimulated,
      idempotencyKey: parsed.data.idempotencyKey,
      metadata: {
        mode: isSimulated ? "SIMULATED_DEMO" : "LIVE_GATEWAY",
      },
    },
  });

  return {
    ...created,
    amountPaise: created.amountPaise.toString(),
  };
}

export const WebhookPayloadSchema = z.object({
  eventId: z.string().trim().min(4).max(120),
  eventType: z.enum([
    "payment.authorized",
    "payment.captured",
    "payment.failed",
    "refund.processed",
  ]),
  providerOrderId: z.string().trim().min(4).max(120),
  providerPaymentId: z.string().trim().min(2).max(120).optional(),
  amountPaise: z.number().int().positive(),
});

export async function processVerifiedPaymentWebhook(input: {
  provider: string;
  rawBody: string;
  signature: string | null;
  webhookSecret: string;
}) {
  const verified = verifyWebhookSignature(
    input.rawBody,
    input.signature,
    input.webhookSecret,
  );
  if (!verified) {
    throw new PaymentArchitectureError(
      "INVALID_WEBHOOK_SIGNATURE",
      "Webhook HMAC signature verification failed.",
      401,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(input.rawBody);
  } catch {
    throw new PaymentArchitectureError("INVALID_JSON", "Invalid webhook JSON.", 400);
  }

  const parsed = WebhookPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new PaymentArchitectureError(
      "VALIDATION_ERROR",
      "Unsupported or malformed webhook payload.",
      400,
    );
  }

  const payloadHash = crypto
    .createHash("sha256")
    .update(input.rawBody)
    .digest("hex");

  const targetStatusMap: Record<
    z.infer<typeof WebhookPayloadSchema>["eventType"],
    PaymentIntentStatus
  > = {
    "payment.authorized": "AUTHORIZED",
    "payment.captured": "CAPTURED",
    "payment.failed": "FAILED",
    "refund.processed": "REFUNDED",
  };
  const nextStatus = targetStatusMap[parsed.data.eventType];

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.paymentWebhookEvent.create({
        data: {
          provider: input.provider,
          eventId: parsed.data.eventId,
          eventType: parsed.data.eventType,
          signatureVerified: true,
          payloadHash,
        },
      });

      const intent = await tx.paymentIntent.findUnique({
        where: { providerOrderId: parsed.data.providerOrderId },
      });
      if (!intent) {
        throw new PaymentArchitectureError(
          "INTENT_NOT_FOUND",
          "Matching PaymentIntent not found.",
          404,
        );
      }

      if (BigInt(parsed.data.amountPaise) !== intent.amountPaise) {
        throw new PaymentArchitectureError(
          "AMOUNT_MISMATCH",
          "Webhook amount does not match server-side PaymentIntent amount.",
          400,
        );
      }

      if (!canTransitionPaymentIntent(intent.status, nextStatus)) {
        return { duplicateOrNoop: true, status: intent.status };
      }

      const updated = await tx.paymentIntent.update({
        where: { id: intent.id },
        data: {
          status: nextStatus,
          ...(parsed.data.providerPaymentId
            ? { providerPaymentId: parsed.data.providerPaymentId }
            : {}),
        },
      });

      return { duplicateOrNoop: false, status: updated.status };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { duplicateOrNoop: true, status: "ALREADY_PROCESSED" };
    }
    throw err;
  }
}

export interface PayoutBoundaryResult {
  executed: false;
  isSimulated: true;
  reason: string;
}

export function attemptPartnerSettlementPayout(): PayoutBoundaryResult {
  return {
    executed: false,
    isSimulated: true,
    reason:
      "Live payout provider is not connected; settlement remains recorded in the simulated ledger only.",
  };
}
