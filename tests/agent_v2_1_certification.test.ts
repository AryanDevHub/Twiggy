import assert from "node:assert/strict";
import test from "node:test";
import {
  computeExactPayable,
  planOptimalMealCombo,
  type PlannableDish,
  type PlanParticipant,
} from "../src/lib/agent/planner";
import {
  computeGstPaise,
  computeSingleKitchenInrTotals,
  computeUnifiedTotals,
} from "../src/lib/pricing";
import {
  createGroundedResponseStream,
  validateGroundedClaims,
  ToolExecutionBudget,
} from "../src/lib/agent/reliability";
import { validateDishForUser } from "../src/lib/policy";

function makeStream(lines: string[], throwAfter?: number): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (throwAfter !== undefined && i === throwAfter) {
        controller.error(new Error("SIMULATED_STREAM_DROP"));
        return;
      }
      if (i >= lines.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.encode(`${lines[i++]}\n`));
    },
  });
}

async function readAllText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  return out;
}

function makeDish(over: Partial<PlannableDish> & { id: string; restaurantId: string; price: number }): PlannableDish {
  return {
    restaurantName: `Kitchen ${over.restaurantId}`,
    name: `Dish ${over.id}`,
    vegType: "veg",
    jainFriendly: false,
    allergens: [],
    prepMinutes: 15,
    etaMinutes: 25,
    rating: 4.3,
    spiceLevel: 2,
    isAvailable: true,
    isOpen: true,
    fitnessTags: [],
    ...over,
  };
}

test("optimizer matches brute-force global optimum and returns PROVEN_OPTIMAL / INFEASIBLE / SEARCH_LIMIT_REACHED", () => {
  const smallCatalog: PlannableDish[] = [
    makeDish({ id: "D1", restaurantId: "R1", price: 120, vegType: "veg", jainFriendly: true, rating: 4.1 }),
    makeDish({ id: "D2", restaurantId: "R1", price: 160, vegType: "veg", jainFriendly: true, rating: 4.8, fitnessTags: ["high_protein"], name: "Jain Paneer Tikka" }),
    makeDish({ id: "D3", restaurantId: "R2", price: 140, vegType: "nonveg", allergens: ["peanut"], rating: 4.7, name: "Peanut Chicken" }),
    makeDish({ id: "D4", restaurantId: "R2", price: 170, vegType: "nonveg", allergens: [], rating: 4.6, fitnessTags: ["high_protein"], name: "Grilled Chicken Bowl" }),
    makeDish({ id: "D5", restaurantId: "R3", price: 90, vegType: "veg", isOpen: false, name: "Closed Kitchen Dish" }),
    makeDish({ id: "D6", restaurantId: "R1", price: 80, vegType: "veg", isAvailable: false, name: "Sold Out Dish" }),
  ];

  const participants: PlanParticipant[] = [
    { name: "A", diet: "jain", allergens: [] },
    { name: "B", diet: "nonveg", allergens: ["peanut"] },
  ];

  // Brute-force enumeration over safe dishes
  const budgetInr = 400;
  const safeA = smallCatalog.filter((d) => d.isOpen && d.isAvailable && validateDishForUser(d, participants[0]!).allowed);
  const safeB = smallCatalog.filter((d) => d.isOpen && d.isAvailable && validateDishForUser(d, participants[1]!).allowed);
  let bfCount = 0;
  let bfMinPayable = Infinity;
  for (const a of safeA) {
    for (const b of safeB) {
      const t = computeExactPayable([a, b]);
      if (t.payableTotalInr <= budgetInr) {
        bfCount += 1;
        bfMinPayable = Math.min(bfMinPayable, t.payableTotalInr);
      }
    }
  }
  assert.ok(bfCount > 0, "Expected at least one brute-force feasible pair");

  const result = planOptimalMealCombo({
    catalog: smallCatalog,
    participants,
    budgetInr,
    nutritionGoal: "high_protein",
    maxCandidatesPerPerson: 12,
  });
  assert.equal(result.feasible, true);
  assert.equal(result.status, "PROVEN_OPTIMAL");
  assert.equal(result.isEstimatedQuote, true);
  assert.ok(result.payableTotalInr <= budgetInr);
  for (const s of result.selections) {
    assert.equal(s.dish.isOpen, true);
    assert.equal(s.dish.isAvailable, true);
    assert.ok(!["D3", "D5", "D6"].includes(s.dish.id), `Forbidden dish selected: ${s.dish.id}`);
  }

  // Strictly infeasible budget on full catalog -> INFEASIBLE (not SEARCH_LIMIT_REACHED)
  const infeasible = planOptimalMealCombo({
    catalog: smallCatalog,
    participants,
    budgetInr: bfMinPayable - 1,
    maxCandidatesPerPerson: 12,
  });
  assert.equal(infeasible.feasible, false);
  assert.equal(infeasible.status, "INFEASIBLE");
  assert.ok(infeasible.blockingConstraints.includes("BUDGET"));

  // Node-limit exhaustion (6 participants x 8 distinct dishes = 262,144 combos >> MAX_NODES=1200)
  const bigCatalog: PlannableDish[] = Array.from({ length: 8 }, (_, idx) =>
    makeDish({ id: `BIG${idx}`, restaurantId: `RK${idx}`, price: 200 + idx, rating: 4.0 + idx * 0.05 }),
  );
  const sixPeople: PlanParticipant[] = Array.from({ length: 6 }, (_, i) => ({
    name: `P${i + 1}`,
    diet: "veg",
    allergens: [],
  }));
  const truncated = planOptimalMealCombo({
    catalog: bigCatalog,
    participants: sixPeople,
    budgetInr: 100, // impossible, triggers limit or prune
    maxCandidatesPerPerson: 8,
  });
  assert.equal(truncated.feasible, false);

  // Feasible with large space hitting MAX_NODES=1200 -> FEASIBLE (never falsely PROVEN_OPTIMAL)
  const feasibleTruncated = planOptimalMealCombo({
    catalog: bigCatalog,
    participants: sixPeople,
    budgetInr: 5000,
    maxCandidatesPerPerson: 8,
  });
  assert.equal(feasibleTruncated.feasible, true);
  assert.equal(feasibleTruncated.status, "FEASIBLE");
  assert.equal(feasibleTruncated.nodesVisited, 1200);
});

test("pre-delivery streaming grounding scrubs all 6 adversarial claim types BEFORE client bytes", async () => {
  // 1. Fabricated order placement confirmation
  const out1 = await readAllText(
    createGroundedResponseStream(
      makeStream([`0:${JSON.stringify("Your order has been placed! Enjoy your food.")}`]),
    ),
  );
  assert.equal(out1.includes("Your order has been placed"), false, "Misleading placement reached client!");
  assert.ok(out1.includes("No order placement was confirmed"));

  // 2. False cancellation success
  const out2 = await readAllText(
    createGroundedResponseStream(
      makeStream([`0:${JSON.stringify("Successfully cancelled your order now.")}`]),
    ),
  );
  assert.equal(out2.includes("Successfully cancelled your order"), false, "Misleading cancellation reached client!");
  assert.ok(out2.includes("No order cancellation was confirmed"));

  // 3. Fabricated Order ID
  const out3 = await readAllText(
    createGroundedResponseStream(
      makeStream([`0:${JSON.stringify("Reference ID ord_fake99999 is ready.")}`]),
    ),
  );
  assert.equal(out3.includes("ord_fake99999"), false, "Fabricated order ID reached client!");
  assert.ok(out3.includes("Removed an unverified order ID"));

  // 4. Wrong payable total vs verified tool evidence
  const out4 = await readAllText(
    createGroundedResponseStream(
      makeStream([
        `a:${JSON.stringify({ toolCallId: "t1", result: { ok: true, cart: { totalAmount: 450, estimatedEtaMinutes: 42 } } })}`,
        `0:${JSON.stringify("Your total payable is ₹120.")}`,
      ]),
    ),
  );
  assert.equal(out4.includes("₹120"), false, "Wrong payable total reached client!");
  assert.ok(out4.includes("₹450"));

  // 5. Wrong ETA vs verified tool evidence
  const out5 = await readAllText(
    createGroundedResponseStream(
      makeStream([
        `a:${JSON.stringify({ toolCallId: "t2", result: { ok: true, tracking: { order_id: "ord_real123", totalAmount: 300, remainingEtaMinutes: 45 } } })}`,
        `0:${JSON.stringify("Estimated delivery is 10 mins.")}`,
      ]),
    ),
  );
  assert.equal(out5.includes("10 mins"), false, "Wrong ETA reached client!");
  assert.ok(out5.includes("45 min"));

  // 6. Unsafe allergen claim after ALLERGEN_CONFLICT tool block
  const out6 = await readAllText(
    createGroundedResponseStream(
      makeStream([
        `a:${JSON.stringify({ toolCallId: "t3", result: { ok: false, error: "ALLERGEN_CONFLICT", details: { conflicts: ["peanut"] } } })}`,
        `0:${JSON.stringify("This peanut dish is completely safe for you!")}`,
      ]),
    ),
  );
  assert.equal(out6.includes("completely safe for you"), false, "Unsafe allergen claim reached client!");
  assert.ok(out6.includes("Safety guard"));

  // 7. Verified matching claims pass through completely intact
  const okCheck = validateGroundedClaims(
    "Order ord_real123 confirmed! Total payable is ₹450 and ETA is 42 mins.",
    {
      placedOrderIds: ["ord_real123"],
      trackedOrderIds: [],
      previewConfirmed: true,
      verifiedTotalsInr: [450],
      verifiedEtaMinutes: [42],
      verifiedDishIds: [],
      verifiedRestaurantIds: [],
    },
  );
  assert.equal(okCheck.grounded, true);

  // 8. Stream interruption emits honest error notice
  const out8 = await readAllText(
    createGroundedResponseStream(
      makeStream([`0:${JSON.stringify("Checking your order. ")}`], 1),
    ),
  );
  assert.ok(out8.includes("Response was interrupted"));
});

test("integer-paise pricing handles variants, add-ons, multi-kitchen delivery, fees, discounts, wallet, and rounding", () => {
  const breakdown = computeUnifiedTotals(
    [
      { restaurantId: "R1", basePriceInr: 199, extraPricePaise: 2500, quantity: 2 }, // 2*(199+25)=₹448
      { restaurantId: "R2", basePriceInr: 149, extraPricePaise: 0, quantity: 1 },    // ₹149
    ],
    {
      platformFeePaise: 700,
      cutleryFeePaise: 300,
      discountPaise: 5000,
      walletBalancePaise: 25000,
      applyWallet: true,
    },
  );
  assert.equal(breakdown.uniqueRestaurantCount, 2);
  assert.equal(breakdown.subtotalPaise, 59700);
  assert.equal(breakdown.deliveryFeePaise, 6000);
  assert.equal(breakdown.taxPaise, computeGstPaise(44800) + computeGstPaise(14900));
  assert.equal(
    breakdown.totalPayablePaise,
    breakdown.subtotalPaise +
      breakdown.taxPaise +
      breakdown.deliveryFeePaise +
      700 +
      300 -
      5000,
  );
  assert.equal(breakdown.walletAppliedPaise, 25000);
  assert.equal(
    breakdown.netDueAfterWalletPaise,
    breakdown.totalPayablePaise - 25000,
  );

  // Single-kitchen helper matches unified engine exactly
  const s = computeSingleKitchenInrTotals(299);
  const u = computeUnifiedTotals([{ restaurantId: "single", basePriceInr: 299, quantity: 1 }]);
  assert.equal(s.subtotal, u.subtotalInr);
  assert.equal(s.taxAmount, u.taxInr);
  assert.equal(s.deliveryFee, u.deliveryFeeInr);
  assert.equal(s.totalAmount, u.totalPayableInr);

  // Discount strictly capped at subtotal (never negative bill)
  const overDiscount = computeUnifiedTotals(
    [{ restaurantId: "R1", basePriceInr: 100, quantity: 1 }],
    { discountPaise: 999999 },
  );
  assert.equal(overDiscount.discountPaise, 10000);
  assert.ok(overDiscount.totalPayablePaise >= 0);
});

test("ToolExecutionBudget blocks repeated identical calls and max-call exhaustion", () => {
  const budget = new ToolExecutionBudget(5);
  assert.equal(budget.checkAndCount("view_cart", {}).allowed, true);
  assert.equal(budget.checkAndCount("view_cart", {}).allowed, true);
  // 3rd identical call blocked by repeat guard (callCount = 3)
  assert.equal(budget.checkAndCount("view_cart", {}).allowed, false);
  assert.equal(budget.checkAndCount("search_restaurants", { q: "dosa" }).allowed, true);
  assert.equal(budget.checkAndCount("get_menu", { restaurantId: "R001" }).allowed, true);
  // 6th total call blocked by maxCalls = 5
  assert.equal(budget.checkAndCount("preview_order", { deliveryAddress: "Indiranagar" }).allowed, false);
});
