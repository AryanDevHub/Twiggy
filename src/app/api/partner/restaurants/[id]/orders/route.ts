import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireRestaurantMember } from "@/lib/partner-auth";
import { listPartnerOrders, PartnerOrderError } from "@/lib/partner-orders";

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
    const status = req.nextUrl.searchParams.get("status");
    const limitParam = req.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    const orders = await listPartnerOrders(id, auth.role, { status, limit });
    return NextResponse.json({ orders, role: auth.role });
  } catch (err) {
    if (err instanceof PartnerOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load restaurant orders." },
      { status: 500 },
    );
  }
}
