import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRateLimitWindow } from "../src/lib/partner-auth";
import {
  buildLoginRateLimitKeys,
  buildSignupRateLimitKeys,
  buildVisionRateLimitKey,
  enforceRateLimitChecks,
  rateLimitExceededResponse,
} from "../src/lib/rate-limit";

test("rate-limit keys hash sensitive identifiers and isolate login, signup, and vision scopes", () => {
  const email = "Alice.Diner@example.com";
  const ip = "203.0.113.42";

  const loginKeys = buildLoginRateLimitKeys(ip, email);
  const signupKeys = buildSignupRateLimitKeys(ip, email);
  const visionKey = buildVisionRateLimitKey("user_123", ip);

  assert.ok(loginKeys.ipKey.startsWith("auth:login:ip:"));
  assert.ok(loginKeys.accountKey.startsWith("auth:login:acct:"));
  assert.ok(signupKeys.ipKey.startsWith("auth:signup:ip:"));
  assert.ok(signupKeys.accountKey.startsWith("auth:signup:acct:"));
  assert.ok(visionKey.startsWith("vision:user:"));

  for (const key of [
    loginKeys.ipKey,
    loginKeys.accountKey,
    signupKeys.ipKey,
    signupKeys.accountKey,
    visionKey,
  ]) {
    assert.equal(key.includes("alice"), false);
    assert.equal(key.includes("203.0.113.42"), false);
    assert.equal(key.includes("user_123"), false);
  }

  assert.notEqual(loginKeys.accountKey, signupKeys.accountKey);
  assert.notEqual(loginKeys.ipKey, signupKeys.ipKey);
});

test("enforceRateLimitChecks blocks on either IP or account limit, resets on expiry, and handles concurrency", async () => {
  const store = new Map<string, { windowStart: Date; count: number; expiresAt: Date }>();
  let now = new Date("2026-12-27T00:00:00.000Z");

  const mockLimiter = async (key: string, maxRequests: number, windowMs: number) => {
    const decision = evaluateRateLimitWindow(store.get(key) ?? null, now, maxRequests, windowMs);
    if (decision.resetWindow) {
      store.set(key, {
        windowStart: now,
        count: 1,
        expiresAt: new Date(now.getTime() + windowMs),
      });
    } else if (decision.allowed) {
      const prev = store.get(key)!;
      store.set(key, {
        windowStart: prev.windowStart,
        count: decision.nextCount,
        expiresAt: new Date(now.getTime() + windowMs),
      });
    }
    return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
  };

  const keys = buildLoginRateLimitKeys("198.51.100.7", "judge@example.com");
  const checks = [
    { key: keys.ipKey, maxRequests: 15, windowMs: 60_000 },
    { key: keys.accountKey, maxRequests: 8, windowMs: 60_000 },
  ];

  // 10 concurrent login attempts against the same account should allow exactly 8
  const results = await Promise.all(
    Array.from({ length: 10 }, () => enforceRateLimitChecks(checks, mockLimiter)),
  );
  const allowedCount = results.filter((r) => r.allowed).length;
  const blockedCount = results.filter((r) => !r.allowed).length;
  assert.equal(allowedCount, 8);
  assert.equal(blockedCount, 2);

  // Advance clock past windowMs -> resets cleanly
  now = new Date(now.getTime() + 61_000);
  const afterExpiry = await enforceRateLimitChecks(checks, mockLimiter);
  assert.equal(afterExpiry.allowed, true);
});

test("rateLimitExceededResponse returns HTTP 429 with Retry-After and generic error body", async () => {
  const res = rateLimitExceededResponse(42, "Too many sign-in attempts.");
  assert.equal(res.status, 429);
  assert.equal(res.headers.get("Retry-After"), "42");
  const json = await res.json();
  assert.equal(json.error, "RATE_LIMITED");
  assert.equal(json.retryAfterSec, 42);
});
