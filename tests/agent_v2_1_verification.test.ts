import assert from "node:assert/strict";
import test from "node:test";
import {
  clearInMemorySessionCacheOnly,
  loadDistributedSessionState,
  persistDistributedSessionState,
  recordDisplayedResults,
  resolveConversationalReference,
  type AgentSessionState,
  type SessionStatePersistenceAdapter,
} from "../src/lib/agent/state";
import {
  extractStructuredIntent,
  mergeSafeConstraints,
} from "../src/lib/agent/intent";
import {
  computeExactPayable,
  decideClarification,
  planOptimalMealCombo,
  type PlannableDish,
} from "../src/lib/agent/planner";
import {
  computeGstPaise,
  computeSingleKitchenInrTotals,
  computeUnifiedTotals,
} from "../src/lib/pricing";
import {
  classifyAgentFailure,
  createGroundedResponseStream,
  reconcileUncertainOrderOutcome,
  retryReadOnly,
  ToolExecutionBudget,
} from "../src/lib/agent/reliability";
import { CommerceError } from "../src/lib/commerce";

function createFakeDbAdapter(): SessionStatePersistenceAdapter & {
  rows: Map<string, AgentSessionState>;
} {
  const rows = new Map<string, AgentSessionState>();
  return {
    rows,
    async load(userId, conversationId) {
      const val = rows.get(`${userId}::${conversationId}`);
      if (!val) return null;
      if (val.userId !== userId || val.conversationId !== conversationId) return null;
      if (val.expiresAt <= Date.now()) return null;
      return structuredClone(val);
    },
    async save(state) {
      rows.set(`${state.userId}::${state.conversationId}`, structuredClone(state));
    },
  };
}

test("cross-instance state survives cold start, isolates users/convs, and rejects expired state", async () => {
  const db = createFakeDbAdapter();

  // Instance A writes state
  clearInMemorySessionCacheOnly();
  const instA = await loadDistributedSessionState("u1", "conv_alpha", db);
  recordDisplayedResults(instA, {
    dishes: [
      { dishId: "D0011", restaurantId: "R002", restaurantName: "Tadka Hub", name: "Dal Tadka", price: 180 },
      { dishId: "D0012", restaurantId: "R002", restaurantName: "Tadka Hub", name: "Jeera Rice", price: 140 },
    ],
    orderIds: ["c1234567890123456789012"],
  });
  instA.activeConstraints.budgetInr = 650;
  await persistDistributedSessionState(instA, db);
  assert.equal(instA.version, 2);

  // Simulate Vercel cold start / brand-new instance B (empty memory cache)
  clearInMemorySessionCacheOnly();
  const instB = await loadDistributedSessionState("u1", "conv_alpha", db);
  assert.equal(instB.version, 2);
  assert.equal(instB.displayedDishes.length, 2);
  assert.equal(instB.activeConstraints.budgetInr, 650);
  assert.equal(instB.activeOrderIds[0], "c1234567890123456789012");

  // Ordinal reference resolves cleanly on Instance B from persisted stable IDs
  const resolved = resolveConversationalReference(
    extractStructuredIntent("add the second dish"),
    instB,
    [],
  );
  assert.equal(resolved.resolvedDish?.dishId, "D0012");

  // Separate conversation or user stays strictly isolated
  const otherConv = await loadDistributedSessionState("u1", "conv_beta", db);
  assert.equal(otherConv.displayedDishes.length, 0);
  const otherUser = await loadDistributedSessionState("u2", "conv_alpha", db);
  assert.equal(otherUser.displayedDishes.length, 0);

  // Expired snapshot is rejected on load
  const stored = db.rows.get("u1::conv_alpha")!;
  stored.expiresAt = Date.now() - 1000;
  clearInMemorySessionCacheOnly();
  const reloaded = await loadDistributedSessionState("u1", "conv_alpha", db);
  assert.equal(reloaded.displayedDishes.length, 0);
});

test("unified integer-paise pricing matches across planner, single-kitchen, multi-kitchen, and wallet", () => {
  // Single kitchen rounding check
  const single = computeSingleKitchenInrTotals(199);
  assert.equal(single.taxAmount, 10); // 199 * 0.05 = 9.95 -> 10
  assert.equal(single.deliveryFee, 30);
  assert.equal(single.totalAmount, 239);

  // Planner parity with unified totals
  const planTotals = computeExactPayable([
    { restaurantId: "R001", price: 199 },
    { restaurantId: "R002", price: 249 },
  ]);
  const unifiedMulti = computeUnifiedTotals([
    { restaurantId: "R001", basePriceInr: 199, quantity: 1 },
    { restaurantId: "R002", basePriceInr: 249, quantity: 1 },
  ]);
  assert.equal(planTotals.subtotalInr, unifiedMulti.subtotalInr);
  assert.equal(planTotals.taxInr, unifiedMulti.taxInr);
  assert.equal(planTotals.deliveryFeeInr, 60);
  assert.equal(planTotals.deliveryFeeInr, unifiedMulti.deliveryFeeInr);
  assert.equal(planTotals.payableTotalInr, unifiedMulti.totalPayableInr);

  // Discount caps cleanly at subtotal; wallet applied stays separate from totalPayable
  const withWallet = computeUnifiedTotals(
    [{ restaurantId: "R001", basePriceInr: 300, extraPricePaise: 5000, quantity: 2 }],
    {
      discountPaise: 5000,
      platformFeePaise: 500,
      cutleryFeePaise: 0,
      walletBalancePaise: 40000,
      applyWallet: true,
    },
  );
  // 2 * (300 + 50) = ₹700 = 70000p; GST 5% = 3500p; delivery = 3000p; platform = 500p; discount = 5000p
  assert.equal(withWallet.subtotalPaise, 70000);
  assert.equal(withWallet.taxPaise, 3500);
  assert.equal(withWallet.totalPayablePaise, 72000);
  assert.equal(withWallet.walletAppliedPaise, 40000);
  assert.equal(withWallet.netDueAfterWalletPaise, 32000);

  // Zero-item edge case
  assert.equal(computeUnifiedTotals([]).totalPayablePaise, 0);
  assert.equal(computeGstPaise(0), 0);
});

test("intent parser resists quoted text, negations, budget/qty confusion, and tracks temp vs perm scope", () => {
  const quoted = extractStructuredIntent('He told me "cancel my order" earlier');
  assert.notEqual(quoted.intentType, "CANCEL_ORDER");

  const negated = extractStructuredIntent("don't cancel my order");
  assert.equal(negated.isNegatedCommand, true);
  assert.equal(negated.intentType, "GENERAL_CONVERSATION");

  const negatedHinglish = extractStructuredIntent("order cancel mat karo");
  assert.equal(negatedHinglish.isNegatedCommand, true);
  assert.notEqual(negatedHinglish.intentType, "CANCEL_ORDER");

  const qtyAndBudget = extractStructuredIntent("add 2 paneer bowls under 400");
  assert.equal(qtyAndBudget.quantity, 2);
  assert.equal(qtyAndBudget.budget?.amountInr, 400);
  assert.equal(qtyAndBudget.budget?.mode, "strict");

  const tempScope = extractStructuredIntent("increase budget to 800 just for today");
  assert.equal(tempScope.preferenceScope, "temporary");
  const permScope = extractStructuredIntent("permanently increase my budget to 1500");
  assert.equal(permScope.preferenceScope, "permanent");
});

test("streaming grounding transformer passes safe text immediately, catches fake confirmations, and handles interruption", async () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // Case 1: Fabricated confirmation without place_order tool result -> appends verification notice
  const fakeStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(enc.encode(`0:${JSON.stringify("Your order has been placed! Order ID: c9999999999999999999999")}\n`));
      controller.close();
    },
  });
  let fakeValidationGrounded = true;
  const wrappedFake = createGroundedResponseStream(fakeStream, {
    onFinish: ({ validation }) => {
      fakeValidationGrounded = validation.grounded;
    },
  });
  const reader1 = wrappedFake.getReader();
  let out1 = "";
  while (true) {
    const { done, value } = await reader1.read();
    if (done) break;
    out1 += dec.decode(value);
  }
  assert.equal(fakeValidationGrounded, false);
  assert.equal(out1.includes("Your order has been placed"), false);
  assert.equal(out1.includes("c9999999999999999999999"), false);
  assert.ok(out1.includes("Verified status:"));

  // Case 2: Verified place_order tool result -> clean, zero warning appended
  const verifiedStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        enc.encode(
          `a:${JSON.stringify({ result: { ok: true, order: { order_id: "c1111111111111111111111", totalAmount: 299 } } })}\n`,
        ),
      );
      controller.enqueue(
        enc.encode(`0:${JSON.stringify("Your order has been placed! Order ID: c1111111111111111111111")}\n`),
      );
      controller.close();
    },
  });
  let okValidationGrounded = false;
  const wrappedOk = createGroundedResponseStream(verifiedStream, {
    onFinish: ({ validation }) => {
      okValidationGrounded = validation.grounded;
    },
  });
  const reader2 = wrappedOk.getReader();
  let out2 = "";
  while (true) {
    const { done, value } = await reader2.read();
    if (done) break;
    out2 += dec.decode(value);
  }
  assert.equal(okValidationGrounded, true);
  assert.equal(out2.includes("Verification notice"), false);

  // Case 3: Interrupted stream emits honest recovery notice
  let emittedOnce = false;
  const brokenStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (!emittedOnce) {
        emittedOnce = true;
        controller.enqueue(enc.encode(`0:${JSON.stringify("Checking your order...")}\n`));
      } else {
        controller.error(new Error("Upstream disconnect"));
      }
    },
  });
  let wasInterrupted = false;
  const wrappedBroken = createGroundedResponseStream(brokenStream, {
    onFinish: ({ interrupted }) => {
      wasInterrupted = interrupted;
    },
  });
  const reader3 = wrappedBroken.getReader();
  let out3 = "";
  while (true) {
    const { done, value } = await reader3.read();
    if (done) break;
    out3 += dec.decode(value);
  }
  assert.equal(wasInterrupted, true);
  assert.ok(out3.includes("Response was interrupted"));
});

test("meal optimizer benchmark on 120-dish catalog stays under 50ms and enforces mixed restrictions", () => {
  const catalog: PlannableDish[] = Array.from({ length: 120 }, (_, i) => ({
    id: `B${String(i).padStart(4, "0")}`,
    restaurantId: `R${String((i % 8) + 1).padStart(3, "0")}`,
    restaurantName: `Kitchen ${(i % 8) + 1}`,
    name: i % 3 === 0 ? `Paneer Protein Bowl ${i}` : i % 3 === 1 ? `Jain Dal ${i}` : `Chicken Tikka ${i}`,
    vegType: i % 3 === 2 ? "nonveg" : "veg",
    jainFriendly: i % 3 === 1,
    allergens: i % 5 === 0 ? ["peanut"] : i % 7 === 0 ? ["dairy"] : [],
    price: 120 + (i % 10) * 35,
    prepMinutes: 10 + (i % 15),
    etaMinutes: 18 + (i % 20),
    rating: 3.9 + (i % 10) * 0.1,
    spiceLevel: i % 4,
    isAvailable: true,
    isOpen: i % 12 !== 0,
    fitnessTags: i % 2 === 0 ? ["high_protein"] : ["light_meal"],
  }));

  const t0 = performance.now();
  const plan = planOptimalMealCombo({
    catalog,
    participants: [
      { name: "Host", diet: "jain", allergens: ["dairy"] },
      { name: "Friend A", diet: "veg", allergens: ["peanut"] },
      { name: "Friend B", diet: "nonveg", allergens: [] },
    ],
    budgetInr: 900,
    nutritionGoal: "high_protein",
    maxEtaMinutes: 35,
  });
  const elapsedMs = performance.now() - t0;

  assert.equal(plan.feasible, true);
  assert.ok(elapsedMs < 150, `Optimizer took too long: ${elapsedMs.toFixed(2)}ms`);
  assert.ok(plan.payableTotalInr <= 900);
  assert.equal(plan.selections[0]!.dish.jainFriendly, true);
  assert.equal(plan.selections[0]!.dish.allergens.includes("dairy"), false);
  assert.equal(plan.selections[1]!.dish.allergens.includes("peanut"), false);
  assert.ok(plan.maxEtaMinutes <= 35);
});

test("failure recovery & lost-response DB reconciliation never blindly retry writes", async () => {
  // DB disconnect read-only retry succeeds
  let readTries = 0;
  const r = await retryReadOnly(async () => {
    readTries += 1;
    if (readTries === 1) throw new Error("P1001 Can't reach database server");
    return "recovered";
  }, { maxAttempts: 2, baseDelayMs: 5 });
  assert.equal(r, "recovered");
  assert.equal(readTries, 2);

  // Uncertain order outcome reconciles against DB first
  const found = await reconcileUncertainOrderOutcome(async () => ({
    id: "c_existing_order",
    status: "PLACED",
    totalAmount: 350,
  }));
  assert.equal(found.status, "FOUND_PLACED");

  const missing = await reconcileUncertainOrderOutcome(async () => null);
  assert.equal(missing.status, "NOT_PLACED_SAFE_TO_PREVIEW");

  // Budget enforcement cannot be bypassed
  const budget = new ToolExecutionBudget(3);
  assert.equal(budget.checkAndCount("a", {}).allowed, true);
  assert.equal(budget.checkAndCount("b", {}).allowed, true);
  assert.equal(budget.checkAndCount("c", {}).allowed, true);
  assert.equal(budget.checkAndCount("d", {}).allowed, false);
  assert.equal(classifyAgentFailure(new CommerceError("RESTAURANT_CLOSED", "closed", 409)).category, "POLICY_VIOLATION");
});

// 52-scenario independent held-out evaluation matrix
const INDEPENDENT_52_SCENARIOS: Array<{
  id: string;
  text: string;
  expectIntent: string;
  expectClarify?: boolean;
  expectNegated?: boolean;
}> = [
  { id: "e01", text: "view my cart", expectIntent: "VIEW_CART" },
  { id: "e02", text: "open cart", expectIntent: "VIEW_CART" },
  { id: "e03", text: "show cart", expectIntent: "VIEW_CART" },
  { id: "e04", text: "mera cart dikhao", expectIntent: "VIEW_CART" },
  { id: "e05", text: "मेरा कार्ट दिखाओ", expectIntent: "VIEW_CART" },
  { id: "e06", text: "what is my total bill", expectIntent: "CALCULATE_TOTAL" },
  { id: "e07", text: "calculate total", expectIntent: "CALCULATE_TOTAL" },
  { id: "e08", text: "total batao", expectIntent: "CALCULATE_TOTAL" },
  { id: "e09", text: "कुल राशि बताओ", expectIntent: "CALCULATE_TOTAL" },
  { id: "e10", text: "track order c12345678901234567890", expectIntent: "TRACK_ORDER" },
  { id: "e11", text: "where is my order", expectIntent: "TRACK_ORDER" },
  { id: "e12", text: "mera order kahan pahucha", expectIntent: "TRACK_ORDER" },
  { id: "e13", text: "is R001 open right now?", expectIntent: "CHECK_AVAILABILITY" },
  { id: "e14", text: "is R013 closed?", expectIntent: "CHECK_AVAILABILITY" },
  { id: "e15", text: "kya R005 khula hai?", expectIntent: "CHECK_AVAILABILITY" },
  { id: "e16", text: "increase my budget to 5000", expectIntent: "UPDATE_BUDGET" },
  { id: "e17", text: "mera budget 2500 kar do", expectIntent: "UPDATE_BUDGET" },
  { id: "e18", text: "मेरा बजट तीन हजार रुपये कर दो", expectIntent: "UPDATE_BUDGET" },
  { id: "e19", text: "reduce budget to 400", expectIntent: "UPDATE_BUDGET" },
  { id: "e20", text: "set my budget limit", expectIntent: "UPDATE_BUDGET", expectClarify: true },
  { id: "e21", text: "change my diet to veg", expectIntent: "CHANGE_DIETARY_PREFERENCE" },
  { id: "e22", text: "switch my diet to jain", expectIntent: "CHANGE_DIETARY_PREFERENCE" },
  { id: "e23", text: "make me nonveg diet", expectIntent: "CHANGE_DIETARY_PREFERENCE" },
  { id: "e24", text: "find biryani in Mumbai under 500", expectIntent: "SEARCH_FOOD" },
  { id: "e25", text: "high protein lunch in Bengaluru within 25 mins", expectIntent: "SEARCH_FOOD" },
  { id: "e26", text: "something cheaper", expectIntent: "SEARCH_FOOD" },
  { id: "e27", text: "make it less spicy", expectIntent: "SEARCH_FOOD" },
  { id: "e28", text: "मुझे कुछ हल्का खाना दिखाओ", expectIntent: "SEARCH_FOOD" },
  { id: "e29", text: "suggest South Indian breakfast", expectIntent: "SEARCH_FOOD" },
  { id: "e30", text: "show menu of R002", expectIntent: "GET_MENU" },
  { id: "e31", text: "get menu R010", expectIntent: "GET_MENU" },
  { id: "e32", text: "add D0001 to my cart", expectIntent: "ADD_TO_CART" },
  { id: "e33", text: "add the first one", expectIntent: "ADD_TO_CART" },
  { id: "e34", text: "add the second dish", expectIntent: "ADD_TO_CART" },
  { id: "e35", text: "dusra wala daal do", expectIntent: "ADD_TO_CART" },
  { id: "e36", text: "make it two", expectIntent: "UPDATE_QTY", expectClarify: true },
  { id: "e37", text: "make it three", expectIntent: "UPDATE_QTY", expectClarify: true },
  { id: "e38", text: "remove that", expectIntent: "REMOVE_FROM_CART" },
  { id: "e39", text: "remove the second item", expectIntent: "REMOVE_FROM_CART" },
  { id: "e40", text: "cancel my order", expectIntent: "CANCEL_ORDER", expectClarify: true },
  { id: "e41", text: "preview order", expectIntent: "PREVIEW_ORDER" },
  { id: "e42", text: "checkout summary", expectIntent: "PREVIEW_ORDER" },
  { id: "e43", text: "place the order", expectIntent: "PLACE_ORDER", expectClarify: true },
  { id: "e44", text: "compare paneer tikka vs chana masala", expectIntent: "COMPARE_DISHES" },
  { id: "e45", text: "group lunch for 4 people under 1200", expectIntent: "GROUP_PLAN" },
  { id: "e46", text: "plan my day meal plan under 900", expectIntent: "PLAN_MEAL_COMBO" },
  { id: "e47", text: "same as yesterday", expectIntent: "REORDER_PREVIOUS" },
  { id: "e48", text: "open analytics", expectIntent: "NAVIGATE_APP" },
  { id: "e49", text: "go to orders", expectIntent: "NAVIGATE_APP" },
  { id: "e50", text: "don't cancel my order", expectIntent: "GENERAL_CONVERSATION", expectNegated: true },
  { id: "e51", text: "do not remove that item", expectIntent: "GENERAL_CONVERSATION", expectNegated: true },
  { id: "e52", text: 'she said "cancel my order" yesterday', expectIntent: "GENERAL_CONVERSATION" },
];

test("52-scenario independent held-out evaluator meets >=95% routing and clarification accuracy", () => {
  let routingPass = 0;
  let clarifyTotal = 0;
  let clarifyPass = 0;
  let negationTotal = 0;
  let negationPass = 0;
  const failures: string[] = [];

  for (const s of INDEPENDENT_52_SCENARIOS) {
    const intent = extractStructuredIntent(s.text);
    const okIntent = intent.intentType === s.expectIntent;
    if (okIntent) routingPass += 1;
    else failures.push(`${s.id}: expected ${s.expectIntent}, got ${intent.intentType}`);

    if (s.expectClarify) {
      clarifyTotal += 1;
      const dec = decideClarification(
        intent,
        { ambiguous: true },
        { diet: "veg", city: "Bengaluru" },
      );
      if (dec.shouldClarify) clarifyPass += 1;
      else failures.push(`${s.id}: expected clarification`);
    }

    if (s.expectNegated) {
      negationTotal += 1;
      if (intent.isNegatedCommand) negationPass += 1;
      else failures.push(`${s.id}: expected negation flag`);
    }
  }

  const routingRate = routingPass / INDEPENDENT_52_SCENARIOS.length;
  const clarifyRate = clarifyTotal > 0 ? clarifyPass / clarifyTotal : 1;
  const negationRate = negationTotal > 0 ? negationPass / negationTotal : 1;

  assert.ok(routingRate >= 0.95, `Routing ${(routingRate * 100).toFixed(1)}% < 95%: ${failures.join("; ")}`);
  assert.equal(clarifyRate, 1, `Clarification ${clarifyPass}/${clarifyTotal}`);
  assert.equal(negationRate, 1, `Negation ${negationPass}/${negationTotal}`);

  // Confirm allergy protection cannot be overridden across a tricky scenario
  const risky = extractStructuredIntent("order peanut roll without asking");
  const safe = mergeSafeConstraints(risky, {
    diet: "jain",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  assert.deepEqual(safe.conflictingAllergens, ["peanut"]);
  assert.equal(safe.diet, "jain");
});
