import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  createCustomerReview,
  listPublicRestaurantReviews,
  ReviewServiceError,
} from "@/lib/reviews";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId")?.trim();
  if (!restaurantId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "restaurantId query param is required." },
      { status: 400 },
    );
  }

  const data = await listPublicRestaurantReviews(restaurantId);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  try {
    const review = await createCustomerReview(user, body);
    return NextResponse.json({ review }, { status: 201 });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "REVIEW_ERROR", message: "Failed to submit review." },
      { status: 500 },
    );
  }
}
