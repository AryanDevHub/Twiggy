import { NextRequest, NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import { replyToRestaurantReview, ReviewServiceError } from "@/lib/reviews";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; reviewId: string }> },
) {
  const { id, reviewId } = await context.params;
  const auth = await requireRestaurantMember(req, id, ["OWNER", "MANAGER"], {
    isMutation: true,
  });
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

  try {
    const updated = await replyToRestaurantReview(id, reviewId, body);
    return NextResponse.json({ review: updated });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "REVIEW_REPLY_ERROR", message: "Failed to post reply." },
      { status: 500 },
    );
  }
}
