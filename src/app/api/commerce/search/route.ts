import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import { CommerceError, searchRestaurants } from "@/lib/commerce";
import { recordUserEvent, upsertPreference } from "@/lib/personalization";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const sp = req.nextUrl.searchParams;

  try {
    const data = await searchRestaurants(auth.user, {
      city: sp.get("city") ?? undefined,
      cuisine: sp.get("cuisine") ?? undefined,
      query: sp.get("q") ?? sp.get("query") ?? undefined,
      vegOnly: sp.get("vegOnly") === "true",
      openOnly: sp.has("openOnly") ? sp.get("openOnly") !== "false" : true,
      maxPriceBand: sp.get("maxPriceBand")
        ? Number(sp.get("maxPriceBand"))
        : undefined,
      minRating: sp.get("minRating") ? Number(sp.get("minRating")) : undefined,
      maxEtaMinutes: sp.get("maxEtaMinutes")
        ? Number(sp.get("maxEtaMinutes"))
        : undefined,
      limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
    });

    const q = sp.get("q") ?? sp.get("query") ?? undefined;
    const cuisine = sp.get("cuisine") ?? undefined;
    if (auth.user.personalizationEnabled && (q || cuisine)) {
      const label = [q, cuisine].filter(Boolean).join(" · ");
      void recordUserEvent({
        userId: auth.user.id,
        eventType: "search_restaurant",
        label,
      }).catch(() => {});
      if (cuisine) {
        void upsertPreference({
          userId: auth.user.id,
          kind: "cuisine",
          value: cuisine,
          source: "behaviour",
          isExplicit: false,
        }).catch(() => {});
      }
    }

    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("GET /api/commerce/search failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to search restaurants." },
      { status: 500 },
    );
  }
}
