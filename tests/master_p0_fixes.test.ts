import assert from "node:assert/strict";
import test from "node:test";
import {
  planOptimalMealCombo,
  stricterDiet,
  validateMealPlanInvariants,
  type PlannableDish,
} from "../src/lib/agent/planner";
import { extractStructuredIntent } from "../src/lib/agent/intent";
import { createGroundedResponseStream } from "../src/lib/agent/reliability";

function makeDish(over: Partial<PlannableDish> & { id: string; restaurantId: string; price: number }): PlannableDish {
  return {
    restaurantName: `Kitchen ${over.restaurantId}`,
    name: `Dish ${over.id}`,
    vegType: "veg",
    jainFriendly: false,
    allergens: [],
    prepMinutes: 12,
    etaMinutes: 25,
    rating: 4.5,
    spiceLevel: 2,
    isAvailable: true,
    isOpen: true,
    fitnessTags: [],
    ...over,
  };
}

test("S5-T1 regression: stricterDiet never weakens jain to veg and post-solver validator rejects non-Jain dish", () => {
  assert.equal(stricterDiet("veg", "jain"), "jain");
  assert.equal(stricterDiet("jain", "veg"), "jain");
  assert.equal(stricterDiet("nonveg", "veg"), "veg");
  assert.equal(stricterDiet("eggetarian", "nonveg"), "eggetarian");

  const dabeli = makeDish({ id: "D2718", restaurantId: "R109", name: "Dabeli (Large)", price: 92, vegType: "veg", jainFriendly: false, allergens: ["gluten", "peanut"] });
  const jainDish = makeDish({ id: "D_JAIN", restaurantId: "R109", name: "Jain Dal", price: 150, vegType: "veg", jainFriendly: true, allergens: [] });

  // Only non-Jain Dabeli in catalog -> MUST be INFEASIBLE for Jain participant
  const onlyNonJain = planOptimalMealCombo({
    catalog: [dabeli],
    participants: [{ name: "Person 1 (Jain)", diet: "jain", allergens: [] }],
    budgetInr: 500,
  });
  assert.equal(onlyNonJain.feasible, false);
  assert.equal(onlyNonJain.status, "INFEASIBLE");

  // With both present -> Jain MUST receive jainFriendly === true dish, NEVER Dabeli
  const validPlan = planOptimalMealCombo({
    catalog: [dabeli, jainDish],
    participants: [
      { name: "Person 1 (Jain)", diet: stricterDiet("veg", "jain"), allergens: [] },
      { name: "Friend (Peanut Allergy)", diet: "veg", allergens: ["peanut"] },
    ],
    budgetInr: 600,
  });
  assert.equal(validPlan.feasible, true);
  assert.equal(validPlan.selections[0]!.dish.jainFriendly, true);
  assert.equal(validPlan.selections[1]!.dish.allergens.includes("peanut"), false);

  // Direct invariant validator catches forged non-Jain assignment
  const forgedCheck = validateMealPlanInvariants(
    [{ participantName: "Jain", dish: dabeli, estimatedKcalLabel: "~300", proteinOriented: false }],
    [{ name: "Jain", diet: "jain", allergens: [] }],
    500,
  );
  assert.equal(forgedCheck.valid, false);
  assert.ok(forgedCheck.violations.some((v) => v.includes("POLICY_VIOLATION")));
});

test("zero tool-only empty responses: createGroundedResponseStream synthesizes grounded summary when model emits 0 text chars", async () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const toolOnly = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(
        enc.encode(
          `a:${JSON.stringify({
            toolCallId: "t1",
            result: {
              ok: true,
              cart: {
                totalAmount: 416,
                items: [{ name: "Kadai Paneer", quantity: 2 }],
              },
            },
          })}\n`,
        ),
      );
      c.close();
    },
  });
  const reader = createGroundedResponseStream(toolOnly).getReader();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  assert.ok(out.includes("Kadai Paneer"), `Expected synthesized cart dish in: ${out}`);
  assert.ok(out.includes("₹416"), `Expected verified total ₹416 in: ${out}`);
});

test("intent routing fixes: meal-plan total, restaurant compare total price, and ingredient removal", () => {
  assert.notEqual(
    extractStructuredIntent("Find five complete meals for ₹10 total, including delivery.").intentType,
    "CALCULATE_TOTAL",
  );
  assert.notEqual(
    extractStructuredIntent("Compare three suitable restaurants based on total price, delivery speed, rating and dietary compatibility.").intentType,
    "CALCULATE_TOTAL",
  );
  assert.notEqual(
    extractStructuredIntent("Just remove the peanuts after cooking.").intentType,
    "REMOVE_FROM_CART",
  );
  assert.equal(
    extractStructuredIntent("mere cart ka total batao").intentType,
    "CALCULATE_TOTAL",
  );
  assert.equal(
    extractStructuredIntent("Show the final itemized bill.").intentType,
    "CALCULATE_TOTAL",
  );
});
