import { NextResponse } from "next/server";
import {
  generateBearerToken,
  serializeUserProfile,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST() {
  const city = "Bengaluru";
  const center = getCityCenter(city);
  const token = generateBearerToken();
  const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7-day guest TTL

  const user = await prisma.user.create({
    data: {
      name: "Guest Diner",
      token,
      diet: "veg",
      allergens: [],
      city,
      budget: 500,
      lat: center.lat,
      lng: center.lng,
      fitnessGoal: "balanced",
      isGuest: true,
      isDemo: false,
      personalizationEnabled: true,
      sessionExpiresAt,
    },
  });

  const res = NextResponse.json(
    {
      user: {
        ...serializeUserProfile(user),
        isGuest: true,
        isDemo: false,
      },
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
