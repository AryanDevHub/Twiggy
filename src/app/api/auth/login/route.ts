import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { serializeUserProfile, SESSION_COOKIE_NAME } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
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

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Enter a valid email and password." },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json(
      { error: "INVALID_CREDENTIALS", message: "Invalid email or password." },
      { status: 401 },
    );
  }

  const sessionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.user.update({
    where: { id: user.id },
    data: { sessionExpiresAt },
  });

  const res = NextResponse.json({
    user: {
      ...serializeUserProfile(user),
      isGuest: user.isGuest,
      isDemo: user.isDemo,
    },
  });
  res.cookies.set(SESSION_COOKIE_NAME, user.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: sessionExpiresAt,
  });
  return res;
}
