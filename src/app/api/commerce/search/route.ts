import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import { CommerceError, searchRestaurants } from "@/lib/commerce";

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
