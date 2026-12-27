import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/partner-auth";
import { moderateReviewAsAdmin, ReviewServiceError } from "@/lib/reviews";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ reviewId: string }> },
) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const { reviewId } = await context.params;
  try {
    const review = await moderateReviewAsAdmin(auth.user.id, reviewId, body);
    return NextResponse.json({ review });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "MODERATION_ERROR", message: "Failed to moderate review." },
      { status: 500 },
    );
  }
}
