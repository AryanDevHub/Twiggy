import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evalTokenRequestSchema } from "@/lib/validators";
import { getCityCenter, normalizeCityName } from "@/lib/city-coords";
import { generateBearerToken, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = evalTokenRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid eval token payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const { diet, allergens, budget, name, fitnessGoal } = parsed.data;
  const city = normalizeCityName(parsed.data.city);
  const center = getCityCenter(city);
  const lat = parsed.data.lat ?? center.lat;
  const lng = parsed.data.lng ?? center.lng;
  const token = generateBearerToken();

  try {
    const user = await prisma.user.create({
      data: {
        name: name ?? `Eval User (${city})`,
        token,
        diet,
        allergens,
        city,
        budget,
        lat,
        lng,
        fitnessGoal: fitnessGoal ?? null,
      },
      select: {
        id: true,
        token: true,
        diet: true,
        allergens: true,
        city: true,
        budget: true,
        lat: true,
        lng: true,
      },
    });

    const res = NextResponse.json(
      {
        token: user.token,
        userId: user.id,
        profile: {
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          budget: user.budget,
          lat: user.lat,
          lng: user.lng,
        },
      },
      { status: 201 },
    );

    res.cookies.set(SESSION_COOKIE_NAME, user.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });

    return res;
  } catch (err) {
    console.error("POST /api/eval/token failed:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "Failed to create eval user token.",
      },
      { status: 500 },
    );
  }
}
