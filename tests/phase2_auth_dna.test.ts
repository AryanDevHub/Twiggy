import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/lib/password";
import {
  computeDecayedConfidence,
  confidenceFromCount,
} from "../src/lib/personalization";
import { rankDishesForContext } from "../src/lib/intelligence";

test("scrypt password hashing verifies correct password and rejects wrong password", () => {
  const hash = hashPassword("GenieDemo@2026");
  assert.ok(hash.includes(":"));
  assert.notEqual(hash, "GenieDemo@2026");
  assert.equal(verifyPassword("GenieDemo@2026", hash), true);
  assert.equal(verifyPassword("WrongPassword", hash), false);
  assert.equal(verifyPassword("anything", null), false);
});

test("confidence weighting favors repeated & recent interactions over stale single orders", () => {
  const single = confidenceFromCount(1, false);
  const repeated = confidenceFromCount(5, false);
  assert.ok(single < 0.5, "single unusual order should not dominate profile");
  assert.ok(repeated > single, "repeated orders raise confidence");
  assert.equal(confidenceFromCount(1, true), 1.0);

  const now = new Date();
  const oldDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const recent = computeDecayedConfidence({
    baseConfidence: 0.85,
    lastObservedAt: now,
    isExplicit: false,
    now,
  });
  const stale = computeDecayedConfidence({
    baseConfidence: 0.85,
    lastObservedAt: oldDate,
    isExplicit: false,
    now,
  });
  const explicitOld = computeDecayedConfidence({
    baseConfidence: 1.0,
    lastObservedAt: oldDate,
    isExplicit: true,
    now,
  });

  assert.ok(recent > stale, "recent inferred preference weighs more than stale");
  assert.equal(explicitOld, 1.0, "explicit preferences do not decay");
});

test("Taste DNA boosts repeated paneer preference, suppresses explicit dislikes, and honors personalization toggle", () => {
  const dishes = [
    {
      id: "D1",
      name: "Veg Pulao",
      vegType: "veg",
      spiceLevel: 1,
      price: 220,
      prepMinutes: 20,
      rating: 4.5,
      safeForUser: true,
      restaurantOpen: true,
    },
    {
      id: "D2",
      name: "Paneer Butter Masala",
      vegType: "veg",
      spiceLevel: 2,
      price: 240,
      prepMinutes: 20,
      rating: 4.4,
      safeForUser: true,
      restaurantOpen: true,
    },
  ];

  // 1. Baseline (no preferences): Veg Pulao wins on higher rating + lower price
  const baseRank = rankDishesForContext(dishes, { budget: 500 });
  assert.equal(baseRank[0].dish.id, "D1");

  // 2. Repeated inferred paneer preference boosts Paneer Butter Masala to #1
  const learnedRank = rankDishesForContext(dishes, {
    budget: 500,
    personalizationEnabled: true,
    tastePreferences: [
      { kind: "dish", value: "paneer butter masala", isExplicit: false, effectiveConfidence: 0.78 },
    ],
  });
  assert.equal(learnedRank[0].dish.id, "D2");
  assert.match(learnedRank[0].explanation, /paneer butter masala/i);

  // 3. Explicit dislike suppresses paneer even if inferred preference is still present
  const dislikedRank = rankDishesForContext(dishes, {
    budget: 500,
    personalizationEnabled: true,
    tastePreferences: [
      { kind: "dish", value: "paneer butter masala", isExplicit: false, effectiveConfidence: 0.9 },
      { kind: "dislike", value: "paneer", isExplicit: true, effectiveConfidence: 1.0 },
    ],
  });
  assert.equal(dislikedRank[0].dish.id, "D1");
  assert.match(dislikedRank[1].explanation, /Suppressed: matches explicit dislike/i);

  // 4. Disabling personalization ignores inferred preferences, keeps explicit dislikes
  const disabledRank = rankDishesForContext(dishes, {
    budget: 500,
    personalizationEnabled: false,
    tastePreferences: [
      { kind: "dish", value: "paneer butter masala", isExplicit: false, effectiveConfidence: 0.9 },
    ],
  });
  assert.equal(disabledRank[0].dish.id, "D1");
});
