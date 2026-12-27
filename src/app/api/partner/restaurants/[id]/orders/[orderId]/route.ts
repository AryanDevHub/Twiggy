import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import {
  getPartnerOrderById,
  PartnerOrderError,
  transitionPartnerOrder,
} from "@/lib/partner-orders";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; orderId: string }> },
) {
  const { id, orderId } = await context.params;
  const auth = await requireRestaurantMember(req, id, [
    "OWNER",
    "MANAGER",
    "STAFF",
  ]);
  if ("response" in auth) return auth.response;

  try {
    const order = await getPartnerOrderById(id, orderId, auth.role);
    return NextResponse.json({ order, role: auth.role });
  } catch (err) {
    if (err instanceof PartnerOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load order." },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; orderId: string }> },
) {
  const { id, orderId } = await context.params;
  const auth = await requireRestaurantMember(
    req,
    id,
    ["OWNER", "MANAGER", "STAFF"],
    { isMutation: true },
  );
  if ("response" in auth) return auth.response;

  try {
    const body = await req.json();
    const order = await transitionPartnerOrder(id, orderId, auth.role, body);
    return NextResponse.json({ order, role: auth.role });
  } catch (err) {
    if (err instanceof PartnerOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update order status." },
      { status: 500 },
    );
  }
}
