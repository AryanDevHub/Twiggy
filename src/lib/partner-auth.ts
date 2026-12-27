import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { Prisma, User } from "@prisma/client";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const DEMO_TEMPLATE_RESTAURANT_ID = "R_DEMO_TEMPLATE";
export const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export type PartnerMemberRole = "OWNER" | "MANAGER" | "STAFF";

export interface PartnerAccessDecision {
  allowed: boolean;
  status: 200 | 401 | 403 | 404;
  code?: string;
  reason?: string;
  role?: PartnerMemberRole;
}

export interface DemoWriteBoundaryInput {
  userIsDemo: boolean;
  userId: string;
  targetRestaurantIsDemo: boolean;
  targetDemoOwnerUserId?: string | null;
}

/**
 * Pure authorization & demo-isolation evaluator (testable offline without DB).
 * Enforces:
 * 1) Membership in RestaurantMember as single source of truth.
 * 2) Strict demo-to-production boundary (demo users CANNOT mutate prod restaurants;
 *    prod users CANNOT access another session's demo sandbox).
 */
export function evaluatePartnerAccess(input: {
  user: { id: string; isDemo: boolean } | null;
  membership: { role: PartnerMemberRole; isActive: boolean } | null;
  restaurant: {
    id: string;
    isDemo: boolean;
    isDemoTemplate?: boolean;
  } | null;
  allowedRoles: PartnerMemberRole[];
  isMutation?: boolean;
}): PartnerAccessDecision {
  if (!input.user) {
    return {
      allowed: false,
      status: 401,
      code: "UNAUTHORIZED",
      reason: "Authentication required.",
    };
  }
  if (!input.restaurant) {
    return {
      allowed: false,
      status: 404,
      code: "RESTAURANT_NOT_FOUND",
      reason: "Restaurant not found.",
    };
  }
  if (input.restaurant.isDemoTemplate && input.isMutation) {
    return {
      allowed: false,
      status: 403,
      code: "DEMO_TEMPLATE_IMMUTABLE",
      reason: "Shared demo template cannot be mutated.",
    };
  }
  if (input.user.isDemo && !input.restaurant.isDemo) {
    return {
      allowed: false,
      status: 403,
      code: "DEMO_PRODUCTION_ISOLATION",
      reason: "Demo accounts cannot access or modify production restaurants.",
    };
  }
  if (!input.user.isDemo && input.restaurant.isDemo) {
    return {
      allowed: false,
      status: 403,
      code: "DEMO_SESSION_ISOLATION",
      reason: "Production accounts cannot access isolated demo sandboxes.",
    };
  }
  if (!input.membership || !input.membership.isActive) {
    return {
      allowed: false,
      status: 403,
      code: "FORBIDDEN_NOT_MEMBER",
      reason: "You do not have active membership for this restaurant.",
    };
  }
  if (!input.allowedRoles.includes(input.membership.role)) {
    return {
      allowed: false,
      status: 403,
      code: "FORBIDDEN_INSUFFICIENT_ROLE",
      reason: `Role ${input.membership.role} is not permitted for this operation.`,
    };
  }

  return {
    allowed: true,
    status: 200,
    role: input.membership.role,
  };
}

/**
 * Pure demo write-boundary check for concurrent session isolation.
 */
export function canMutateDemoResource(input: DemoWriteBoundaryInput): boolean {
  if (!input.userIsDemo && !input.targetRestaurantIsDemo) return true;
  if (input.userIsDemo !== input.targetRestaurantIsDemo) return false;
  return input.targetDemoOwnerUserId === input.userId;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec: number;
  nextCount: number;
  resetWindow: boolean;
}

/**
 * Pure sliding/fixed window evaluator for DB-backed multi-instance rate limiting.
 */
export function evaluateRateLimitWindow(
  bucket: { windowStart: Date; count: number } | null,
  now: Date,
  maxRequests = 12,
  windowMs = 60_000,
): RateLimitDecision {
  const nowMs = now.getTime();
  if (!bucket || nowMs - bucket.windowStart.getTime() >= windowMs) {
    return { allowed: true, retryAfterSec: 0, nextCount: 1, resetWindow: true };
  }
  if (bucket.count >= maxRequests) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (nowMs - bucket.windowStart.getTime())) / 1000),
    );
    return {
      allowed: false,
      retryAfterSec,
      nextCount: bucket.count,
      resetWindow: false,
    };
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    nextCount: bucket.count + 1,
    resetWindow: false,
  };
}

/**
 * Shared PostgreSQL-backed atomic rate limiter (safe across serverless instances).
 * Uses a single atomic INSERT ... ON CONFLICT DO UPDATE ... RETURNING statement so
 * PostgreSQL serializes concurrent callers at the row level in 1 round-trip without
 * interactive-transaction timeout (P2028) under contention.
 */
export async function checkDemoRateLimitDb(
  clientKey: string,
  maxRequests = 12,
  windowMs = 60_000,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = new Date();
  const windowCutoff = new Date(now.getTime() - windowMs);
  const expiresAt = new Date(now.getTime() + windowMs);
  const cap = maxRequests + 1;

  const rows = await prisma.$queryRaw<Array<{ windowStart: Date; count: number }>>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count", "expiresAt")
    VALUES (${clientKey}, ${now}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE
    SET
      "windowStart" = CASE
        WHEN "RateLimitBucket"."windowStart" <= ${windowCutoff} THEN ${now}
        ELSE "RateLimitBucket"."windowStart"
      END,
      "count" = CASE
        WHEN "RateLimitBucket"."windowStart" <= ${windowCutoff} THEN 1
        ELSE LEAST("RateLimitBucket"."count" + 1, ${cap})
      END,
      "expiresAt" = CASE
        WHEN "RateLimitBucket"."windowStart" <= ${windowCutoff} THEN ${expiresAt}
        WHEN "RateLimitBucket"."count" < ${maxRequests} THEN ${expiresAt}
        ELSE "RateLimitBucket"."expiresAt"
      END
    RETURNING "windowStart", "count"
  `;

  const row = rows[0];
  if (!row) {
    return { allowed: false, retryAfterSec: 1 };
  }
  if (row.count <= maxRequests) {
    return { allowed: true, retryAfterSec: 0 };
  }

  const retryAfterSec = Math.max(
    1,
    Math.ceil((windowMs - (now.getTime() - row.windowStart.getTime())) / 1000),
  );
  return { allowed: false, retryAfterSec };
}

/**
 * Pure optimistic-concurrency guard for DemoPartnerSession JSON mutations.
 * Enforces ownership, expiry, and version match to prevent lost updates.
 */
export function applyOptimisticSessionMutation<TState>(
  current: { userId: string; version: number; expiresAt: Date; state: TState },
  actorUserId: string,
  expectedVersion: number,
  mutator: (state: TState) => TState,
  now = new Date(),
):
  | { ok: true; nextVersion: number; nextState: TState }
  | {
      ok: false;
      code:
        | "DEMO_SESSION_ISOLATION"
        | "DEMO_SESSION_EXPIRED"
        | "DEMO_VERSION_CONFLICT";
      reason: string;
    } {
  if (current.userId !== actorUserId) {
    return {
      ok: false,
      code: "DEMO_SESSION_ISOLATION",
      reason: "Cannot mutate another user's demo session.",
    };
  }
  if (current.expiresAt.getTime() <= now.getTime()) {
    return {
      ok: false,
      code: "DEMO_SESSION_EXPIRED",
      reason: "Demo session has expired; start a new demo session.",
    };
  }
  if (current.version !== expectedVersion) {
    return {
      ok: false,
      code: "DEMO_VERSION_CONFLICT",
      reason: `Optimistic concurrency conflict: expected version ${expectedVersion}, actual ${current.version}.`,
    };
  }
  return {
    ok: true,
    nextVersion: current.version + 1,
    nextState: mutator(current.state),
  };
}

/**
 * Atomic DB update for DemoPartnerSession using optimistic version + expiry check.
 * Conflict contract for UI/API:
 * - DEMO_VERSION_CONFLICT -> HTTP 409 with currentVersion; client refetches latest state and retries.
 * - DEMO_SESSION_EXPIRED / DEMO_SESSION_NOT_FOUND -> HTTP 410; client starts a fresh demo session.
 */
export async function updateDemoSessionWithVersion(input: {
  userId: string;
  expectedVersion: number;
  customMeta?: Prisma.InputJsonValue;
  dishOverrides?: Prisma.InputJsonValue;
  ordersState?: Prisma.InputJsonValue;
  reviewsState?: Prisma.InputJsonValue;
  now?: Date;
}): Promise<
  | { updated: true; nextVersion: number }
  | {
      updated: false;
      code:
        | "DEMO_VERSION_CONFLICT"
        | "DEMO_SESSION_EXPIRED"
        | "DEMO_SESSION_NOT_FOUND";
      currentVersion?: number;
    }
> {
  const now = input.now ?? new Date();
  const result = await prisma.demoPartnerSession.updateMany({
    where: {
      userId: input.userId,
      version: input.expectedVersion,
      expiresAt: { gt: now },
    },
    data: {
      ...(input.customMeta !== undefined ? { customMeta: input.customMeta } : {}),
      ...(input.dishOverrides !== undefined ? { dishOverrides: input.dishOverrides } : {}),
      ...(input.ordersState !== undefined ? { ordersState: input.ordersState } : {}),
      ...(input.reviewsState !== undefined ? { reviewsState: input.reviewsState } : {}),
      version: { increment: 1 },
    },
  });

  if (result.count > 0) {
    return { updated: true, nextVersion: input.expectedVersion + 1 };
  }

  const latest = await prisma.demoPartnerSession.findUnique({
    where: { userId: input.userId },
    select: { version: true, expiresAt: true },
  });
  if (!latest) {
    return { updated: false, code: "DEMO_SESSION_NOT_FOUND" };
  }
  if (latest.expiresAt.getTime() <= now.getTime()) {
    return { updated: false, code: "DEMO_SESSION_EXPIRED" };
  }
  return {
    updated: false,
    code: "DEMO_VERSION_CONFLICT",
    currentVersion: latest.version,
  };
}

/**
 * Business-data integrity validator for customer restaurant reviews.
 */
export function validateReviewEligibility(input: {
  orderUserId: string;
  reviewUserId: string;
  orderRestaurantId: string;
  reviewRestaurantId: string;
  orderStatus: string;
  rating: number;
}): { valid: true } | { valid: false; code: string; reason: string } {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return {
      valid: false,
      code: "INVALID_REVIEW_RATING",
      reason: "Review rating must be an integer between 1 and 5.",
    };
  }
  if (input.orderUserId !== input.reviewUserId) {
    return {
      valid: false,
      code: "REVIEW_USER_MISMATCH",
      reason: "You can only review your own orders.",
    };
  }
  if (input.orderRestaurantId !== input.reviewRestaurantId) {
    return {
      valid: false,
      code: "REVIEW_RESTAURANT_MISMATCH",
      reason: "Review restaurant does not match the referenced order.",
    };
  }
  if (input.orderStatus !== "DELIVERED") {
    return {
      valid: false,
      code: "ORDER_NOT_DELIVERED",
      reason: "Only DELIVERED orders can be reviewed.",
    };
  }
  return { valid: true };
}

/**
 * Resolves and verifies RestaurantMember from the server session only.
 * Never trusts client-supplied role, restaurantId, or isDemo claims.
 */
export async function requireRestaurantMember(
  req: NextRequest,
  restaurantId: string,
  allowedRoles: PartnerMemberRole[] = ["OWNER", "MANAGER", "STAFF"],
  opts?: { isMutation?: boolean },
): Promise<
  | { user: User; role: PartnerMemberRole }
  | { response: NextResponse }
> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "UNAUTHORIZED", message: "Authentication required." },
        { status: 401 },
      ),
    };
  }

  const [restaurant, membership] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, isDemo: true, isDemoTemplate: true },
    }),
    prisma.restaurantMember.findUnique({
      where: { userId_restaurantId: { userId: user.id, restaurantId } },
      select: { role: true, isActive: true },
    }),
  ]);

  const decision = evaluatePartnerAccess({
    user: { id: user.id, isDemo: user.isDemo },
    membership,
    restaurant,
    allowedRoles,
    isMutation: opts?.isMutation,
  });

  if (!decision.allowed || !decision.role) {
    return {
      response: NextResponse.json(
        { error: decision.code, message: decision.reason },
        { status: decision.status },
      ),
    };
  }

  return { user, role: decision.role };
}

export async function requirePlatformAdmin(
  req: NextRequest,
): Promise<{ user: User } | { response: NextResponse }> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "UNAUTHORIZED", message: "Authentication required." },
        { status: 401 },
      ),
    };
  }
  if (!user.platformRoles.includes("PLATFORM_ADMIN")) {
    return {
      response: NextResponse.json(
        { error: "FORBIDDEN", message: "Platform admin privileges required." },
        { status: 403 },
      ),
    };
  }
  return { user };
}

/**
 * Purges expired demo sessions and expired guest/demo users to prevent unbounded DB growth.
 */
export async function cleanupExpiredDemoSessions(now = new Date()): Promise<{
  deletedSessions: number;
  deletedUsers: number;
}> {
  const [sessions, users, buckets] = await prisma.$transaction([
    prisma.demoPartnerSession.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.user.deleteMany({
      where: {
        isDemo: true,
        isGuest: true,
        sessionExpiresAt: { lt: now },
        orders: { none: {} },
      },
    }),
    prisma.rateLimitBucket.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
  ]);
  return {
    deletedSessions: sessions.count,
    deletedUsers: users.count + buckets.count,
  };
}
