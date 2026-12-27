import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "twiggy_token";

export function generateBearerToken(): string {
  return `tg_${crypto.randomBytes(24).toString("base64url")}`;
}

/**
 * Extracts the Bearer token from Authorization header, x-eval-token header,
 * or session cookie so eval tokens and web UI sessions share one auth path.
 */
export function extractTokenFromRequest(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }

  const altHeader = req.headers.get("x-eval-token");
  if (altHeader && altHeader.trim().length > 0) {
    return altHeader.trim();
  }

  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieToken && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

const TRANSIENT_PRISMA_CODES = new Set(["P1001", "P1002", "P1017", "P2024"]);

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" && TRANSIENT_PRISMA_CODES.has(code)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : "";
  return /Can't reach database server|Server has closed the connection|Connection timed out/i.test(
    msg,
  );
}

/**
 * Bounded retry (max 1 retry with short backoff) strictly for safe,
 * idempotent read-only DB operations (never writes or order placement).
 */
async function withReadOnlyDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientDbError(err)) throw err;
    await new Promise((r) => setTimeout(r, 350));
    return await fn();
  }
}

export async function getAuthenticatedUser(
  req: NextRequest,
): Promise<User | null> {
  const token = extractTokenFromRequest(req);
  if (!token) return null;

  const user = await withReadOnlyDbRetry(() =>
    prisma.user.findUnique({
      where: { token },
    }),
  );
  if (!user) return null;

  if (user.sessionExpiresAt && user.sessionExpiresAt.getTime() <= Date.now()) {
    return null;
  }

  return user;
}

export async function requireAuthenticatedUser(
  req: NextRequest,
): Promise<{ user: User } | { response: NextResponse }> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return {
      response: NextResponse.json(
        {
          error: "UNAUTHORIZED",
          message:
            "Missing or invalid Bearer token. Authenticate via POST /api/eval/token or POST /api/profile.",
        },
        { status: 401 },
      ),
    };
  }
  return { user };
}

export function serializeUserProfile(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    budget: user.budget,
    lat: user.lat,
    lng: user.lng,
    fitnessGoal: user.fitnessGoal,
    isGuest: user.isGuest,
    isDemo: user.isDemo,
    createdAt: user.createdAt.toISOString(),
  };
}
