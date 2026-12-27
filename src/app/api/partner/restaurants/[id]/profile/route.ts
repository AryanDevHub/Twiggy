import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  getPartnerRestaurantProfile,
  PartnerProfileError,
  updatePartnerRestaurantProfile,
} from "@/lib/partner-profile";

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

  try {
    const profile = await getPartnerRestaurantProfile(id);
    return NextResponse.json({ profile, role: auth.role });
  } catch (err) {
    if (err instanceof PartnerProfileError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load profile." },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireRestaurantMember(req, id, ["OWNER", "MANAGER"], {
    isMutation: true,
  });
  if ("response" in auth) return auth.response;

  try {
    const body = await req.json();
    const profile = await updatePartnerRestaurantProfile(id, body);
    return NextResponse.json({ profile });
  } catch (err) {
    if (err instanceof PartnerProfileError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update profile." },
      { status: 500 },
    );
  }
}
