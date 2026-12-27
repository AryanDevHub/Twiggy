import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { recordAdminAuditLog } from "@/lib/admin-platform";
import { requirePlatformAdmin } from "@/lib/partner-auth";
import {
  PartnerOnboardingError,
  reviewPartnerApplication,
} from "@/lib/partner-onboarding";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requirePlatformAdmin(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const application = await reviewPartnerApplication(auth.user.id, id, body);
    await recordAdminAuditLog(prisma, {
      actorUserId: auth.user.id,
      action:
        application.status === "APPROVED"
          ? "PARTNER_APPLICATION_APPROVED"
          : "PARTNER_APPLICATION_REJECTED",
      targetType: "RestaurantApplication",
      targetId: application.id,
      reason:
        application.reviewNote ??
        (application.status === "APPROVED"
          ? "Application approved by platform admin."
          : "Application rejected by platform admin."),
      metadata: {
        restaurantName: application.restaurantName,
        approvedRestaurantId: application.approvedRestaurantId,
      },
    }).catch(() => {});
    return NextResponse.json({ application });
  } catch (err) {
    if (err instanceof PartnerOnboardingError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to review application." },
      { status: 500 },
    );
  }
}
