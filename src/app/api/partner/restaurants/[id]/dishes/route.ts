import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  createPartnerDish,
  listPartnerDishes,
  PartnerMenuError,
} from "@/lib/partner-menu";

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

  const dishes = await listPartnerDishes(id);
  return NextResponse.json({ dishes, role: auth.role });
}

export async function POST(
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
    const dish = await createPartnerDish(id, body);
    return NextResponse.json({ dish }, { status: 201 });
  } catch (err) {
    if (err instanceof PartnerMenuError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to create dish." },
      { status: 500 },
    );
  }
}
