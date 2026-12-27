import { NextRequest, NextResponse } from "next/server";
import {
  AdminPlatformError,
  toggleRestaurantSuspensionAsAdmin,
} from "@/lib/admin-platform";
import { requirePlatformAdmin } from "@/lib/partner-auth";

export const runtime = "nodejs";

export async function PATCH(req: NextRequest) {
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

  try {
    const restaurant = await toggleRestaurantSuspensionAsAdmin(auth.user.id, body);
    return NextResponse.json({ restaurant });
  } catch (err) {
    if (err instanceof AdminPlatformError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "RESTAURANT_UPDATE_ERROR", message: "Failed to update restaurant." },
      { status: 500 },
    );
  }
}
