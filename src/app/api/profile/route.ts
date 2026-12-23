import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateBearerToken,
  getAuthenticatedUser,
  serializeUserProfile,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getCityCenter, normalizeCityName } from "@/lib/city-coords";
import { profileCreateOrUpdateSchema } from "@/lib/validators";

/**
 * POST /api/profile
 * - If authenticated (Bearer token or session cookie), updates the current user's profile.
 * - Otherwise creates a new user profile + Bearer token and sets the session cookie.
 */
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

  const parsed = profileCreateOrUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid profile payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const existingUser = await getAuthenticatedUser(req);

  try {
    if (existingUser) {
      const nextCity = data.city
        ? normalizeCityName(data.city)
        : existingUser.city;
      const cityChanged = nextCity !== existingUser.city;
      const nextCenter = getCityCenter(nextCity);

      const updated = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name: data.name ?? existingUser.name,
          email:
            data.email !== undefined ? data.email : existingUser.email,
          diet: data.diet ?? existingUser.diet,
          allergens: data.allergens ?? existingUser.allergens,
          city: nextCity,
          budget: data.budget ?? existingUser.budget,
          lat:
            data.lat ?? (cityChanged ? nextCenter.lat : existingUser.lat),
          lng:
            data.lng ?? (cityChanged ? nextCenter.lng : existingUser.lng),
          fitnessGoal:
            data.fitnessGoal !== undefined
              ? data.fitnessGoal
              : existingUser.fitnessGoal,
        },
      });

      return NextResponse.json({
        user: serializeUserProfile(updated),
      });
    }

    const city = normalizeCityName(data.city ?? "Bengaluru");
    const center = getCityCenter(city);
    const token = generateBearerToken();

    const created = await prisma.user.create({
      data: {
        name: data.name ?? "Twiggy Guest",
        email: data.email ?? null,
        token,
        diet: data.diet ?? "veg",
        allergens: data.allergens ?? [],
        city,
        budget: data.budget ?? 500,
        lat: data.lat ?? center.lat,
        lng: data.lng ?? center.lng,
        fitnessGoal: data.fitnessGoal ?? null,
      },
    });

    const res = NextResponse.json(
      {
        token: created.token,
        user: serializeUserProfile(created),
      },
      { status: 201 },
    );

    res.cookies.set(SESSION_COOKIE_NAME, created.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });

    return res;
  } catch (err) {
    console.error("POST /api/profile failed:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "Failed to save user profile.",
      },
      { status: 500 },
    );
  }
}
