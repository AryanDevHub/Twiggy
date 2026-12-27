import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/partner-auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  const statusParam = req.nextUrl.searchParams.get("status");
  const applications = await prisma.restaurantApplication.findMany({
    where:
      statusParam === "PENDING" ||
      statusParam === "APPROVED" ||
      statusParam === "REJECTED"
        ? { status: statusParam }
        : undefined,
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ applications });
}
