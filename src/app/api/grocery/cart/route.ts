import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  generateBearerToken,
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import {
  addGroceryItemDelta,
  clearGroceryCart,
  getGroceryCartState,
  GroceryError,
  setGroceryCartQuantity,
} from "@/lib/grocery";
import { recordUserEvent } from "@/lib/personalization";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveOrProvisionUser(req: NextRequest) {
  let user = await getAuthenticatedUser(req);
  let newToken: string | null = null;
  if (!user) {
    const city = "Bengaluru";
    const center = getCityCenter(city);
    newToken = generateBearerToken();
    user = await prisma.user.create({
      data: {
        name: "Twiggy Guest",
        token: newToken,
        diet: "veg",
        allergens: [],
        city,
        budget: 500,
        lat: center.lat,
        lng: center.lng,
        fitnessGoal: "balanced",
      },
    });
  }
  return { user, newToken };
}

export async function GET(req: NextRequest) {
  try {
    const { user, newToken } = await resolveOrProvisionUser(req);
    const couponCode = req.nextUrl.searchParams.get("coupon");
    const autoBest = req.nextUrl.searchParams.get("best") === "true";
    const cart = await getGroceryCartState(user.id, {
      couponCode,
      autoBestCoupon: autoBest,
    });
    const res = NextResponse.json(cart);
    if (newToken) {
      res.cookies.set(SESSION_COOKIE_NAME, newToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    }
    return res;
  } catch (err) {
    console.error("GET /api/grocery/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to fetch grocery cart." },
      { status: 500 },
    );
  }
}

const cartMutationSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(0).max(50).optional(),
  delta: z.number().int().min(-20).max(20).optional(),
  couponCode: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user, newToken } = await resolveOrProvisionUser(req);
    const parsed = cartMutationSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "Invalid cart request." },
        { status: 400 },
      );
    }

    const { productId, quantity, delta } = parsed.data;
    const cart =
      typeof quantity === "number"
        ? await setGroceryCartQuantity(user.id, productId, quantity)
        : await addGroceryItemDelta(user.id, productId, delta ?? 1);

    if (user.personalizationEnabled) {
      const isRemove = quantity === 0 || (typeof delta === "number" && delta < 0);
      void recordUserEvent({
        userId: user.id,
        eventType: isRemove ? "grocery_remove_from_cart" : "grocery_add_to_cart",
        label: productId,
        metadata: { quantity: quantity ?? delta ?? 1 },
      }).catch(() => {});
    }

    const res = NextResponse.json(cart);
    if (newToken) {
      res.cookies.set(SESSION_COOKIE_NAME, newToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    }
    return res;
  } catch (err) {
    if (err instanceof GroceryError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/grocery/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update grocery cart." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await resolveOrProvisionUser(req);
    const cart = await clearGroceryCart(user.id);
    return NextResponse.json(cart);
  } catch (err) {
    console.error("DELETE /api/grocery/cart failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to clear grocery cart." },
      { status: 500 },
    );
  }
}
