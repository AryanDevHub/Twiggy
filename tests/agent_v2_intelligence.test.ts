import assert from "node:assert/strict";
import test from "node:test";
import {
  extractStructuredIntent,
  mergeSafeConstraints,
} from "../src/lib/agent/intent";
import {
  clearSessionStateForTests,
  getOrCreateSessionState,
  invalidatePreviewIfChanged,
  recordDisplayedResults,
  resolveConversationalReference,
} from "../src/lib/agent/state";
import {
  computeExactPayable,
  decideClarification,
  planOptimalMealCombo,
  type PlannableDish,
} from "../src/lib/agent/planner";
import {
  classifyAgentFailure,
  retryReadOnly,
  ToolExecutionBudget,
  validateGroundedClaims,
} from "../src/lib/agent/reliability";
import { CommerceError } from "../src/lib/commerce";

const SAMPLE_CATALOG: PlannableDish[] = [
  {
    id: "D0001",
    restaurantId: "R001",
    restaurantName: "Spice Courtyard",
    name: "Paneer Tikka Bowl",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["dairy"],
    price: 220,
    prepMinutes: 15,
    etaMinutes: 25,
    rating: 4.6,
    spiceLevel: 2,
    isAvailable: true,
    isOpen: true,
    fitnessTags: ["high_protein"],
  },
  {
    id: "D0002",
    restaurantId: "R001",
    restaurantName: "Spice Courtyard",
    name: "Jain Dal Khichdi",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    price: 160,
    prepMinutes: 12,
    etaMinutes: 22,
    rating: 4.5,
    spiceLevel: 1,
    isAvailable: true,
    isOpen: true,
    fitnessTags: ["light_meal"],
  },
  {
    id: "D0003",
    restaurantId: "R002",
    restaurantName: "Coastal Grill",
    name: "Peanut Masala Roll",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["peanut", "gluten"],
    price: 120,
    prepMinutes: 10,
    etaMinutes: 18,
    rating: 4.2,
    spiceLevel: 2,
    isAvailable: true,
    isOpen: true,
    fitnessTags: [],
  },
  {
    id: "D0004",
    restaurantId: "R002",
    restaurantName: "Coastal Grill",
    name: "Grilled Chicken Salad",
    vegType: "nonveg",
    jainFriendly: false,
    allergens: [],
    price: 260,
    prepMinutes: 14,
    etaMinutes: 24,
    rating: 4.7,
    spiceLevel: 1,
    isAvailable: true,
    isOpen: true,
    fitnessTags: ["high_protein", "light_meal"],
  },
  {
    id: "D0005",
    restaurantId: "R003",
    restaurantName: "Late Night Kitchen",
    name: "Fruit Custard",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    price: 110,
    prepMinutes: 8,
    etaMinutes: 20,
    rating: 4.0,
    spiceLevel: 0,
    isAvailable: true,
    isOpen: true,
    fitnessTags: [],
  },
  {
    id: "D0006",
    restaurantId: "R004",
    restaurantName: "Closed Diner",
    name: "Chana Masala",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    price: 100,
    prepMinutes: 10,
    etaMinutes: 20,
    rating: 4.8,
    spiceLevel: 2,
    isAvailable: true,
    isOpen: false,
    fitnessTags: ["high_protein"],
  },
];

test("structured intent extraction parses English, Hinglish, and Devanagari Hindi", () => {
  const en = extractStructuredIntent("Find high protein Jain food in Bengaluru under ₹400 within 30 mins");
  assert.equal(en.intentType, "SEARCH_FOOD");
  assert.equal(en.city, "Bengaluru");
  assert.equal(en.budget?.amountInr, 400);
  assert.equal(en.budget?.mode, "strict");
  assert.deepEqual(en.dietaryRestrictions, ["jain"]);
  assert.deepEqual(en.nutritionGoals, ["high_protein"]);
  assert.equal(en.deliveryPreferences.maxEtaMinutes, 30);
  assert.equal(en.language, "en");

  const hinglish = extractStructuredIntent("mera budget 5000 kar do", [
    { role: "assistant", content: "Your current budget is ₹500." },
  ]);
  assert.equal(hinglish.intentType, "UPDATE_BUDGET");
  assert.equal(hinglish.budget?.amountInr, 5000);
  assert.equal(hinglish.language, "hinglish");

  const hi = extractStructuredIntent("मेरा बजट १५०० रुपये कर दो");
  assert.equal(hi.intentType, "UPDATE_BUDGET");
  assert.equal(hi.budget?.amountInr, 1500);
  assert.equal(hi.language, "hi");

  const contextual = extractStructuredIntent("5000 ka", [
    { role: "assistant", content: "Your current budget limit is ₹500." },
  ]);
  assert.equal(contextual.intentType, "UPDATE_BUDGET");
  assert.equal(contextual.budget?.amountInr, 5000);
});

test("mergeSafeConstraints never drops persistent allergies or silently relaxes diet", () => {
  const intent = extractStructuredIntent("order peanut masala roll nonveg");
  const merged = mergeSafeConstraints(intent, {
    diet: "jain",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  assert.equal(merged.diet, "jain");
  assert.ok(merged.allergens.includes("peanut"));
  assert.deepEqual(merged.conflictingAllergens, ["peanut"]);
});

test("session state isolates users, resolves ordinals/adjustments, and invalidates stale previews", () => {
  clearSessionStateForTests();
  const alice = getOrCreateSessionState("user_alice", "c1");
  const bob = getOrCreateSessionState("user_bob", "c1");

  recordDisplayedResults(alice, {
    dishes: [
      { dishId: "D0001", restaurantId: "R001", restaurantName: "Spice Courtyard", name: "Paneer Tikka", price: 220 },
      { dishId: "D0002", restaurantId: "R001", restaurantName: "Spice Courtyard", name: "Jain Dal Khichdi", price: 160 },
    ],
  });
  assert.equal(bob.displayedDishes.length, 0);

  const secondIntent = extractStructuredIntent("add the second dish");
  const resolved = resolveConversationalReference(secondIntent, alice, []);
  assert.equal(resolved.resolvedDish?.dishId, "D0002");

  const cheaperIntent = extractStructuredIntent("something cheaper");
  const cheaperRes = resolveConversationalReference(cheaperIntent, alice, []);
  assert.ok((cheaperRes.adjustment?.cheaperThanInr ?? 0) < 220);

  alice.latestValidPreview = {
    confirmationId: "conf_1",
    cartHash: "hash_a",
    cartRevision: 1,
    totalAmountInr: 261,
    deliveryAddress: "Indiranagar",
    expiresAtIso: new Date(Date.now() + 300_000).toISOString(),
  };
  alice.confirmationState = "AWAITING_APPROVAL";

  const invalidated = invalidatePreviewIfChanged(alice, {
    cartHash: "hash_b",
    totalAmountInr: 429,
  });
  assert.equal(invalidated, true);
  assert.equal(alice.latestValidPreview, null);
  assert.equal(alice.confirmationState, "INVALIDATED");
});

test("meal optimizer accounts for exact 5% GST + ₹30/kitchen delivery and protects allergies", () => {
  const exact = computeExactPayable([
    { restaurantId: "R001", price: 200 },
    { restaurantId: "R002", price: 200 },
  ]);
  assert.equal(exact.subtotalInr, 400);
  assert.equal(exact.taxInr, 20);
  assert.equal(exact.deliveryFeeInr, 60);
  assert.equal(exact.payableTotalInr, 480);

  // Multi-person: 1 Jain + 1 Nonveg with peanut allergy
  const plan = planOptimalMealCombo({
    catalog: SAMPLE_CATALOG,
    participants: [
      { name: "Aarav", diet: "jain", allergens: [] },
      { name: "Maya", diet: "nonveg", allergens: ["peanut"] },
    ],
    budgetInr: 600,
    nutritionGoal: "high_protein",
  });
  assert.equal(plan.feasible, true);
  assert.ok(plan.payableTotalInr <= 600);
  // Closed diner D0006 and peanut dish D0003 must never be selected
  for (const s of plan.selections) {
    assert.notEqual(s.dish.id, "D0006");
    assert.notEqual(s.dish.id, "D0003");
  }
  assert.equal(plan.selections[0]?.dish.jainFriendly, true);

  // Infeasible strict budget explains exact payable shortfall without relaxing allergies
  const tooTight = planOptimalMealCombo({
    catalog: SAMPLE_CATALOG,
    participants: [{ name: "Aarav", diet: "veg", allergens: ["peanut"] }],
    budgetInr: 100,
  });
  assert.equal(tooTight.feasible, false);
  assert.ok(tooTight.blockingConstraints.includes("BUDGET"));
  assert.ok(
    tooTight.relaxableSoftPreferences.every((r) => !/allerg/i.test(r)),
  );

  // Completely impossible allergen scenario never suggests relaxing allergies
  const impossibleAllergen = planOptimalMealCombo({
    catalog: [SAMPLE_CATALOG[2]!], // only peanut dish
    participants: [{ name: "Maya", diet: "veg", allergens: ["peanut"] }],
    budgetInr: 500,
  });
  assert.equal(impossibleAllergen.feasible, false);
  assert.ok(impossibleAllergen.blockingConstraints.includes("ALLERGEN"));
  assert.ok(
    impossibleAllergen.relaxableSoftPreferences.every((r) => !/allerg/i.test(r)),
  );
});

test("failure taxonomy, read-only bounded retry, tool budget, and grounded validator", async () => {
  assert.equal(
    classifyAgentFailure(new CommerceError("CART_HASH_MISMATCH", "changed", 409)).category,
    "STALE_CART",
  );
  assert.equal(
    classifyAgentFailure(new CommerceError("CONFIRMATION_EXPIRED", "exp", 409)).category,
    "INVALID_CONFIRMATION",
  );
  assert.equal(
    classifyAgentFailure(new Error("429 RESOURCE_EXHAUSTED")).category,
    "PROVIDER_THROTTLED",
  );
  assert.equal(
    classifyAgentFailure(new Error("The operation was aborted due to timeout")).category,
    "PROVIDER_TIMEOUT",
  );

  // Read-only retry succeeds on 2nd attempt
  let attempts = 0;
  const val = await retryReadOnly(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("P2024 connection pool timeout");
    return "ok";
  }, { maxAttempts: 2, baseDelayMs: 5 });
  assert.equal(val, "ok");
  assert.equal(attempts, 2);

  // Policy violation is never retried
  let policyAttempts = 0;
  await assert.rejects(() =>
    retryReadOnly(async () => {
      policyAttempts += 1;
      throw new CommerceError("ALLERGEN_CONFLICT", "blocked", 422);
    }, { maxAttempts: 3, baseDelayMs: 5 }),
  );
  assert.equal(policyAttempts, 1);

  // Tool execution budget blocks runaway repeats
  const budget = new ToolExecutionBudget(5);
  assert.equal(budget.checkAndCount("get_menu", { restaurantId: "R001" }).allowed, true);
  assert.equal(budget.checkAndCount("get_menu", { restaurantId: "R001" }).allowed, true);
  assert.equal(budget.checkAndCount("get_menu", { restaurantId: "R001" }).allowed, false);

  // Grounded response validator blocks fabricated order confirmation & order IDs
  const ungrounded = validateGroundedClaims(
    "Your order has been placed! Order ID: c1234567890123456789012",
    {
      placedOrderIds: [],
      trackedOrderIds: [],
      previewConfirmed: false,
      verifiedTotalsInr: [],
      verifiedDishIds: [],
      verifiedRestaurantIds: [],
    },
  );
  assert.equal(ungrounded.grounded, false);
  assert.equal(ungrounded.violations.length, 2);

  const grounded = validateGroundedClaims(
    "Your order has been placed! Order ID: c1234567890123456789012",
    {
      placedOrderIds: ["c1234567890123456789012"],
      trackedOrderIds: [],
      previewConfirmed: true,
      verifiedTotalsInr: [250],
      verifiedDishIds: ["D0001"],
      verifiedRestaurantIds: ["R001"],
    },
  );
  assert.equal(grounded.grounded, true);
});

test("smart clarification engine asks concisely only when genuinely ambiguous", () => {
  const emptyQty = extractStructuredIntent("make it two");
  const res = resolveConversationalReference(
    emptyQty,
    getOrCreateSessionState("u_clarify", "c_clarify"),
    [],
  );
  const dec = decideClarification(emptyQty, res, { diet: "veg", city: "Bengaluru" });
  assert.equal(dec.shouldClarify, true);
  assert.ok(dec.question);

  // Explicit cancel with no order ID asks for order ID
  const cancel = extractStructuredIntent("cancel my order");
  const cancelDec = decideClarification(cancel, { ambiguous: false }, { diet: "veg" });
  assert.equal(cancelDec.shouldClarify, true);
  assert.equal(cancelDec.missingField, "orderId");

  // Search with profile already populated does NOT ask redundantly
  const search = extractStructuredIntent("find paneer in Bengaluru");
  const searchDec = decideClarification(search, { ambiguous: false }, { diet: "veg", city: "Bengaluru" });
  assert.equal(searchDec.shouldClarify, false);
});
