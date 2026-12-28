import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAuthoritativeNutritionRecord,
  checkMacroCalorieConsistency,
  resolveAuthoritativeDishMatch,
  scaleNutritionForQuantity,
} from "../src/lib/nutrition";
import { estimateDishNutrition, estimateMacroRanges, compareDishesNutrition } from "../src/lib/intelligence";
import { extractStructuredIntent } from "../src/lib/agent/intent";
import { createGroundedResponseStream } from "../src/lib/agent/reliability";
import {
  createVoiceSubmitGuard,
  dedupeRepeatedTranscriptPhrases,
  extractCleanRecognitionTranscripts,
  shouldSuppressVoiceEcho,
} from "../src/lib/voice-dedupe";

/**
 * Cross-component semantic consistency assertion verifying that rendered dish-specific
 * components (nutrition card, comparison card, ADD button, tool record) share one
 * authoritative (dishId, restaurantId) identity.
 */
function assertCrossComponentSemanticConsistency(input: {
  expectedDishId: string;
  expectedRestaurantId: string;
  toolDishId: string | null;
  toolRestaurantId: string | null;
  nutritionCardDishId: string | null;
  nutritionCardRestaurantId: string | null;
  addButtonDishId?: string | null;
  assistantText: string;
  expectedNameKeyword: RegExp;
}) {
  assert.equal(input.toolDishId, input.expectedDishId, "Tool dishId mismatch");
  assert.equal(input.toolRestaurantId, input.expectedRestaurantId, "Tool restaurantId mismatch");
  assert.equal(input.nutritionCardDishId, input.expectedDishId, "Nutrition card dishId mismatch");
  assert.equal(input.nutritionCardRestaurantId, input.expectedRestaurantId, "Nutrition card restaurantId mismatch");
  if (input.addButtonDishId !== undefined) {
    assert.equal(input.addButtonDishId, input.expectedDishId, "ADD button dishId mismatch");
  }
  assert.match(input.assistantText, input.expectedNameKeyword, "Assistant text does not match authoritative dish");
}

test("1. Dal Makhani nutrition is realistic (11-16g protein, NEVER 72-112g) and Atwater-consistent", () => {
  const rec = buildAuthoritativeNutritionRecord({
    dishId: "D0501",
    restaurantId: "R021",
    name: "Dal Makhani (Regular)",
    restaurantName: "North Kitchen",
    vegType: "veg",
    allergens: ["dairy"],
  });
  assert.ok(rec.proteinGramsMin >= 10 && rec.proteinGramsMax <= 18, `Unexpected Dal Makhani protein: ${rec.proteinGramsMin}-${rec.proteinGramsMax}g`);
  assert.ok(rec.proteinGramsMax < 25, "Dal Makhani must NEVER report inflated 72-112g protein!");
  assert.equal(rec.source, "illustrative_estimate");
  assert.match(rec.servingSize, /bowl|portion/i);
  assert.match(rec.disclaimer, /not lab-verified/i);
  assert.deepEqual(rec.allergens, ["dairy"]);
  const check = checkMacroCalorieConsistency(rec);
  assert.equal(check.consistent, true, `Atwater mismatch: ${JSON.stringify(check)} vs ${rec.kcalMin}-${rec.kcalMax}`);

  // Single source of truth: intelligence.ts delegates identically
  const est = estimateMacroRanges({ name: "Dal Makhani (Regular)", vegType: "veg" });
  assert.equal(est.proteinGramsMin, rec.proteinGramsMin);
  assert.equal(est.proteinGramsMax, rec.proteinGramsMax);
  assert.equal(est.kcalMax, rec.kcalMax);
});

test("2. All key Indian dishes have distinct, realistic, Atwater-consistent macro profiles", () => {
  const samples = [
    { name: "Masala Dosa (Regular)", maxProtein: 12, minCarbs: 45 },
    { name: "Plain Dosa", maxProtein: 10, minCarbs: 30 },
    { name: "Idli Sambar (Regular)", maxProtein: 14, minCarbs: 40 },
    { name: "Paneer Butter Masala (Regular)", maxProtein: 24, minCarbs: 12 },
    { name: "Chicken Tikka (Regular)", maxProtein: 42, minCarbs: 4 },
    { name: "Dal Tadka (Regular)", maxProtein: 18, minCarbs: 24 },
  ];
  for (const s of samples) {
    const rec = buildAuthoritativeNutritionRecord({ name: s.name, vegType: "veg" });
    assert.ok(rec.proteinGramsMax <= s.maxProtein, `${s.name} protein too high: ${rec.proteinGramsMax}g`);
    assert.ok(rec.carbsGramsMin >= s.minCarbs, `${s.name} carbs too low: ${rec.carbsGramsMin}g`);
    const consistency = checkMacroCalorieConsistency(rec);
    assert.equal(consistency.consistent, true, `${s.name} failed Atwater check: ${JSON.stringify(consistency)} vs ${rec.kcalMin}-${rec.kcalMax}`);
    assert.equal(estimateDishNutrition({ name: s.name, vegType: "veg" }).maxKcal, rec.kcalMax);
  }

  // Quantity scaling explicitly labels serving count
  const twoBowls = scaleNutritionForQuantity(
    buildAuthoritativeNutritionRecord({ name: "Dal Makhani (Regular)", vegType: "veg" }),
    2,
  );
  assert.match(twoBowls.servingSize, /2×/);
  assert.equal(twoBowls.proteinGramsMax, 32);
});

test("3. resolveAuthoritativeDishMatch NEVER falls back to item #0 on mismatch or ambiguity", () => {
  const menu = [
    { id: "D0001", name: "Idli Sambar (Regular)", rating: 4.9 },
    { id: "D0002", name: "Masala Dosa (Regular)", rating: 4.6 },
    { id: "D0003", name: "Plain Dosa (Regular)", rating: 4.5 },
    { id: "D0004", name: "Paneer Butter Masala (Special)", rating: 4.8 },
    { id: "D0005", name: "Dal Makhani (Regular)", rating: 4.7 },
  ];

  // Exact dish resolved (NOT Idli Sambar at index 0!)
  const pbm = resolveAuthoritativeDishMatch("Paneer Butter Masala", menu);
  assert.equal(pbm.status, "EXACT");
  if (pbm.status === "EXACT") assert.equal(pbm.dish.id, "D0004");

  const masala = resolveAuthoritativeDishMatch("Masala Dosa", menu);
  assert.equal(masala.status, "EXACT");
  if (masala.status === "EXACT") assert.equal(masala.dish.id, "D0002");

  const dal = resolveAuthoritativeDishMatch("Dal Makhani", menu);
  assert.equal(dal.status, "EXACT");
  if (dal.status === "EXACT") assert.equal(dal.dish.id, "D0005");

  // Broad ambiguous query ("Dosa") MUST clarify, NEVER pick Idli Sambar!
  const ambig = resolveAuthoritativeDishMatch("Dosa", menu);
  assert.equal(ambig.status, "AMBIGUOUS");
  if (ambig.status === "AMBIGUOUS") {
    assert.ok(ambig.candidates.every((c) => /dosa/i.test(c.name)));
  }

  // Nonexistent dish MUST return NOT_FOUND, NEVER Idli Sambar!
  const miss = resolveAuthoritativeDishMatch("Unicorn Truffle Pasta", menu);
  assert.equal(miss.status, "NOT_FOUND");
  assert.equal(miss.candidates.length, 0);
});

test("4. Nutrition-specific intent routing across English, Hinglish, and Hindi (never redirects to ordering)", () => {
  const en = extractStructuredIntent("What is the nutrition of Masala Dosa?");
  assert.equal(en.intentType, "NUTRITION_DISH");
  assert.equal(en.requestedMutations.length, 0);

  const hi = extractStructuredIntent("मसाला डोसा की कैलोरी और प्रोटीन बताओ");
  assert.equal(hi.intentType, "NUTRITION_DISH");
  assert.equal(hi.requestedMutations.length, 0);

  const hinglish = extractStructuredIntent("Dal Makhani mein kitna protein hai?");
  assert.equal(hinglish.intentType, "NUTRITION_DISH");
  assert.equal(hinglish.requestedMutations.length, 0);

  const cmp = extractStructuredIntent("Compare calories and protein of Idli Sambar vs Masala Dosa");
  assert.equal(cmp.intentType, "NUTRITION_COMPARE");

  const cartNut = extractStructuredIntent("What are the total calories in my cart?");
  assert.equal(cartNut.intentType, "NUTRITION_CART");

  // Actual high-protein discovery still routes to SEARCH_FOOD
  const rec = extractStructuredIntent("Find me high-protein veg options under ₹300");
  assert.equal(rec.intentType, "SEARCH_FOOD");
});

test("5. compareDishesNutrition compares authoritative estimates accurately", () => {
  const cmp = compareDishesNutrition(
    { name: "Idli Sambar (Regular)", vegType: "veg", price: 120 },
    { name: "Masala Dosa (Regular)", vegType: "veg", price: 160 },
  );
  assert.equal(cmp.summary.lowerEstimatedCalories, "Idli Sambar (Regular)");
  assert.equal(cmp.summary.lowerPrice, "Idli Sambar (Regular)");
  assert.match(cmp.summary.disclaimer, /illustrative/i);
});

test("6. Cross-component semantic consistency check passes aligned records and catches Idli mismatch", () => {
  assertCrossComponentSemanticConsistency({
    expectedDishId: "D0002",
    expectedRestaurantId: "R001",
    toolDishId: "D0002",
    toolRestaurantId: "R001",
    nutritionCardDishId: "D0002",
    nutritionCardRestaurantId: "R001",
    addButtonDishId: "D0002",
    assistantText: "Masala Dosa (~340–460 kcal est., ~7–10g protein).",
    expectedNameKeyword: /Masala Dosa/i,
  });

  assert.throws(() =>
    assertCrossComponentSemanticConsistency({
      expectedDishId: "D0004",
      expectedRestaurantId: "R010",
      toolDishId: "D0004",
      toolRestaurantId: "R010",
      nutritionCardDishId: "D0001", // stale Idli Sambar leak!
      nutritionCardRestaurantId: "R001",
      assistantText: "Paneer Butter Masala nutrition breakdown.",
      expectedNameKeyword: /Paneer Butter Masala/i,
    }),
  );
});

test("7. Voice transcript deduplication, echo suppression, and single-submit guard", () => {
  // Duplicate repeated phrases from Android/Chrome SpeechRecognition
  assert.equal(
    dedupeRepeatedTranscriptPhrases("masala dosa nutrition masala dosa nutrition"),
    "masala dosa nutrition",
  );
  assert.equal(
    dedupeRepeatedTranscriptPhrases("Tell me about dosa. Tell me about dosa."),
    "Tell me about dosa.",
  );

  // Incremental final segment consumption prevents re-appending index 0
  const ev1 = extractCleanRecognitionTranscripts(
    [{ isFinal: true, 0: { transcript: "Masala Dosa nutrition", confidence: 0.94 } }],
    0,
  );
  assert.equal(ev1.finalText, "Masala Dosa nutrition");
  assert.equal(ev1.newFinalCount, 1);

  const ev2 = extractCleanRecognitionTranscripts(
    [
      { isFinal: true, 0: { transcript: "Masala Dosa nutrition", confidence: 0.94 } },
      { isFinal: true, 0: { transcript: "Masala Dosa nutrition", confidence: 0.91 } },
    ],
    ev1.newFinalCount,
  );
  assert.equal(ev2.finalText, ""); // Already consumed or duplicate!

  // Low-confidence detected cleanly for review
  const lowConf = extractCleanRecognitionTranscripts(
    [{ isFinal: true, 0: { transcript: "idli sambar", confidence: 0.48 } }],
    0,
  );
  assert.equal(lowConf.minConfidence, 0.48);

  // TTS echo suppression during playback cooldown
  assert.equal(
    shouldSuppressVoiceEcho(
      "Masala Dosa is roughly three hundred",
      "Masala Dosa is roughly three hundred and forty calories.",
      false,
      1000,
      2500,
    ),
    true,
  );
  assert.equal(
    shouldSuppressVoiceEcho(
      "What about Dal Makhani nutrition",
      "Masala Dosa is roughly three hundred and forty calories.",
      false,
      1000,
      2500,
    ),
    false,
  );

  // Single-submit guard blocks rapid duplicate submissions
  const guard = createVoiceSubmitGuard(4000);
  assert.equal(guard.shouldSubmit("Masala Dosa nutrition", 1000), true);
  assert.equal(guard.shouldSubmit("masala dosa nutrition!", 1500), false);
  assert.equal(guard.shouldSubmit("Masala Dosa nutrition", 6000), true);
});

test("8. Tool-only get_dish_nutrition stream ALWAYS synthesizes meaningful nutrition text", async () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const src = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        enc.encode(`9:${JSON.stringify({ toolCallId: "gn1", toolName: "get_dish_nutrition", args: { dishQuery: "Dal Makhani" } })}\n`),
      );
      controller.enqueue(
        enc.encode(
          `a:${JSON.stringify({
            toolCallId: "gn1",
            result: {
              ok: true,
              nutrition: buildAuthoritativeNutritionRecord({
                dishId: "D0501",
                restaurantId: "R021",
                name: "Dal Makhani (Regular)",
                restaurantName: "North Kitchen",
              }),
            },
          })}\n`,
        ),
      );
      controller.close();
    },
  });
  const reader = createGroundedResponseStream(src).getReader();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  assert.match(out, /Dal Makhani \(Regular\)/);
  assert.match(out, /11–16g protein/);
  assert.match(out, /not lab-verified/i);
});
