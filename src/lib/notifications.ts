import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const CreateNotificationSchema = z.object({
  userId: z.string().trim().min(1),
  type: z.string().trim().min(2).max(60),
  title: z.string().trim().min(2).max(140),
  message: z.string().trim().min(2).max(500),
  orderId: z.string().trim().min(1).optional(),
  eventKey: z.string().trim().min(4).max(180),
  metadata: z.record(z.unknown()).optional(),
});

/**
 * Idempotently creates an in-app notification using a unique eventKey.
 * Safe inside or outside a Prisma transaction; duplicate eventKeys are silently ignored.
 */
export async function createNotificationIdempotent(
  input: z.infer<typeof CreateNotificationSchema>,
  tx?: Prisma.TransactionClient,
) {
  const parsed = CreateNotificationSchema.safeParse(input);
  if (!parsed.success) return null;

  const client = tx ?? prisma;
  try {
    return await client.notification.create({
      data: {
        userId: parsed.data.userId,
        type: parsed.data.type,
        title: parsed.data.title,
        message: parsed.data.message,
        orderId: parsed.data.orderId ?? null,
        eventKey: parsed.data.eventKey,
        metadata: (parsed.data.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return null;
    }
    throw err;
  }
}

export async function listUserNotifications(
  userId: string,
  options?: { limit?: number; unreadOnly?: boolean },
) {
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);
  const where = {
    userId,
    ...(options?.unreadOnly ? { readAt: null } : {}),
  };

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.notification.count({
      where: { userId, readAt: null },
    }),
  ]);

  return {
    unreadCount,
    notifications: items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      orderId: n.orderId,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
    select: { id: true, userId: true, readAt: true },
  });
  if (!existing || existing.userId !== userId) {
    return null;
  }
  if (existing.readAt) return existing;
  return prisma.notification.update({
    where: { id: notificationId },
    data: { readAt: new Date() },
  });
}

export async function markAllNotificationsRead(userId: string) {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updatedCount: result.count };
}
