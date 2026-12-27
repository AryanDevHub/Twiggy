import assert from "node:assert/strict";
import test from "node:test";
import {
  CreateDishInputSchema,
  UpdateDishInputSchema,
  canRoleMutateDishPayload,
} from "../src/lib/partner-menu";
import { UpdatePartnerProfileSchema } from "../src/lib/partner-profile";

test("partner dish validation: rejects invalid prices, non-veg jainFriendly, and normalizes allergens", () => {
  assert.equal(
    CreateDishInputSchema.safeParse({
      name: "Bad Zero Price",
      vegType: "veg",
      price: 0,
    }).success,
    false,
  );
  assert.equal(
    CreateDishInputSchema.safeParse({
      name: "Negative Price",
      vegType: "veg",
      price: -50,
    }).success,
    false,
  );
  assert.equal(
    CreateDishInputSchema.safeParse({
      name: "Unreasonable Price",
      vegType: "veg",
      price: 999999,
    }).success,
    false,
  );
  assert.equal(
    CreateDishInputSchema.safeParse({
      name: "Chicken Jain",
      vegType: "nonveg",
      jainFriendly: true,
      price: 250,
    }).success,
    false,
  );

  const valid = CreateDishInputSchema.safeParse({
    name: "Paneer Tikka",
    category: "Starters",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["Dairy", "Peanut"],
    price: 280,
    prepMinutes: 18,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.deepEqual(valid.data.allergens, ["dairy", "peanut"]);
  }
});

test("action-specific dish permissions: STAFF may only toggle availability", () => {
  const availOnly = UpdateDishInputSchema.parse({ isAvailable: false });
  assert.equal(canRoleMutateDishPayload("STAFF", availOnly), true);
  assert.equal(canRoleMutateDishPayload("MANAGER", availOnly), true);
  assert.equal(canRoleMutateDishPayload("OWNER", availOnly), true);

  const priceChange = UpdateDishInputSchema.parse({ price: 999, isAvailable: true });
  assert.equal(canRoleMutateDishPayload("STAFF", priceChange), false);
  assert.equal(canRoleMutateDishPayload("MANAGER", priceChange), true);
  assert.equal(canRoleMutateDishPayload("OWNER", priceChange), true);
});

test("partner profile validation: enforces openHours/phone and rejects forbidden admin fields", () => {
  assert.equal(
    UpdatePartnerProfileSchema.safeParse({
      openHours: "09:00-23:00",
      phone: "+91 9876543210",
      isOpen: true,
    }).success,
    true,
  );

  // Invalid openHours
  assert.equal(
    UpdatePartnerProfileSchema.safeParse({
      openHours: "9am to 11pm",
    }).success,
    false,
  );

  // Forbidden platform/admin fields rejected via .strict()
  assert.equal(
    UpdatePartnerProfileSchema.safeParse({
      name: "Legit Name",
      commissionBps: 0,
    }).success,
    false,
  );
  assert.equal(
    UpdatePartnerProfileSchema.safeParse({
      isDemoTemplate: false,
    }).success,
    false,
  );
});
