import { NextRequest, NextResponse } from "next/server";
import { listAdminAuditLogs } from "@/lib/admin-platform";
import { requirePlatformAdmin } from "@/lib/partner-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "80");
  const logs = await listAdminAuditLogs(Number.isFinite(limitParam) ? limitParam : 80);
  return NextResponse.json({ logs });
}
