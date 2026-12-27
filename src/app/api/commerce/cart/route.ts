import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import {
  addToCart,
  clearCart,
  CommerceError,
  viewCart,
} from "@/lib/commerce";

import { SelectedOptionInputSchema } from "@/lib/dish-variants";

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
