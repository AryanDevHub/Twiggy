import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import { CommerceError, getMenu } from "@/lib/commerce";
import { recordUserEvent } from "@/lib/personalization";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") ?? sp.get("restaurant_id");

  if (!restaurantId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "restaurantId query param is required." },
      { status: 400 },
    );
  }

  const fitnessGoalRaw = sp.get("fitnessGoal");
  const fitnessGoal =
    fitnessGoalRaw === "high_protein" ||
    fitnessGoalRaw === "calorie_deficit" ||
    fitnessGoalRaw === "balanced"
      ? fitnessGoalRaw
      : undefined;

  try {
    const data = await getMenu(auth.user, restaurantId, {
      query: sp.get("q") ?? sp.get("query") ?? undefined,
      vegOnly: sp.get("vegOnly") === "true",
      jainOnly: sp.get("jainOnly") === "true",
      maxPrice: sp.get("maxPrice") ? Number(sp.get("maxPrice")) : undefined,
      maxSpiceLevel: sp.get("maxSpiceLevel")
        ? Number(sp.get("maxSpiceLevel"))
        : undefined,
      fitnessGoal,
      excludeUserAllergens: sp.has("excludeUserAllergens")
        ? sp.get("excludeUserAllergens") !== "false"
        : true,
      includeUnsafe: sp.get("includeUnsafe") === "true",
    });

    const menuQuery = sp.get("q") ?? sp.get("query") ?? undefined;
    if (auth.user.personalizationEnabled && menuQuery) {
      void recordUserEvent({
        userId: auth.user.id,
        eventType: "search_menu",
        label: menuQuery,
        metadata: { restaurantId },
      }).catch(() => {});
    }

    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("GET /api/commerce/menu failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load menu." },
      { status: 500 },
    );
  }
}
