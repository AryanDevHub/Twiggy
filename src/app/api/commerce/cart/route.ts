import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  addToCart,
  clearCart,
  CommerceError,
  viewCart,
} from "@/lib/commerce";

import { SelectedOptionInputSchema } from "@/lib/dish-variants";

const setCartQtySchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(0).max(20),
});

const addToCartSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
  specialInstructions: z.string().max(200).optional(),
  replaceCart: z.boolean().optional(),
  selectedOptions: z.array(SelectedOptionInputSchema).max(20).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  try {
    const cart = await viewCart(auth.user);
    return NextResponse.json(cart);
  } catch (err) {
    console.error("GET /api/commerce/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to fetch cart." },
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

  const parsed = addToCartSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid cart item payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const cart = await addToCart(auth.user, parsed.data);
    return NextResponse.json(cart);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/commerce/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update cart." },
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

  const parsed = setCartQtySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid cart quantity payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const cartRow = await prisma.cart.findUnique({
      where: { userId: auth.user.id },
      include: { items: true },
    });
    if (!cartRow) {
      if (parsed.data.quantity > 0) {
        const updated = await addToCart(auth.user, {
          dishId: parsed.data.dishId,
          quantity: parsed.data.quantity,
        });
        return NextResponse.json(updated);
      }
      return NextResponse.json(await viewCart(auth.user));
    }

    const matching = cartRow.items.filter((i) => i.dishId === parsed.data.dishId);
    if (matching.length === 0) {
      if (parsed.data.quantity > 0) {
        const updated = await addToCart(auth.user, {
          dishId: parsed.data.dishId,
          quantity: parsed.data.quantity,
        });
        return NextResponse.json(updated);
      }
      return NextResponse.json(await viewCart(auth.user));
    }

    if (parsed.data.quantity === 0) {
      await prisma.cartItem.deleteMany({
        where: { cartId: cartRow.id, dishId: parsed.data.dishId },
      });
      const remaining = await prisma.cartItem.findFirst({
        where: { cartId: cartRow.id },
        include: { dish: { select: { restaurantId: true } } },
        orderBy: [{ dish: { restaurantId: "asc" } }, { dishId: "asc" }],
      });
      await prisma.cart.update({
        where: { id: cartRow.id },
        data: { restaurantId: remaining?.dish.restaurantId ?? null },
      });
    } else {
      await prisma.cartItem.update({
        where: { id: matching[0].id },
        data: { quantity: parsed.data.quantity },
      });
      if (matching.length > 1) {
        await prisma.cartItem.deleteMany({
          where: { id: { in: matching.slice(1).map((m) => m.id) } },
        });
      }
    }

    return NextResponse.json(await viewCart(auth.user));
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("PATCH /api/commerce/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update item quantity." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  try {
    const cart = await clearCart(auth.user);
    return NextResponse.json(cart);
  } catch (err) {
    console.error("DELETE /api/commerce/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to clear cart." },
      { status: 500 },
    );
  }
}
