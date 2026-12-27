import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getOrJoinGroupOrder, GroupOrderError } from "@/lib/group-orders";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Sign in to join this group order." },
      { status: 401 },
    );
  }

  const { code } = await context.params;
  try {
    const groupOrder = await getOrJoinGroupOrder(user, code.trim().toUpperCase());
    return NextResponse.json({ groupOrder });
  } catch (err) {
    if (err instanceof GroupOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load group order." },
      { status: 500 },
    );
  }
}
