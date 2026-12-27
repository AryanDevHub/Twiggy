import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notifications";

export const runtime = "nodejs";

const PatchNotificationSchema = z.union([
  z.object({ markAllRead: z.literal(true) }),
  z.object({ notificationId: z.string().trim().min(1) }),
]);

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "30");
  const unreadOnly = req.nextUrl.searchParams.get("unreadOnly") === "1";

  const data = await listUserNotifications(user.id, {
    limit: Number.isFinite(limitParam) ? limitParam : 30,
    unreadOnly,
  });

  return NextResponse.json(data);
}

export async function PATCH(req: NextRequest) {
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

  const parsed = PatchNotificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Invalid notification update payload." },
      { status: 400 },
    );
  }

  if ("markAllRead" in parsed.data) {
    const result = await markAllNotificationsRead(user.id);
    return NextResponse.json(result);
  }

  const updated = await markNotificationRead(user.id, parsed.data.notificationId);
  if (!updated) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Notification not found." },
      { status: 404 },
    );
  }
  return NextResponse.json({ notification: updated });
}
