import assert from "node:assert/strict";
import test from "node:test";
import {
  computeUnitPriceInr,
  CustomizationGroupsSchema,
  validateAndPriceDishCustomizations,
} from "../src/lib/dish-variants";

const sampleGroups = [
  {
    id: "size",
    name: "Portion Size",
    required: true,
    minSelect: 1,
    maxSelect: 1,
    options: [
      { id: "reg", name: "Regular", pricePaise: 0, isAvailable: true },
      { id: "lrg", name: "Large", pricePaise: 8000, isAvailable: true },
    ],
  },
  {
    id: "addons",
    name: "Extra Toppings",
    required: false,
    minSelect: 0,
    maxSelect: 2,
    options: [
      { id: "cheese", name: "Extra Cheese", pricePaise: 4500, isAvailable: true },
      { id: "olives", name: "Black Olives", pricePaise: 3000, isAvailable: false },
    ],
  },
];

test("CustomizationGroupsSchema validates valid groups and rejects invalid min/max", () => {
  assert.equal(CustomizationGroupsSchema.safeParse(sampleGroups).success, true);
  assert.equal(
    CustomizationGroupsSchema.safeParse([
      { ...sampleGroups[0], minSelect: 2, maxSelect: 1 },
    ]).success,
    false,
  );
});

test("validateAndPriceDishCustomizations enforces required groups, availability, and integer paise totals", () => {
  // Missing required selection
  const missing = validateAndPriceDishCustomizations(sampleGroups, []);
  assert.equal(missing.valid, false);

  // Unavailable option
  const unavail = validateAndPriceDishCustomizations(sampleGroups, [
    { groupId: "size", optionId: "reg" },
    { groupId: "addons", optionId: "olives" },
  ]);
  assert.equal(unavail.valid, false);

  // Valid selection: Large (+8000 paise) + Extra Cheese (+4500 paise) = 12500 paise (₹125)
  const valid = validateAndPriceDishCustomizations(sampleGroups, [
    { groupId: "size", optionId: "lrg" },
    { groupId: "addons", optionId: "cheese" },
  ]);
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.extraPricePaise, 12500);
    assert.equal(computeUnitPriceInr(200, valid.extraPricePaise), 325);
  }
});

test("dishes without customizationGroups remain 100% backward compatible", () => {
  const res = validateAndPriceDishCustomizations(null, []);
  assert.equal(res.valid, true);
  if (res.valid) {
    assert.equal(res.extraPricePaise, 0);
    assert.equal(computeUnitPriceInr(240, res.extraPricePaise), 240);
  }
});
