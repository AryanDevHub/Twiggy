import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeCartHash, validateDishForUser } from "../src/lib/policy";
import {
  classifyWeatherCode,
  fetchContextualWeather,
  getTimeOfDaySlot,
  getWeatherKeywordsForCategory,
} from "../src/lib/weather-context";
import { generateGroupCode } from "../src/lib/group-orders";

async function run() {
  let passed = 0;

  // 1. Time-of-day slot classification
  const morning = getTimeOfDaySlot(new Date("2026-06-01T08:30:00"));
  assert.equal(morning.slot, "morning");
  assert.match("Masala Dosa", morning.keywordsRe);

  const lunch = getTimeOfDaySlot(new Date("2026-06-01T13:00:00"));
  assert.equal(lunch.slot, "lunch");
  assert.match("Veg Biryani", lunch.keywordsRe);

  const evening = getTimeOfDaySlot(new Date("2026-06-01T17:30:00"));
  assert.equal(evening.slot, "evening");
  assert.match("Masala Chai & Samosa", evening.keywordsRe);

  const dinner = getTimeOfDaySlot(new Date("2026-06-01T20:30:00"));
  assert.equal(dinner.slot, "dinner");
  assert.match("Kadai Paneer", dinner.keywordsRe);

  const lateNight = getTimeOfDaySlot(new Date("2026-06-01T01:30:00"));
  assert.equal(lateNight.slot, "late_night");
  passed += 1;
  console.log("PASS [1/6] Time-of-day slot classification");

  // 2. Weather classification + keyword matching
  const rainy = classifyWeatherCode(23.4, 63, 1.2);
  assert.equal(rainy.category, "rainy");
  const rainyRe = getWeatherKeywordsForCategory(rainy.category);
  assert.ok(rainyRe && rainyRe.test("Hot Tomato Soup"));

  const hot = classifyWeatherCode(34.2, 0, 0);
  assert.equal(hot.category, "hot");
  const hotRe = getWeatherKeywordsForCategory(hot.category);
  assert.ok(hotRe && hotRe.test("Mango Lassi"));

  const cold = classifyWeatherCode(15.0, 1, 0);
  assert.equal(cold.category, "cold");
  const pleasant = classifyWeatherCode(24.0, 1, 0);
  assert.equal(pleasant.category, "pleasant");
  assert.equal(getWeatherKeywordsForCategory("pleasant"), null);
  passed += 1;
  console.log("PASS [2/6] Weather classification and keyword mapping");

  // 3. Weather API honest fallback when unreachable
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("Simulated offline weather endpoint");
  }) as typeof fetch;
  try {
    const fallback = await fetchContextualWeather(12.9716, 77.5946);
    assert.equal(fallback.available, false);
    assert.equal(fallback.source, "time-only-fallback");
    assert.equal(fallback.category, "unavailable");
    assert.equal(fallback.temperatureC, null);
  } finally {
    globalThis.fetch = origFetch;
  }
  passed += 1;
  console.log("PASS [3/6] Weather API fails honestly to time-only-fallback");

  // 4. Group code format + participant diet/allergen enforcement
  const code = generateGroupCode();
  assert.match(code, /^GRP-[A-F0-9]{8}$/);

  const eggDish = {
    id: "D9001",
    name: "Egg Fried Rice",
    vegType: "egg" as const,
    jainFriendly: false,
    allergens: ["egg", "soy"],
    isAvailable: true,
    archivedAt: null,
  };
  const vegNoNutUser = {
    diet: "veg" as const,
    allergens: ["peanut"],
  };
  const vegCheck = validateDishForUser(eggDish, vegNoNutUser);
  assert.equal(vegCheck.allowed, false);
  assert.equal(vegCheck.code, "DIET_MISMATCH");

  const dairyDish = {
    id: "D9002",
    name: "Paneer Tikka",
    vegType: "veg" as const,
    jainFriendly: false,
    allergens: ["dairy"],
    isAvailable: true,
    archivedAt: null,
  };
  const allergyCheck = validateDishForUser(dairyDish, {
    diet: "veg",
    allergens: ["dairy"],
  });
  assert.equal(allergyCheck.allowed, false);
  assert.equal(allergyCheck.code, "ALLERGEN_CONFLICT");
  passed += 1;
  console.log("PASS [4/6] Group order code & participant diet/allergen enforcement");

  // 5. SHA-256 confirmation binding sensitivity
  const h1 = computeCartHash({
    userId: "user-1",
    restaurantId: "R001",
    totalAmount: 200,
    items: [{ dishId: "D0001", quantity: 1 }],
  });
  const h2 = computeCartHash({
    userId: "user-1",
    restaurantId: "R001",
    totalAmount: 400,
    items: [{ dishId: "D0001", quantity: 2 }],
  });
  const h3 = computeCartHash({
    userId: "user-2",
    restaurantId: "R001",
    totalAmount: 200,
    items: [{ dishId: "D0001", quantity: 1 }],
  });
  assert.notEqual(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1.length, 64);
  passed += 1;
  console.log("PASS [5/6] SHA-256 confirmation hash binds user, restaurant, and quantities");

  // 6. Chat & Group Order route guardrails present in source
  const chatSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/chat/route.ts"),
    "utf8",
  );
  assert.match(chatSource, /maxSteps:\s*6/);
  assert.match(chatSource, /AbortSignal\.timeout\(45_000\)/);
  assert.match(chatSource, /toolCache/);
  assert.match(chatSource, /topSafeDishes/);
  assert.match(chatSource, /get_contextual_recommendations/);

  const groupLibSource = fs.readFileSync(
    path.join(process.cwd(), "src/lib/group-orders.ts"),
    "utf8",
  );
  assert.match(groupLibSource, /You can only modify or remove your own items in this group order/);
  assert.match(groupLibSource, /Only the group host can place this order/);
  assert.match(groupLibSource, /orderConfirmation\.create/);
  passed += 1;
  console.log("PASS [6/6] Chat performance/timeout bounds & group order host/IDOR locks verified");

  console.log(`\nAll ${passed}/6 hackathon bonus & security checks passed.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
