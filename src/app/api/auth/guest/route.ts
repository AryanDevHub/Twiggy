import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  generateBearerToken,
  serializeUserProfile,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import { DEMO_CUSTOMER_PROFILE } from "@/lib/demo-fixtures";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const isDemoMode = req.nextUrl.searchParams.get("demo") === "1";
  const city = isDemoMode ? DEMO_CUSTOMER_PROFILE.city : "Bengaluru";
  const center = getCityCenter(city);
  const token = generateBearerToken();
  const ttlMs = isDemoMode ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const sessionExpiresAt = new Date(Date.now() + ttlMs);

  const user = await prisma.user.create({
    data: {
      name: isDemoMode ? DEMO_CUSTOMER_PROFILE.name : "Guest Diner",
      token,
      diet: isDemoMode ? DEMO_CUSTOMER_PROFILE.diet : "veg",
      allergens: isDemoMode ? DEMO_CUSTOMER_PROFILE.allergens : [],
      city,
      budget: isDemoMode ? DEMO_CUSTOMER_PROFILE.budget : 500,
      lat: center.lat,
      lng: center.lng,
      fitnessGoal: isDemoMode ? DEMO_CUSTOMER_PROFILE.fitnessGoal : "balanced",
      isGuest: true,
      isDemo: isDemoMode,
      personalizationEnabled: true,
      sessionExpiresAt,
    },
  });

  const res = NextResponse.json(
    {
      user: serializeUserProfile(user),
      sessionExpiresAt: sessionExpiresAt.toISOString(),
    },
    { status: 201 },
  );
  res.cookies.set(SESSION_COOKIE_NAME, user.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: sessionExpiresAt,
  });
  return res;
}
