import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  archiveOrDeletePartnerDish,
  PartnerMenuError,
  updatePartnerDish,
} from "@/lib/partner-menu";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; dishId: string }> },
) {
  const { id, dishId } = await context.params;
  const auth = await requireRestaurantMember(
    req,
    id,
    ["OWNER", "MANAGER", "STAFF"],
    { isMutation: true },
  );
  if ("response" in auth) return auth.response;

  try {
    const body = await req.json();
    const dish = await updatePartnerDish(id, dishId, auth.role, body);
    return NextResponse.json({ dish });
  } catch (err) {
    if (err instanceof PartnerMenuError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update dish." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; dishId: string }> },
) {
  const { id, dishId } = await context.params;
  const auth = await requireRestaurantMember(req, id, ["OWNER", "MANAGER"], {
    isMutation: true,
  });
  if ("response" in auth) return auth.response;

  try {
    const modeParam = req.nextUrl.searchParams.get("mode");
    const mode = modeParam === "delete" ? "delete" : "archive";
    const result = await archiveOrDeletePartnerDish(id, dishId, mode);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PartnerMenuError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to archive/delete dish." },
      { status: 500 },
    );
  }
}
