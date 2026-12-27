import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  PartnerOnboardingError,
  submitPartnerApplication,
} from "@/lib/partner-onboarding";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const [applications, memberships] = await Promise.all([
    prisma.restaurantApplication.findMany({
      where: { applicantUserId: auth.user.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.restaurantMember.findMany({
      where: { userId: auth.user.id, isActive: true },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            isOpen: true,
            isDemo: true,
            isDemoTemplate: true,
          },
        },
      },
    }),
  ]);

  return NextResponse.json({ applications, memberships });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  try {
    const body = await req.json();
    const application = await submitPartnerApplication(auth.user, body);
    return NextResponse.json({ application }, { status: 201 });
  } catch (err) {
    if (err instanceof PartnerOnboardingError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to submit application." },
      { status: 500 },
    );
  }
}
