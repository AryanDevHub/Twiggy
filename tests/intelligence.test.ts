import test from "node:test";
import assert from "node:assert/strict";
import {
  detectLanguage,
  estimateCartNutrition,
  rankDishesForContext,
} from "../src/lib/intelligence";

test("detectLanguage distinguishes English, Hinglish, and Devanagari Hindi", () => {
  assert.equal(detectLanguage("Show me a light lunch under 300"), "en");
  assert.equal(
    detectLanguage("bhai bhut bhuk lagi h abhi gym se aaya hu"),
    "hinglish",
  );
  assert.equal(
    detectLanguage("मुझे बारिश में कुछ गरम और हेल्दी खाना चाहिए"),
    "hi",
  );
});

test("estimateCartNutrition returns null on empty cart and sums quantity-weighted integer ranges", () => {
  assert.equal(estimateCartNutrition([]), null);

  const est = estimateCartNutrition([
    { name: "Idli Sambar", vegType: "veg", quantity: 2 },
    { name: "Paneer Tikka Salad", vegType: "veg", quantity: 1 },
  ]);

  assert.ok(est);
  assert.equal(est.itemCount, 3);
  assert.ok(Number.isInteger(est.minKcal));
  assert.ok(Number.isInteger(est.maxKcal));
  assert.ok(est.minKcal < est.maxKcal);
  assert.match(est.kcalLabel, /^~\d+–\d+ kcal est\.$/);
  assert.match(est.disclaimer, /illustrative estimate/i);
});

test("rankDishesForContext never allows hard-blocked dishes regardless of rating or price", () => {
  const dishes = [
    {
      id: "D_BLOCKED",
      name: "Peanut Chikki",
      vegType: "veg",
      spiceLevel: 0,
      price: 50,
      prepMinutes: 5,
      rating: 5.0,
      safeForUser: false,
    },
    {
      id: "D_SAFE_FAST",
      name: "Paneer Tikka Salad",
      vegType: "veg",
      spiceLevel: 1,
      price: 220,
      prepMinutes: 12,
      estimatedEtaMinutes: 22,
      rating: 4.7,
      fitnessTags: ["high_protein", "light_meal"],
      safeForUser: true,
    },
    {
      id: "D_SAFE_SLOW",
      name: "Veg Dum Biryani",
      vegType: "veg",
      spiceLevel: 3,
      price: 380,
      prepMinutes: 30,
      estimatedEtaMinutes: 46,
      rating: 4.0,
      safeForUser: true,
    },
  ];

  const ranked = rankDishesForContext(dishes, {
    budget: 300,
    context: { fuelMode: "post_workout", caloriesRemaining: 400 },
  });

  assert.equal(
    ranked.some((r) => r.dish.id === "D_BLOCKED"),
    false,
    "Blocked dish must NEVER appear in ranked results",
  );
  assert.equal(ranked[0].dish.id, "D_SAFE_FAST");
  assert.match(ranked[0].explanation, /Ranked high:/);
  assert.match(ranked[0].explanation, /within ₹300 budget/);
});
