import { NextRequest, NextResponse } from "next/server";
import {
  AdminPlatformError,
  createDisputeRecord,
  listDisputesAsAdmin,
} from "@/lib/admin-platform";
import { getAuthenticatedUser } from "@/lib/auth";
import { requirePlatformAdmin } from "@/lib/partner-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  const data = await listDisputesAsAdmin();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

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
    const dispute = await createDisputeRecord(user, body);
    return NextResponse.json({ dispute }, { status: 201 });
  } catch (err) {
    if (err instanceof AdminPlatformError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "DISPUTE_CREATE_ERROR", message: "Failed to create dispute." },
      { status: 500 },
    );
  }
}
