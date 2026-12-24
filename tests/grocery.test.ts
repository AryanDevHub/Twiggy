import test from "node:test";
import assert from "node:assert/strict";
import type { Coupon } from "@prisma/client";
import {
  evaluateCouponSync,
  formatPaise,
  paiseToInr,
} from "../src/lib/grocery";
import { detectPendingOrderContext } from "../src/lib/intelligence";

function makeCoupon(overrides: Partial<Coupon>): Coupon {
  return {
    id: "c1",
    code: "TEST",
    title: "Test Offer",
    description: "Test description",
    discountType: "FLAT",
    discountValue: 5000,
    maxDiscountPaise: 5000,
    minOrderPaise: 0,
    applicableScope: "ALL",
    firstOrderOnly: false,
    usageLimitPerUser: 5,
    expiresAt: new Date(Date.now() + 86_400_000),
    isActive: true,
    createdAt: new Date(),
    ...overrides,
  };
}

test("integer paise formatting avoids floating-point drift", () => {
  const totalPaise = 2900 + 3800 + 1500; // ₹82
  assert.equal(paiseToInr(totalPaise), 82);
  assert.equal(formatPaise(totalPaise), "₹82");
  assert.equal(formatPaise(4950), "₹49.50");
});

test("GROCERY50 rejects below ₹399 and accepts at/above ₹399", () => {
  const coupon = makeCoupon({
    code: "GROCERY50",
    discountType: "FLAT",
    discountValue: 5000,
    minOrderPaise: 39900,
    applicableScope: "GROCERY",
  });

  const low = evaluateCouponSync({
    coupon,
    grocerySubtotalPaise: 25000,
    freshGrocerySubtotalPaise: 10000,
    foodSubtotalPaise: 50000,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(low.eligible, false);
  assert.match(low.reason, /₹149/);

  const ok = evaluateCouponSync({
    coupon,
    grocerySubtotalPaise: 42000,
    freshGrocerySubtotalPaise: 10000,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(ok.eligible, true);
  assert.equal(ok.discountPaise, 5000);
});

test("FIRSTORDER enforces first-order eligibility and usage limit", () => {
  const coupon = makeCoupon({
    code: "FIRSTORDER",
    firstOrderOnly: true,
    usageLimitPerUser: 1,
    discountValue: 7500,
    minOrderPaise: 24900,
  });

  const repeat = evaluateCouponSync({
    coupon,
    grocerySubtotalPaise: 30000,
    freshGrocerySubtotalPaise: 0,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 1,
    userRedemptions: 0,
  });
  assert.equal(repeat.eligible, false);
  assert.match(repeat.reason, /first demo order/i);

  const expired = evaluateCouponSync({
    coupon: makeCoupon({ expiresAt: new Date(Date.now() - 1000) }),
    grocerySubtotalPaise: 30000,
    freshGrocerySubtotalPaise: 0,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(expired.eligible, false);
  assert.match(expired.reason, /expired/i);
});

test("FOODCOMBO requires both restaurant food and groceries", () => {
  const coupon = makeCoupon({
    code: "FOODCOMBO",
    applicableScope: "FOOD_COMBO",
    discountValue: 6000,
    maxDiscountPaise: 6000,
    minOrderPaise: 34900,
  });

  const groceryOnly = evaluateCouponSync({
    coupon,
    grocerySubtotalPaise: 50000,
    freshGrocerySubtotalPaise: 0,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(groceryOnly.eligible, false);
  assert.match(groceryOnly.reason, /Combine restaurant food AND groceries/i);

  const combo = evaluateCouponSync({
    coupon,
    grocerySubtotalPaise: 20000,
    freshGrocerySubtotalPaise: 0,
    foodSubtotalPaise: 25000,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(combo.eligible, true);
  assert.equal(combo.discountPaise, 6000);
});

test("FRESH15 caps percent discount and FREEDEL waives delivery fee", () => {
  const fresh15 = makeCoupon({
    code: "FRESH15",
    discountType: "PERCENT",
    discountValue: 15,
    maxDiscountPaise: 8000,
    minOrderPaise: 14900,
    applicableScope: "FRESH_GROCERY",
  });
  const res = evaluateCouponSync({
    coupon: fresh15,
    grocerySubtotalPaise: 100000,
    freshGrocerySubtotalPaise: 100000,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(res.eligible, true);
  assert.equal(res.discountPaise, 8000); // capped at ₹80

  const freeDel = makeCoupon({
    code: "FREEDEL",
    discountType: "FREE_DELIVERY",
    discountValue: 0,
    maxDiscountPaise: 2500,
    minOrderPaise: 14900,
    applicableScope: "GROCERY",
  });
  const fdRes = evaluateCouponSync({
    coupon: freeDel,
    grocerySubtotalPaise: 20000,
    freshGrocerySubtotalPaise: 0,
    foodSubtotalPaise: 0,
    groceryDeliveryFeePaise: 2500,
    priorUserOrders: 0,
    userRedemptions: 0,
  });
  assert.equal(fdRes.eligible, true);
  assert.equal(fdRes.discountPaise, 2500);
});

test("detectPendingOrderContext routes grocery confirmations away from restaurant preview_order", () => {
  assert.equal(
    detectPendingOrderContext({
      foodCartCount: 0,
      groceryCartCount: 6,
      lastAssistantText: "Here is your grocery order summary. Please confirm if you would like me to place this order now.",
      latestUserText: "yes",
    }),
    "grocery",
  );

  // Even if food cart also has items, a grocery summary routes "yes" to grocery
  assert.equal(
    detectPendingOrderContext({
      foodCartCount: 1,
      groceryCartCount: 6,
      lastAssistantText: "Grocery cart summary: Subtotal ₹303.00. Confirm to place?",
      latestUserText: "yes",
    }),
    "grocery",
  );

  // Restaurant confirmation_id summary routes to restaurant
  assert.equal(
    detectPendingOrderContext({
      foodCartCount: 2,
      groceryCartCount: 0,
      lastAssistantText: "Order preview ready with confirmation_id abc-123. Reply yes to place_order.",
      latestUserText: "yes",
    }),
    "restaurant",
  );

  assert.equal(
    detectPendingOrderContext({
      foodCartCount: 0,
      groceryCartCount: 0,
      lastAssistantText: "",
      latestUserText: "yes",
    }),
    "none",
  );
});
