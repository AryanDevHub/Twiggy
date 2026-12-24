import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  generateBearerToken,
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import {
  getOrCreateWallet,
  GroceryError,
  serializeWallet,
  topUpDemoWallet,
} from "@/lib/grocery";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveUser(req: NextRequest) {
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
    const { user, newToken } = await resolveUser(req);
    const wallet = await getOrCreateWallet(user.id);
    const res = NextResponse.json(serializeWallet(wallet));
    if (newToken) {
      res.cookies.set(SESSION_COOKIE_NAME, newToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    }
    return res;
  } catch (err) {
    console.error("GET /api/grocery/wallet failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load wallet." },
      { status: 500 },
    );
  }
}

const topUpSchema = z.object({
  amountInr: z.number().int().min(10).max(5000),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await resolveUser(req);
    const parsed = topUpSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "Top-up must be between ₹10 and ₹5,000." },
        { status: 400 },
      );
    }

    const wallet = await topUpDemoWallet(user.id, parsed.data.amountInr * 100);
    return NextResponse.json(wallet);
  } catch (err) {
    if (err instanceof GroceryError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/grocery/wallet failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to top up demo wallet." },
      { status: 500 },
    );
  }
}
