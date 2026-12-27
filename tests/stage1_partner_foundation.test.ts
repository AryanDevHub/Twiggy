import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  applyOptimisticSessionMutation,
  canMutateDemoResource,
  evaluatePartnerAccess,
  evaluateRateLimitWindow,
  validateReviewEligibility,
} from "../src/lib/partner-auth";
import {
  buildFinancialAdjustmentEntry,
  buildSettlementAllocationPlan,
  computeOrderFinancialSnapshot,
  serializePartnerLedgerSummary,
  summarizePartnerLedger,
  validateAdjustmentWithinBounds,
} from "../src/lib/partner-ledger";
import {
  canTransitionPartnerOrder,
  computeEffectiveOrderStatus,
  normalizeToPartnerLifecycleLabel,
} from "../src/lib/partner-lifecycle";

test("role enforcement & IDOR: blocks non-members, insufficient roles, and cross-tenant access", () => {
  const unauth = evaluatePartnerAccess({
    user: null,
    membership: null,
    restaurant: { id: "R001", isDemo: false },
    allowedRoles: ["OWNER"],
  });
  assert.equal(unauth.allowed, false);
  assert.equal(unauth.status, 401);

  const nonMember = evaluatePartnerAccess({
    user: { id: "u_attacker", isDemo: false },
    membership: null,
    restaurant: { id: "R001", isDemo: false },
    allowedRoles: ["OWNER", "MANAGER", "STAFF"],
  });
  assert.equal(nonMember.allowed, false);
  assert.equal(nonMember.status, 403);
  assert.equal(nonMember.code, "FORBIDDEN_NOT_MEMBER");

  const staffBlockedFromFinance = evaluatePartnerAccess({
    user: { id: "u_staff", isDemo: false },
    membership: { role: "STAFF", isActive: true },
    restaurant: { id: "R001", isDemo: false },
    allowedRoles: ["OWNER", "MANAGER"],
  });
  assert.equal(staffBlockedFromFinance.allowed, false);
  assert.equal(staffBlockedFromFinance.code, "FORBIDDEN_INSUFFICIENT_ROLE");

  const ownerAllowed = evaluatePartnerAccess({
    user: { id: "u_owner", isDemo: false },
    membership: { role: "OWNER", isActive: true },
    restaurant: { id: "R001", isDemo: false },
    allowedRoles: ["OWNER"],
  });
  assert.equal(ownerAllowed.allowed, true);
});

test("demo-to-production & concurrent demo isolation: blocks cross-boundary & cross-session mutations", () => {
  const demoToProd = evaluatePartnerAccess({
    user: { id: "u_demo_1", isDemo: true },
    membership: { role: "OWNER", isActive: true },
    restaurant: { id: "R001", isDemo: false },
    allowedRoles: ["OWNER"],
  });
  assert.equal(demoToProd.allowed, false);
  assert.equal(demoToProd.code, "DEMO_PRODUCTION_ISOLATION");

  const templateMutation = evaluatePartnerAccess({
    user: { id: "u_demo_1", isDemo: true },
    membership: { role: "OWNER", isActive: true },
    restaurant: { id: "R_DEMO_TEMPLATE", isDemo: true, isDemoTemplate: true },
    allowedRoles: ["OWNER"],
    isMutation: true,
  });
  assert.equal(templateMutation.allowed, false);
  assert.equal(templateMutation.code, "DEMO_TEMPLATE_IMMUTABLE");

  // Concurrent Judge A vs Judge B session isolation
  assert.equal(
    canMutateDemoResource({
      userIsDemo: true,
      userId: "judge_session_a",
      targetRestaurantIsDemo: true,
      targetDemoOwnerUserId: "judge_session_a",
    }),
    true,
  );
  assert.equal(
    canMutateDemoResource({
      userIsDemo: true,
      userId: "judge_session_a",
      targetRestaurantIsDemo: true,
      targetDemoOwnerUserId: "judge_session_b",
    }),
    false,
  );
});

test("DB-backed rate limit window logic bounds rapid session creation requests", () => {
  const now = new Date("2026-12-26T10:00:00Z");
  const first = evaluateRateLimitWindow(null, now, 5, 60_000);
  assert.equal(first.allowed, true);
  assert.equal(first.nextCount, 1);
  assert.equal(first.resetWindow, true);

  const fifth = evaluateRateLimitWindow(
    { windowStart: new Date("2026-12-26T09:59:30Z"), count: 4 },
    now,
    5,
    60_000,
  );
  assert.equal(fifth.allowed, true);
  assert.equal(fifth.nextCount, 5);

  const blocked = evaluateRateLimitWindow(
    { windowStart: new Date("2026-12-26T09:59:30Z"), count: 5 },
    now,
    5,
    60_000,
  );
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSec, 30);

  // Window reset after expiry
  const resetAfterExpiry = evaluateRateLimitWindow(
    { windowStart: new Date("2026-12-26T09:58:59Z"), count: 5 },
    now,
    5,
    60_000,
  );
  assert.equal(resetAfterExpiry.allowed, true);
  assert.equal(resetAfterExpiry.resetWindow, true);
});

test("concurrent rate limiter simulation with row-lock semantics never exceeds maxRequests", async () => {
  const now = new Date("2026-12-26T10:00:00Z");
  let bucket: { windowStart: Date; count: number } | null = null;
  let lockChain = Promise.resolve();

  // Mirrors PostgreSQL SELECT ... FOR UPDATE serialization on a single bucket key
  const checkWithRowLock = () => {
    const run = lockChain.then(async () => {
      await new Promise((r) => setTimeout(r, 1));
      const decision = evaluateRateLimitWindow(bucket, now, 5, 60_000);
      if (decision.allowed) {
        bucket = decision.resetWindow
          ? { windowStart: now, count: 1 }
          : { windowStart: bucket!.windowStart, count: decision.nextCount };
      }
      return decision.allowed;
    });
    lockChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const results = await Promise.all(
    Array.from({ length: 12 }, () => checkWithRowLock()),
  );
  const allowedCount = results.filter(Boolean).length;
  const blockedCount = results.filter((x) => !x).length;
  assert.equal(allowedCount, 5);
  assert.equal(blockedCount, 7);
});

test("optimistic concurrency prevents simultaneous same-session JSON overwrites, cross-session writes, and expired mutations", () => {
  const now = new Date("2026-12-26T10:00:00Z");
  const session = {
    userId: "judge_a",
    version: 1,
    expiresAt: new Date("2026-12-26T12:00:00Z"),
    state: { orders: ["O1"] },
  };

  // Request 1 succeeds with version 1 -> advances to version 2
  const req1 = applyOptimisticSessionMutation(
    session,
    "judge_a",
    1,
    (s) => ({ orders: [...s.orders, "O2"] }),
    now,
  );
  assert.equal(req1.ok, true);
  if (req1.ok) {
    assert.equal(req1.nextVersion, 2);
    assert.deepEqual(req1.nextState, { orders: ["O1", "O2"] });
    session.version = req1.nextVersion;
    session.state = req1.nextState;
  }

  // Concurrent Request 2 still holds stale expectedVersion=1 -> rejected cleanly
  const req2Stale = applyOptimisticSessionMutation(
    session,
    "judge_a",
    1,
    (s) => ({ orders: [...s.orders, "O3"] }),
    now,
  );
  assert.equal(req2Stale.ok, false);
  if (!req2Stale.ok) {
    assert.equal(req2Stale.code, "DEMO_VERSION_CONFLICT");
  }

  // Cross-session mutation by Judge B -> rejected
  const crossUser = applyOptimisticSessionMutation(
    session,
    "judge_b",
    2,
    (s) => ({ orders: [...s.orders, "HACK"] }),
    now,
  );
  assert.equal(crossUser.ok, false);
  if (!crossUser.ok) {
    assert.equal(crossUser.code, "DEMO_SESSION_ISOLATION");
  }

  // Expired session mutation -> rejected
  const expired = applyOptimisticSessionMutation(
    { ...session, expiresAt: new Date("2026-12-26T09:59:59Z") },
    "judge_a",
    2,
    (s) => ({ orders: [...s.orders, "O4"] }),
    now,
  );
  assert.equal(expired.ok, false);
  if (!expired.ok) {
    assert.equal(expired.code, "DEMO_SESSION_EXPIRED");
  }
});

test("business-data integrity: review validation enforces 1-5 integer, DELIVERED status, and user/restaurant match", () => {
  assert.equal(
    validateReviewEligibility({
      orderUserId: "u1",
      reviewUserId: "u1",
      orderRestaurantId: "R001",
      reviewRestaurantId: "R001",
      orderStatus: "DELIVERED",
      rating: 5,
    }).valid,
    true,
  );

  const nonDelivered = validateReviewEligibility({
    orderUserId: "u1",
    reviewUserId: "u1",
    orderRestaurantId: "R001",
    reviewRestaurantId: "R001",
    orderStatus: "PREPARING",
    rating: 5,
  });
  assert.equal(nonDelivered.valid, false);
  if (!nonDelivered.valid) assert.equal(nonDelivered.code, "ORDER_NOT_DELIVERED");

  const wrongUser = validateReviewEligibility({
    orderUserId: "u1",
    reviewUserId: "u2",
    orderRestaurantId: "R001",
    reviewRestaurantId: "R001",
    orderStatus: "DELIVERED",
    rating: 4,
  });
  assert.equal(wrongUser.valid, false);
  if (!wrongUser.valid) assert.equal(wrongUser.code, "REVIEW_USER_MISMATCH");

  const badRating = validateReviewEligibility({
    orderUserId: "u1",
    reviewUserId: "u1",
    orderRestaurantId: "R001",
    reviewRestaurantId: "R001",
    orderStatus: "DELIVERED",
    rating: 6,
  });
  assert.equal(badRating.valid, false);
  if (!badRating.valid) assert.equal(badRating.code, "INVALID_REVIEW_RATING");
});

test("financial ledger uses overflow-safe BigInt paise, reconciles totals, and prevents duplicate settlement allocation", () => {
  const snap1 = computeOrderFinancialSnapshot({
    grossFoodPaise: 100000n, // ₹1,000
    restaurantDiscountPaise: 10000n, // ₹100 restaurant-funded
    platformDiscountPaise: 5000n, // ₹50 platform-funded (must NOT reduce restaurant earnings)
    taxPaise: 4500n, // ₹45 pass-through GST
    commissionBps: 1800, // 18%
  });

  // Commission base = 100000 - 10000 = 90000; 18% = 16200; net = 73800
  assert.equal(snap1.commissionPaise, 16200n);
  assert.equal(snap1.netPayablePaise, 73800n);

  // Large cumulative order > 32-bit Int max (₹3 crore = 3,000,000,000 paise)
  const snapLarge = computeOrderFinancialSnapshot({
    grossFoodPaise: 3_000_000_000n,
    commissionBps: 1800,
  });
  assert.equal(snapLarge.commissionPaise, 540_000_000n);
  assert.equal(snapLarge.netPayablePaise, 2_460_000_000n);

  const refund = buildFinancialAdjustmentEntry({
    type: "REFUND",
    magnitudePaise: 20000n,
    taxMagnitudePaise: 1000n,
  });
  const commReversal = buildFinancialAdjustmentEntry({
    type: "COMMISSION_REVERSAL",
    magnitudePaise: 3600n,
    commissionMagnitudePaise: 3600n,
  });
  const penalty = buildFinancialAdjustmentEntry({
    type: "PENALTY",
    magnitudePaise: 1000n,
  });
  const goodwill = buildFinancialAdjustmentEntry({
    type: "GOODWILL_CREDIT",
    magnitudePaise: 500n,
  });

  const summary = summarizePartnerLedger(
    [snap1],
    [
      { type: "REFUND", ...refund },
      { type: "COMMISSION_REVERSAL", ...commReversal },
      { type: "PENALTY", ...penalty },
      { type: "GOODWILL_CREDIT", ...goodwill },
    ],
    [{ netPayoutPaise: 30000n, status: "PAID" }],
  );

  // Reconciliation: baseNet (73800) + adjustments (-20000 + 3600 - 1000 + 500 = -16900) = 56900
  assert.equal(summary.grossFoodSalesPaise, 100000n);
  assert.equal(summary.platformDiscountsPaise, 5000n);
  assert.equal(summary.taxLiabilityPaise, 3500n);
  assert.equal(summary.platformCommissionPaise, 12600n);
  assert.equal(summary.refundsPaise, 20000n);
  assert.equal(summary.penaltiesPaise, 1000n);
  assert.equal(summary.goodwillCreditsPaise, 500n);
  assert.equal(
    summary.netRestaurantEarningsPaise,
    summary.baseNetPayablePaise + summary.adjustmentsNetPaise,
  );
  assert.equal(
    summary.netRestaurantEarningsPaise,
    summary.paidSettlementsPaise + summary.pendingSettlementPaise,
  );
  assert.equal(summary.pendingSettlementPaise, 26900n);

  // Settlement allocation only selects unallocated (settlementId == null) entries
  const plan = buildSettlementAllocationPlan(
    [
      { id: "s1", settlementId: "set_old", ...snap1 },
      { id: "s2", settlementId: null, ...snap1 },
    ],
    [
      { id: "a1", settlementId: "set_old", type: "REFUND", ...refund },
      { id: "a2", settlementId: null, type: "GOODWILL_CREDIT", ...goodwill },
    ],
  );
  assert.deepEqual(plan.snapshotIds, ["s2"]);
  assert.deepEqual(plan.adjustmentIds, ["a2"]);
  assert.equal(plan.netPayoutPaise, 73800n + 500n);
});

test("order lifecycle protects partnerManaged orders from time simulator, handles clock skew, & preserves legacy mapping", () => {
  const baseNow = new Date("2026-06-01T12:00:00Z");

  // Negative clock skew (createdAt 5 mins "after" authoritativeNow) clamps to 0 -> PLACED
  assert.equal(
    computeEffectiveOrderStatus(
      new Date("2026-06-01T12:05:00Z"),
      "PLACED",
      false,
      baseNow,
    ),
    "PLACED",
  );

  // Exact simulator boundaries
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 59_000), "PLACED", false, baseNow),
    "PLACED",
  );
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 60_000), "PLACED", false, baseNow),
    "CONFIRMED",
  );
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 3 * 60_000), "PLACED", false, baseNow),
    "PREPARING",
  );
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 8 * 60_000), "PLACED", false, baseNow),
    "OUT_FOR_DELIVERY",
  );
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 15 * 60_000), "PLACED", false, baseNow),
    "DELIVERED",
  );

  // Partner-managed order NEVER overwritten by simulator even at +60 mins
  assert.equal(
    computeEffectiveOrderStatus(new Date(baseNow.getTime() - 60 * 60_000), "PREPARING", true, baseNow),
    "PREPARING",
  );

  assert.equal(canTransitionPartnerOrder("PLACED", "ACCEPTED"), true);
  assert.equal(canTransitionPartnerOrder("READY_FOR_PICKUP", "CANCELLED"), false);
  assert.equal(normalizeToPartnerLifecycleLabel("CONFIRMED"), "ACCEPTED");
  assert.equal(
    normalizeToPartnerLifecycleLabel("OUT_FOR_DELIVERY"),
    "HANDED_TO_RIDER",
  );
});

test("refund/commission bounds prevent over-refunds and serializePartnerLedgerSummary avoids BigInt JSON errors", () => {
  const snap = computeOrderFinancialSnapshot({
    grossFoodPaise: 50000n, // ₹500
    restaurantDiscountPaise: 5000n, // ₹50 -> refundable food = ₹450 (45000 paise)
    taxPaise: 2250n,
    commissionBps: 1800, // 18% of 45000 = 8100 paise
  });

  const firstPartialRefund = buildFinancialAdjustmentEntry({
    type: "REFUND",
    magnitudePaise: 30000n,
    taxMagnitudePaise: 1500n,
  });
  assert.equal(
    validateAdjustmentWithinBounds(
      { type: "REFUND", magnitudePaise: 30000n, taxMagnitudePaise: 1500n },
      snap,
      [],
    ).valid,
    true,
  );

  // Second partial refund of 20000 exceeds remaining 15000 refundable -> rejected
  const overRefund = validateAdjustmentWithinBounds(
    { type: "REFUND", magnitudePaise: 20000n, taxMagnitudePaise: 500n },
    snap,
    [{ type: "REFUND", ...firstPartialRefund }],
  );
  assert.equal(overRefund.valid, false);
  if (!overRefund.valid) assert.equal(overRefund.code, "REFUND_EXCEEDS_REFUNDABLE");

  // Tax reversal exceeding remaining tax (750) -> rejected
  const overTax = validateAdjustmentWithinBounds(
    { type: "REFUND", magnitudePaise: 10000n, taxMagnitudePaise: 1000n },
    snap,
    [{ type: "REFUND", ...firstPartialRefund }],
  );
  assert.equal(overTax.valid, false);
  if (!overTax.valid) assert.equal(overTax.code, "TAX_REVERSAL_EXCEEDS_TAX");

  // Commission reversal exceeding 8100 -> rejected
  const overComm = validateAdjustmentWithinBounds(
    {
      type: "COMMISSION_REVERSAL",
      magnitudePaise: 9000n,
      commissionMagnitudePaise: 9000n,
    },
    snap,
    [],
  );
  assert.equal(overComm.valid, false);
  if (!overComm.valid) {
    assert.equal(overComm.code, "COMMISSION_REVERSAL_EXCEEDS_COMMISSION");
  }

  // BigInt JSON serialization safety
  const summary = summarizePartnerLedger([snap], [{ type: "REFUND", ...firstPartialRefund }], []);
  const serialized = serializePartnerLedgerSummary(summary);
  const json = JSON.stringify(serialized);
  assert.ok(json.includes('"grossFoodSalesPaise":"50000"'));
});

test("referential integrity contract blocks cascading deletes on Order, Snapshot, Adjustment, and Settlement", () => {
  const schemaPath = path.resolve(process.cwd(), "prisma", "schema.prisma");
  const schema = fs.readFileSync(schemaPath, "utf8");

  assert.match(schema, /archivedAt\s+DateTime\?/);
  assert.match(
    schema,
    /model Order \{[\s\S]*?user\s+User\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Restrict\)[\s\S]*?restaurant\s+Restaurant\s+@relation\(fields: \[restaurantId\], references: \[id\], onDelete: Restrict\)/,
  );
  assert.match(
    schema,
    /model OrderFinancialSnapshot \{[\s\S]*?order\s+Order\s+@relation\(fields: \[orderId\], references: \[id\], onDelete: Restrict\)[\s\S]*?restaurant\s+Restaurant\s+@relation\(fields: \[restaurantId\], references: \[id\], onDelete: Restrict\)/,
  );
  assert.match(
    schema,
    /model FinancialAdjustment \{[\s\S]*?order\s+Order\s+@relation\(fields: \[orderId\], references: \[id\], onDelete: Restrict\)[\s\S]*?restaurant\s+Restaurant\s+@relation\(fields: \[restaurantId\], references: \[id\], onDelete: Restrict\)/,
  );
  assert.match(
    schema,
    /model Settlement \{[\s\S]*?restaurant\s+Restaurant\s+@relation\(fields: \[restaurantId\], references: \[id\], onDelete: Restrict\)/,
  );
});
