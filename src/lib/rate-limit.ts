import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkDemoRateLimitDb } from "@/lib/partner-auth";

export type RateLimitDecision = {
  allowed: boolean;
  retryAfterSec: number;
};

export type RateLimiterFn = (
  key: string,
  maxRequests: number,
  windowMs: number,
) => Promise<RateLimitDecision>;

export function hashRateLimitIdentifier(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 20);
}

export function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function buildLoginRateLimitKeys(ip: string, email: string): {
  ipKey: string;
  accountKey: string;
} {
  return {
    ipKey: `auth:login:ip:${hashRateLimitIdentifier(ip)}`,
    accountKey: `auth:login:acct:${hashRateLimitIdentifier(email)}`,
  };
}

export function buildSignupRateLimitKeys(ip: string, email: string): {
  ipKey: string;
  accountKey: string;
} {
  return {
    ipKey: `auth:signup:ip:${hashRateLimitIdentifier(ip)}`,
    accountKey: `auth:signup:acct:${hashRateLimitIdentifier(email)}`,
  };
}

export function buildVisionRateLimitKey(userId: string | null, ip: string): string {
  if (userId) {
    return `vision:user:${hashRateLimitIdentifier(userId)}`;
  }
  return `vision:ip:${hashRateLimitIdentifier(ip)}`;
}

export async function enforceRateLimitChecks(
  checks: Array<{ key: string; maxRequests: number; windowMs: number }>,
  limiter: RateLimiterFn = checkDemoRateLimitDb,
): Promise<RateLimitDecision> {
  for (const check of checks) {
    const result = await limiter(check.key, check.maxRequests, check.windowMs);
    if (!result.allowed) {
      return result;
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function rateLimitExceededResponse(
  retryAfterSec: number,
  message = "Too many requests. Please wait a moment before trying again.",
) {
  return NextResponse.json(
    {
      error: "RATE_LIMITED",
      message,
      retryAfterSec,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, retryAfterSec)),
      },
    },
  );
}
