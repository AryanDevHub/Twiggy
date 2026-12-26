import { GroceryCategory } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { GROCERY_CATEGORIES, searchGroceryProducts } from "@/lib/grocery";
import { recordUserEvent } from "@/lib/personalization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const query = sp.get("q") ?? undefined;
    const rawCat = sp.get("category") ?? "";
    const category = Object.values(GroceryCategory).includes(rawCat as GroceryCategory)
      ? (rawCat as GroceryCategory)
      : undefined;
    const featuredOnly = sp.get("featured") === "true";
    const inStockOnly = sp.get("inStock") === "true";
    const rawSort = sp.get("sort") ?? "featured";
    const sort = ["featured", "price_asc", "price_desc", "name"].includes(rawSort)
      ? (rawSort as "featured" | "price_asc" | "price_desc" | "name")
      : "featured";

    const rawLimit = sp.get("limit");
    const rawOffset = sp.get("offset");
    const limit =
      rawLimit && Number.isFinite(Number(rawLimit))
        ? Math.min(Math.max(1, Number(rawLimit)), 200)
        : undefined;
    const offset =
      rawOffset && Number.isFinite(Number(rawOffset))
        ? Math.max(0, Number(rawOffset))
        : 0;

    const allProducts = await searchGroceryProducts({
      query,
      category,
      featuredOnly,
      inStockOnly,
      sort,
    });
    const products =
      limit !== undefined
        ? allProducts.slice(offset, offset + limit)
        : allProducts;

    if (query?.trim()) {
      const user = await getAuthenticatedUser(req).catch(() => null);
      if (user?.personalizationEnabled) {
        void recordUserEvent({
          userId: user.id,
          eventType: "search_grocery",
          label: query.trim(),
        }).catch(() => {});
      }
    }

    return NextResponse.json({
      categories: GROCERY_CATEGORIES,
      count: products.length,
      totalCount: allProducts.length,
      offset,
      limit: limit ?? allProducts.length,
      hasMore: offset + products.length < allProducts.length,
      products,
    });
  } catch (err) {
    console.error("GET /api/grocery/products failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load grocery products." },
      { status: 500 },
    );
  }
}
