import { Prisma } from "@prisma/client";
import { z } from "zod";
import { validateReviewEligibility } from "@/lib/partner-auth";
import { computeEffectiveOrderStatus } from "@/lib/partner-lifecycle";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const CreateReviewSchema = z.object({
  orderId: z.string().trim().min(1).max(120),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(600),
});

export const ReplyReviewSchema = z.object({
  reply: z.string().trim().min(2).max(500),
});

export const ModerateReviewSchema = z.object({
  isHidden: z.boolean(),
  reason: z.string().trim().min(5).max(300),
});

export class ReviewServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface ReviewSummary {
  totalReviews: number;
  averageRating: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export function computeReviewSummary(
  reviews: Array<{ rating: number; isHidden?: boolean }>,
): ReviewSummary {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };
  let sum = 0;
  let count = 0;

  for (const r of reviews) {
    if (r.isHidden) continue;
    if (r.rating >= 1 && r.rating <= 5 && Number.isInteger(r.rating)) {
      distribution[r.rating as 1 | 2 | 3 | 4 | 5] += 1;
      sum += r.rating;
      count += 1;
    }
  }

  return {
    totalReviews: count,
    averageRating: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
    distribution,
  };
}

export async function createCustomerReview(
  user: { id: string; isDemo: boolean },
  rawInput: unknown,
) {
  if (user.isDemo) {
    throw new ReviewServiceError(
      "DEMO_REVIEWS_ISOLATED",
      "Demo accounts cannot submit public restaurant reviews.",
      403,
    );
  }

  const parsed = CreateReviewSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ReviewServiceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid review payload.",
      400,
    );
  }

  const order = await prisma.order.findUnique({
    where: { id: parsed.data.orderId },
    select: {
      id: true,
      userId: true,
      restaurantId: true,
      status: true,
      partnerManaged: true,
      etaMinutes: true,
      createdAt: true,
    },
  });

  if (!order) {
    throw new ReviewServiceError("ORDER_NOT_FOUND", "Order not found.", 404);
  }

  const effectiveStatus = computeEffectiveOrderStatus(
    order.createdAt,
    order.status,
    order.partnerManaged,
  );

  const check = validateReviewEligibility({
    orderUserId: order.userId,
    reviewUserId: user.id,
    orderRestaurantId: order.restaurantId,
    reviewRestaurantId: order.restaurantId,
    orderStatus: effectiveStatus,
    rating: parsed.data.rating,
  });
  if (!check.valid) {
    throw new ReviewServiceError(check.code, check.reason, 400);
  }

  const cleanComment = sanitizeDescription(parsed.data.comment);
  if (cleanComment.length < 5) {
    throw new ReviewServiceError(
      "VALIDATION_ERROR",
      "Review comment must contain at least 5 readable characters.",
      400,
    );
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          userId: user.id,
          restaurantId: order.restaurantId,
          orderId: order.id,
          rating: parsed.data.rating,
          comment: cleanComment,
        },
        include: {
          user: { select: { name: true } },
        },
      });

      const stats = await tx.review.aggregate({
        where: {
          restaurantId: order.restaurantId,
          isHidden: false,
          user: { isDemo: false },
        },
        _avg: { rating: true },
        _count: { rating: true },
      });

      if (stats._count.rating > 0 && stats._avg.rating !== null) {
        await tx.restaurant.update({
          where: { id: order.restaurantId },
          data: { rating: Math.round(stats._avg.rating * 10) / 10 },
        });
      }

      return review;
    });

    return created;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new ReviewServiceError(
        "REVIEW_ALREADY_EXISTS",
        "A review has already been submitted for this order.",
        409,
      );
    }
    throw err;
  }
}

export async function listPublicRestaurantReviews(restaurantId: string) {
  const reviews = await prisma.review.findMany({
    where: {
      restaurantId,
      isHidden: false,
      user: { isDemo: false },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      orderId: true,
      rating: true,
      comment: true,
      ownerReply: true,
      repliedAt: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });

  const summary = computeReviewSummary(reviews);
  return {
    summary,
    reviews: reviews.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      rating: r.rating,
      comment: sanitizeDescription(r.comment),
      ownerReply: r.ownerReply ? sanitizeDescription(r.ownerReply) : null,
      repliedAt: r.repliedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      authorName: r.user.name,
    })),
  };
}

export async function listPartnerRestaurantReviews(restaurantId: string) {
  const reviews = await prisma.review.findMany({
    where: {
      restaurantId,
      user: { isDemo: false },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      orderId: true,
      rating: true,
      comment: true,
      ownerReply: true,
      repliedAt: true,
      isHidden: true,
      moderatedReason: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });

  return {
    summary: computeReviewSummary(reviews),
    reviews: reviews.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      rating: r.rating,
      comment: sanitizeDescription(r.comment),
      ownerReply: r.ownerReply ? sanitizeDescription(r.ownerReply) : null,
      repliedAt: r.repliedAt?.toISOString() ?? null,
      isHidden: r.isHidden,
      moderatedReason: r.moderatedReason,
      createdAt: r.createdAt.toISOString(),
      authorName: r.user.name,
    })),
  };
}

export async function replyToRestaurantReview(
  restaurantId: string,
  reviewId: string,
  rawInput: unknown,
) {
  const parsed = ReplyReviewSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ReviewServiceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Reply must be 2-500 characters.",
      400,
    );
  }

  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, restaurantId: true },
  });
  if (!review) {
    throw new ReviewServiceError("REVIEW_NOT_FOUND", "Review not found.", 404);
  }
  if (review.restaurantId !== restaurantId) {
    throw new ReviewServiceError(
      "FORBIDDEN_CROSS_RESTAURANT",
      "Cannot reply to another restaurant's review.",
      403,
    );
  }

  const cleanReply = sanitizeDescription(parsed.data.reply);
  const updated = await prisma.review.update({
    where: { id: reviewId },
    data: {
      ownerReply: cleanReply,
      repliedAt: new Date(),
    },
  });

  return {
    id: updated.id,
    ownerReply: updated.ownerReply,
    repliedAt: updated.repliedAt?.toISOString() ?? null,
  };
}

export async function moderateReviewAsAdmin(
  adminUserId: string,
  reviewId: string,
  rawInput: unknown,
) {
  const parsed = ModerateReviewSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ReviewServiceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid moderation input.",
      400,
    );
  }

  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, restaurantId: true, isHidden: true },
  });
  if (!review) {
    throw new ReviewServiceError("REVIEW_NOT_FOUND", "Review not found.", 404);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.review.update({
      where: { id: reviewId },
      data: {
        isHidden: parsed.data.isHidden,
        moderatedReason: parsed.data.reason,
      },
    });

    const stats = await tx.review.aggregate({
      where: {
        restaurantId: review.restaurantId,
        isHidden: false,
        user: { isDemo: false },
      },
      _avg: { rating: true },
      _count: { rating: true },
    });

    if (stats._count.rating > 0 && stats._avg.rating !== null) {
      await tx.restaurant.update({
        where: { id: review.restaurantId },
        data: { rating: Math.round(stats._avg.rating * 10) / 10 },
      });
    }

    await tx.adminAuditLog.create({
      data: {
        actorUserId: adminUserId,
        action: parsed.data.isHidden ? "REVIEW_HIDDEN" : "REVIEW_RESTORED",
        targetType: "Review",
        targetId: reviewId,
        reason: parsed.data.reason,
        metadata: { restaurantId: review.restaurantId },
      },
    });

    return updated;
  });
}
