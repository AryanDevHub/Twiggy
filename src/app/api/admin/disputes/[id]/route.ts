import { NextRequest, NextResponse } from "next/server";
import { AdminPlatformError, resolveDisputeAsAdmin } from "@/lib/admin-platform";
import { requirePlatformAdmin } from "@/lib/partner-auth";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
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

  const { id } = await context.params;
  try {
    const dispute = await resolveDisputeAsAdmin(auth.user.id, id, body);
    return NextResponse.json({ dispute });
  } catch (err) {
    if (err instanceof AdminPlatformError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "DISPUTE_RESOLVE_ERROR", message: "Failed to resolve dispute." },
      { status: 500 },
    );
  }
}
