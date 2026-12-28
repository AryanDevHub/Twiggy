import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isOfficialCatalogRestaurantId } from "../src/lib/commerce";

test("isOfficialCatalogRestaurantId retains all 120 official R001-R120 IDs", () => {
  const restaurants = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "restaurants.json"), "utf8"),
  ) as Array<{ id: string }>;
  assert.equal(restaurants.length, 120);
  const rejected = restaurants.filter((r) => !isOfficialCatalogRestaurantId(r.id));
  assert.deepEqual(rejected, [], `Official IDs wrongly excluded: ${rejected.map((r) => r.id).join(", ")}`);
});

test("isOfficialCatalogRestaurantId excludes demo, staging, finance, partner, and malformed IDs", () => {
  const excluded = [
    "R_DEMO_TEMPLATE",
    "R_DEMO_abc123",
    "R_FIN_stg_1798308825653",
    "R_P_D363C235",
    "R001_EXTRA",
    "R120_",
    "PARTNER_001",
    "REST_R001",
    "r001",
    "R",
    "",
    "R12a",
  ];
  for (const id of excluded) {
    assert.equal(isOfficialCatalogRestaurantId(id), false, `Expected "${id}" to be excluded`);
  }
});
