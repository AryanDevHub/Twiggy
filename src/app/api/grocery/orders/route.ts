import { PaymentMethod } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import {
  cancelGroceryOrder,
  GroceryError,
  paiseToInr,
  placeGroceryOrder,
} from "@/lib/grocery";
import { recordUserEvent, upsertPreference } from "@/lib/personalization";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serializeOrder(o: {
  id: string;
  deliveryAddress: string;
  instructions: string | null;
  contactName: string;
  paymentMethod: PaymentMethod;
  status: string;
  etaMinutes: number;
  subtotalPaise: number;
  foodSubtotalPaise: number;
  deliveryFeePaise: number;
  handlingFeePaise: number;
  taxPaise: number;
  discountPaise: number;
  walletUsedPaise: number;
  payablePaise: number;
  couponCode: string | null;
  createdAt: Date;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    unit: string;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
}) {
  return {
    id: o.id,
    deliveryAddress: o.deliveryAddress,
    instructions: o.instructions,
    contactName: o.contactName,
    paymentMethod: o.paymentMethod,
    status: o.status,
    etaMinutes: o.etaMinutes,
    etaLabel: `${o.etaMinutes} mins (demo simulation)`,
    subtotalPaise: o.subtotalPaise,
    subtotalInr: paiseToInr(o.subtotalPaise),
    foodSubtotalPaise: o.foodSubtotalPaise,
    deliveryFeePaise: o.deliveryFeePaise,
    deliveryFeeInr: paiseToInr(o.deliveryFeePaise),
    handlingFeePaise: o.handlingFeePaise,
    handlingFeeInr: paiseToInr(o.handlingFeePaise),
    taxPaise: o.taxPaise,
    taxInr: paiseToInr(o.taxPaise),
    discountPaise: o.discountPaise,
    discountInr: paiseToInr(o.discountPaise),
    walletUsedPaise: o.walletUsedPaise,
    walletUsedInr: paiseToInr(o.walletUsedPaise),
    payablePaise: o.payablePaise,
    payableInr: paiseToInr(o.payablePaise),
    couponCode: o.couponCode,
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((it) => ({
      ...it,
      unitPriceInr: paiseToInr(it.unitPricePaise),
      lineTotalInr: paiseToInr(it.lineTotalPaise),
    })),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const orders = await prisma.groceryOrder.findMany({
    where: { userId: auth.user.id },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return NextResponse.json({
    orders: orders.map(serializeOrder),
  });
}

const placeOrderSchema = z.object({
  idempotencyKey: z.string().trim().min(6).max(120),
  deliveryAddress: z.string().trim().min(5).max(300),
  instructions: z.string().max(200).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).default("WALLET"),
  couponCode: z.string().max(40).nullable().optional(),
  useWallet: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const parsed = placeOrderSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Please enter a valid delivery address and payment method." },
      { status: 400 },
    );
  }

  try {
    const result = await placeGroceryOrder(auth.user, parsed.data);
    if (!result.duplicate && auth.user.personalizationEnabled) {
      void recordUserEvent({
        userId: auth.user.id,
        eventType: "grocery_order_placed",
        label: `${result.order.items.length} grocery items`,
        metadata: { orderId: result.order.id, payablePaise: result.order.payablePaise },
      }).catch(() => {});
      for (const it of result.order.items.slice(0, 6)) {
        void upsertPreference({
          userId: auth.user.id,
          kind: "ingredient",
          value: it.productName,
          source: "order_history",
          isExplicit: false,
        }).catch(() => {});
      }
    }
    return NextResponse.json(
      {
        duplicate: result.duplicate,
        order: serializeOrder(result.order),
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (err) {
    if (err instanceof GroceryError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/grocery/orders failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to place demo grocery order." },
      { status: 500 },
    );
  }
}

const cancelSchema = z.object({
  orderId: z.string().min(1),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const parsed = cancelSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "orderId is required." },
      { status: 400 },
    );
  }

  try {
    const updated = await cancelGroceryOrder(auth.user.id, parsed.data.orderId);
    return NextResponse.json({ order: serializeOrder(updated) });
  } catch (err) {
    if (err instanceof GroceryError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("PATCH /api/grocery/orders failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to cancel grocery order." },
      { status: 500 },
    );
  }
}
