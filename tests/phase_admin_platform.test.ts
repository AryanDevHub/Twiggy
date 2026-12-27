import assert from "node:assert/strict";
import test from "node:test";
import {
  CommissionUpdateSchema,
  CreateDisputeSchema,
  ResolveDisputeSchema,
  RestaurantSuspensionSchema,
  sanitizeAuditMetadata,
} from "../src/lib/admin-platform";
import {
  buildFinancialAdjustmentEntry,
  computeOrderFinancialSnapshot,
  validateAdjustmentWithinBounds,
} from "../src/lib/partner-ledger";

test("sanitizeAuditMetadata strips sensitive keys and preserves safe audit fields", () => {
  const clean = sanitizeAuditMetadata({
    previousBps: 1800,
    newBps: 1500,
    password: "secret",
    token: "tok_123",
    apiKey: "AIza_fake",
    authorization: "Bearer x",
    cookie: "sid=1",
  });
  assert.deepEqual(clean, { previousBps: 1800, newBps: 1500 });
});

test("admin schemas validate commission bps bounds, suspension reason, and dispute resolution", () => {
  assert.equal(
    CommissionUpdateSchema.safeParse({
      commissionBps: 6000,
      reason: "Too high commission",
    }).success,
    false,
  );
  assert.equal(
    CommissionUpdateSchema.safeParse({
      commissionBps: 1500,
      reason: "Tiered partner agreement",
    }).success,
    true,
  );
  assert.equal(
    RestaurantSuspensionSchema.safeParse({
      restaurantId: "R001",
      isSuspended: true,
      reason: "ok",
    }).success,
    false,
  );
  assert.equal(
    CreateDisputeSchema.safeParse({
      orderId: "ord_1",
      reason: "Missing items from order",
    }).success,
    true,
  );
  assert.equal(
    ResolveDisputeSchema.safeParse({
      status: "RESOLVED_REFUND",
      resolutionNotes: "Issued partial refund for missing item",
      adjustmentType: "REFUND",
      amountPaise: 12000,
    }).success,
    true,
  );
});

test("dispute refund adjustment respects immutable snapshot refundable bounds", () => {
  const snap = computeOrderFinancialSnapshot({
    grossFoodPaise: 50000,
    restaurantDiscountPaise: 5000,
    taxPaise: 2250,
    commissionBps: 1800,
  });

  const overRefund = validateAdjustmentWithinBounds(
    { type: "REFUND", magnitudePaise: 46000 },
    snap,
    [],
  );
  assert.equal(overRefund.valid, false);

  const validRefund = validateAdjustmentWithinBounds(
    { type: "REFUND", magnitudePaise: 45000 },
    snap,
    [],
  );
  assert.equal(validRefund.valid, true);

  const entry = buildFinancialAdjustmentEntry({
    type: "REFUND",
    magnitudePaise: 15000,
  });
  assert.equal(entry.amountPaise, -15000n);
});
