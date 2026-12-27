import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import {
  cancelOrder,
  CommerceError,
  listOrders,
  placeOrder,
  trackOrder,
} from "@/lib/commerce";
import { recordUserEvent, upsertPreference } from "@/lib/personalization";
import { buildDemoCustomerOrders } from "@/lib/demo-fixtures";

const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(1).optional(),
  confirmation_id: z.string().trim().min(1).optional(),
  deliveryAddress: z.string().trim().min(3).max(300),
});

const cancelOrderSchema = z.object({
  orderId: z.string().trim().min(1),
  reason: z.string().trim().max(200).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const orderId = req.nextUrl.searchParams.get("orderId");

  try {
    if (orderId) {
      const tracked = await trackOrder(auth.user, { orderId });
      return NextResponse.json(tracked);
    }
    const orders = await listOrders(auth.user);
    if (auth.user.isDemo) {
      return NextResponse.json({
        orders: [...orders, ...buildDemoCustomerOrders()],
      });
    }
    return NextResponse.json({ orders });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("GET /api/commerce/orders failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to fetch orders." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = placeOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid place order payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const order = await placeOrder(auth.user, {
      confirmationId:
        parsed.data.confirmationId ?? parsed.data.confirmation_id,
      deliveryAddress: parsed.data.deliveryAddress,
    });
    if (auth.user.personalizationEnabled) {
      const items = Array.isArray(order.items)
        ? (order.items as Array<{ name?: string; quantity?: number }>)
        : [];
      void recordUserEvent({
        userId: auth.user.id,
        eventType: "order_placed",
        label: order.restaurant.name,
        metadata: { orderId: order.order_id, totalAmount: order.totalAmount },
      }).catch(() => {});
      for (const it of items.slice(0, 5)) {
        if (it?.name) {
          void upsertPreference({
            userId: auth.user.id,
            kind: "dish",
            value: it.name,
            source: "order_history",
            isExplicit: false,
          }).catch(() => {});
        }
      }
    }

    return NextResponse.json(order, { status: 201 });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/commerce/orders failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to place order." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = cancelOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "orderId is required to cancel an order.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const result = await cancelOrder(auth.user, parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("PATCH /api/commerce/orders failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to cancel order." },
      { status: 500 },
    );
  }
}
