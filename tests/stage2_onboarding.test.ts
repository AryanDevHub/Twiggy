import assert from "node:assert/strict";
import test from "node:test";
import {
  AdminReviewApplicationSchema,
  RestaurantApplicationInputSchema,
  canSubmitPartnerApplication,
} from "../src/lib/partner-onboarding";

test("partner onboarding validation: enforces 14-digit FSSAI, valid dishes, and demo/guest isolation", () => {
  const demoBlocked = canSubmitPartnerApplication({
    id: "u_demo",
    isDemo: true,
    isGuest: true,
  });
  assert.equal(demoBlocked.allowed, false);
  if (!demoBlocked.allowed) {
    assert.equal(demoBlocked.code, "DEMO_PRODUCTION_ISOLATION");
  }

  const realAllowed = canSubmitPartnerApplication({
    id: "u_real",
    isDemo: false,
    isGuest: false,
  });
  assert.equal(realAllowed.allowed, true);

  const badFssai = RestaurantApplicationInputSchema.safeParse({
    restaurantName: "Spice Courtyard",
    ownerName: "Aryan",
    phone: "+91 9876543210",
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar",
    cuisine: "North Indian",
    description: "Authentic wood-fired tandoor and curries.",
    openHours: "10:00-23:00",
    fssaiNumber: "12345",
    initialMenu: [
      { name: "Paneer Tikka", vegType: "veg", price: 280 },
    ],
  });
  assert.equal(badFssai.success, false);

  const validApp = RestaurantApplicationInputSchema.safeParse({
    restaurantName: "Spice Courtyard",
    ownerName: "Aryan",
    phone: "+91 9876543210",
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar",
    cuisine: "North Indian",
    description: "Authentic wood-fired tandoor and curries.",
    openHours: "10:00-23:00",
    fssaiNumber: "12345678901234",
    initialMenu: [
      { name: "Paneer Tikka", vegType: "veg", price: 280, jainFriendly: true },
    ],
  });
  assert.equal(validApp.success, true);

  assert.equal(
    AdminReviewApplicationSchema.safeParse({ action: "APPROVE" }).success,
    true,
  );
  assert.equal(
    AdminReviewApplicationSchema.safeParse({ action: "INVALID" }).success,
    false,
  );
});
