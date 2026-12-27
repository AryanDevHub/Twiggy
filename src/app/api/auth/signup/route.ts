import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  generateBearerToken,
  serializeUserProfile,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  buildSignupRateLimitKeys,
  enforceRateLimitChecks,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const runtime = "nodejs";

const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
});

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Provide a valid name, email, and password (8+ characters).",
      },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = extractClientIp(req);
  const { ipKey, accountKey } = buildSignupRateLimitKeys(ip, email);
  const rateCheck = await enforceRateLimitChecks([
    { key: ipKey, maxRequests: 5, windowMs: 60_000 },
    { key: accountKey, maxRequests: 5, windowMs: 60_000 },
  ]);
  if (!rateCheck.allowed) {
    return rateLimitExceededResponse(
      rateCheck.retryAfterSec,
      "Too many sign-up attempts. Please wait a moment before trying again.",
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "EMAIL_EXISTS", message: "An account with this email already exists." },
      { status: 409 },
    );
  }

  const center = getCityCenter(parsed.data.city);
  const token = generateBearerToken();
  const passwordHash = hashPassword(parsed.data.password);
  const sessionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      token,
      passwordHash,
      isGuest: false,
      isDemo: false,
      diet: "veg",
      allergens: [],
      city: parsed.data.city,
      budget: 500,
      lat: center.lat,
      lng: center.lng,
      fitnessGoal: "balanced",
      personalizationEnabled: true,
      sessionExpiresAt,
    },
  });

  const res = NextResponse.json(
    { user: { ...serializeUserProfile(user), isGuest: false, isDemo: false } },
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
