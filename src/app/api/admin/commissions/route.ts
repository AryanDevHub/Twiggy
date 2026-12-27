import { NextRequest, NextResponse } from "next/server";
import {
  AdminPlatformError,
  getAdminCommissionOverview,
  updateCommissionAsAdmin,
} from "@/lib/admin-platform";
import { requirePlatformAdmin } from "@/lib/partner-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  const data = await getAdminCommissionOverview();
  return NextResponse.json(data);
}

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
    const result = await updateCommissionAsAdmin(auth.user.id, body);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AdminPlatformError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "COMMISSION_UPDATE_ERROR", message: "Failed to update commission." },
      { status: 500 },
    );
  }
}
