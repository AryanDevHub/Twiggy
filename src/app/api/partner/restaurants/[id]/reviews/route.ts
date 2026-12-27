import { NextRequest, NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import { listPartnerRestaurantReviews } from "@/lib/reviews";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireRestaurantMember(req, id, [
    "OWNER",
    "MANAGER",
    "STAFF",
  ]);
  if ("response" in auth) return auth.response;

  const data = await listPartnerRestaurantReviews(id);
  return NextResponse.json(data);
}
