import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const DEMO_EMAIL = "judge@twiggygenie.demo";

/**
 * Signs in as the dedicated Competition Judge Demo account, provisioning it
 * idempotently with ₹1,500 demo wallet funds if not yet seeded.
 */
export async function POST() {
  try {
    const demoPassword =
      process.env.JUDGE_DEMO_PASSWORD?.trim() || "GenieDemo@2026";
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    let user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
    if (!user) {
      const coords = getCityCenter("Bengaluru");
      user = await prisma.user.create({
        data: {
          email: DEMO_EMAIL,
          name: "Competition Judge (Demo)",
          passwordHash: hashPassword(demoPassword),
          token: `tg_demo_${crypto.randomBytes(20).toString("base64url")}`,
          diet: "veg",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 500,
          lat: coords.lat,
          lng: coords.lng,
          fitnessGoal: "balanced",
          isGuest: false,
          isDemo: true,
          personalizationEnabled: true,
          sessionExpiresAt,
        },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { sessionExpiresAt },
      });
    }

    await prisma.wallet.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        balancePaise: 150000,
        transactions: {
          create: {
            type: "CREDIT",
            amountPaise: 150000,
            description: "Welcome demo wallet balance (simulated funds)",
            referenceId: `welcome-${user.id}`,
          },
        },
      },
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        city: user.city,
        diet: user.diet,
        isDemo: true,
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
  } catch (err) {
    console.error("POST /api/auth/demo failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Could not start judge demo session." },
      { status: 500 },
    );
  }
}
