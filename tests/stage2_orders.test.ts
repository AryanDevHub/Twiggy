import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTION_TARGET_STATUS,
  PartnerOrderActionSchema,
  canRoleViewOrderFinancials,
  computeSnapshotFromOrderRecord,
  serializePartnerOrder,
} from "../src/lib/partner-orders";
import { canTransitionPartnerOrder } from "../src/lib/partner-lifecycle";

test("partner order action validation: enforces mandatory rejection reason and valid actions", () => {
  assert.equal(PartnerOrderActionSchema.safeParse({ action: "ACCEPT" }).success, true);
  assert.equal(
    PartnerOrderActionSchema.safeParse({ action: "REJECT", reason: "" }).success,
    false,
  );
  assert.equal(
    PartnerOrderActionSchema.safeParse({
      action: "REJECT",
      reason: "Kitchen closed early",
    }).success,
    true,
  );
  assert.equal(
    PartnerOrderActionSchema.safeParse({ action: "MARK_PREPARING" }).success,
    true,
  );
  assert.equal(
    PartnerOrderActionSchema.safeParse({ action: "MARK_READY_FOR_PICKUP" }).success,
    true,
  );
  assert.equal(
    PartnerOrderActionSchema.safeParse({ action: "MARK_HANDED_TO_RIDER" }).success,
    true,
  );
  assert.equal(
    PartnerOrderActionSchema.safeParse({ action: "MARK_DELIVERED" }).success,
    true,
  );
});

test("partner lifecycle transitions: validates every allowed and disallowed transition", () => {
  assert.equal(canTransitionPartnerOrder("PLACED", ACTION_TARGET_STATUS.ACCEPT), true);
  assert.equal(canTransitionPartnerOrder("PLACED", ACTION_TARGET_STATUS.REJECT), true);
  assert.equal(canTransitionPartnerOrder("PLACED", "DELIVERED"), false);
  assert.equal(canTransitionPartnerOrder("ACCEPTED", "PREPARING"), true);
  assert.equal(canTransitionPartnerOrder("PREPARING", "READY_FOR_PICKUP"), true);
  assert.equal(canTransitionPartnerOrder("READY_FOR_PICKUP", "HANDED_TO_RIDER"), true);
  assert.equal(canTransitionPartnerOrder("READY_FOR_PICKUP", "CANCELLED"), false);
  assert.equal(canTransitionPartnerOrder("HANDED_TO_RIDER", "DELIVERED"), true);
  assert.equal(canTransitionPartnerOrder("DELIVERED", "CANCELLED"), false);
  assert.equal(canTransitionPartnerOrder("CANCELLED", "ACCEPTED"), false);
});

test("financial snapshot extraction: computes integer paise and rejects empty/corrupt orders", () => {
  const snap = computeSnapshotFromOrderRecord({
    items: [{ dishId: "D0001", name: "Paneer", unitPrice: 250, quantity: 2, lineTotal: 500 }],
    totalAmount: 555,
    commissionBps: 1800,
  });
  assert.equal(snap.grossFoodPaise, 50000n);
  assert.equal(snap.taxPaise, 2500n);
  assert.equal(snap.commissionPaise, 9000n);
  assert.equal(snap.netPayablePaise, 41000n);

  assert.throws(
    () =>
      computeSnapshotFromOrderRecord({
        items: [],
        totalAmount: 0,
        commissionBps: 1800,
      }),
    /no line items/,
  );

  assert.throws(
    () =>
      computeSnapshotFromOrderRecord({
        items: [{ dishId: "D0001", unitPrice: -10, quantity: 1, lineTotal: -10 }],
        totalAmount: 0,
        commissionBps: 1800,
      }),
    /invalid line item/,
  );
});

test("role-based financial visibility: STAFF cannot see financialSnapshot while OWNER/MANAGER can", () => {
  assert.equal(canRoleViewOrderFinancials("OWNER"), true);
  assert.equal(canRoleViewOrderFinancials("MANAGER"), true);
  assert.equal(canRoleViewOrderFinancials("STAFF"), false);

  const now = new Date("2026-06-01T12:00:00Z");
  const baseOrder = {
    id: "ord_1",
    restaurantId: "R001",
    status: "ACCEPTED" as const,
    partnerManaged: true,
    items: [{ dishId: "D0001", name: "Dosa", unitPrice: 100, quantity: 1, lineTotal: 100 }],
    totalAmount: 135,
    deliveryAddress: "Indiranagar",
    etaMinutes: 25,
    rejectionReason: null,
    acceptedAt: now,
    preparingAt: null,
    readyAt: null,
    handedOverAt: null,
    deliveredAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    financialSnapshot: {
      id: "snap_1",
      grossFoodPaise: 10000n,
      restaurantDiscountPaise: 0n,
      platformDiscountPaise: 0n,
      taxPaise: 500n,
      commissionBps: 1800,
      commissionPaise: 1800n,
      netPayablePaise: 8200n,
      settlementStatus: "PENDING",
      createdAt: now,
    },
  };

  const staffView = serializePartnerOrder(baseOrder, "STAFF");
  assert.equal(staffView.financialSnapshot, null);

  const ownerView = serializePartnerOrder(baseOrder, "OWNER");
  assert.ok(ownerView.financialSnapshot);
  assert.equal(ownerView.financialSnapshot?.netPayablePaise, "8200");
  assert.doesNotThrow(() => JSON.stringify(ownerView));
});
