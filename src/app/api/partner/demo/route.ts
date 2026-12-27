import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  createPartnerDemoSession,
  getActivePartnerDemoSession,
  mutatePartnerDemoSession,
  PartnerDemoError,
} from "@/lib/partner-demo";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }
  if (!user.isDemo) {
    return NextResponse.json(
      { error: "DEMO_SESSION_ISOLATION", message: "Not a demo session." },
      { status: 403 },
    );
  }

  try {
    const session = await getActivePartnerDemoSession(user.id);
    return NextResponse.json({
      isDemo: true,
      session: {
        id: session.id,
        version: session.version,
        expiresAt: session.expiresAt.toISOString(),
        customMeta: session.customMeta,
        dishOverrides: session.dishOverrides,
        ordersState: session.ordersState,
        reviewsState: session.reviewsState,
        templateRestaurant: session.templateRestaurant,
      },
    });
  } catch (err) {
    if (err instanceof PartnerDemoError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to load demo session." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const body = await req.json();
    const created = await createPartnerDemoSession(ip, body);

    const res = NextResponse.json(
      {
        ok: true,
        isDemo: true,
        session: {
          id: created.session.id,
          version: created.session.version,
          expiresAt: created.expiresAt.toISOString(),
          customMeta: created.session.customMeta,
          dishOverrides: created.session.dishOverrides,
          ordersState: created.session.ordersState,
          reviewsState: created.session.reviewsState,
        },
      },
      { status: 201 },
    );

    res.cookies.set(SESSION_COOKIE_NAME, created.cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: created.expiresAt,
    });
    return res;
  } catch (err) {
    if (err instanceof PartnerDemoError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Could not start demo partner session." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }
  if (!user.isDemo) {
    return NextResponse.json(
      { error: "DEMO_SESSION_ISOLATION", message: "Not a demo session." },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const session = await mutatePartnerDemoSession(user.id, body);
    return NextResponse.json({
      isDemo: true,
      session: {
        id: session.id,
        version: session.version,
        expiresAt: session.expiresAt.toISOString(),
        customMeta: session.customMeta,
        dishOverrides: session.dishOverrides,
        ordersState: session.ordersState,
        reviewsState: session.reviewsState,
      },
    });
  } catch (err) {
    if (err instanceof PartnerDemoError) {
      return NextResponse.json(
        {
          error: err.code,
          message: err.message,
          ...(err.currentVersion !== undefined
            ? { currentVersion: err.currentVersion }
            : {}),
        },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to update demo session." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user || !user.isDemo) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Demo session required." },
      { status: 403 },
    );
  }

  try {
    const expiredAt = new Date(0);
    await prisma.$transaction([
      prisma.demoPartnerSession.updateMany({
        where: { userId: user.id },
        data: { expiresAt: expiredAt },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { sessionExpiresAt: expiredAt },
      }),
    ]);

    const res = NextResponse.json({
      ok: true,
      invalidated: true,
      message: "Demo session invalidated.",
    });
    res.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiredAt,
    });
    return res;
  } catch (err) {
    if (err instanceof PartnerDemoError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to invalidate demo session." },
      { status: 500 },
    );
  }
}
