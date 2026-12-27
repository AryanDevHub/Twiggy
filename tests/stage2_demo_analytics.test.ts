import assert from "node:assert/strict";
import test from "node:test";
import {
  DemoPartnerInitSchema,
  DemoSessionMutationSchema,
  buildInitialDemoOrdersState,
} from "../src/lib/partner-demo";

test("partner demo initialization & mutation schemas validate realistic restaurant data and optimistic version", () => {
  const validInit = DemoPartnerInitSchema.safeParse({
    restaurantName: "Saffron & Clay Kitchen",
    ownerName: "Vikramaditya Rao",
    phone: "+91 80 4000 1234",
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar",
    cuisine: "North Indian, Tandoor",
    description: "Wood-fired tandoor and slow-cooked curries in Indiranagar.",
    openHours: "10:00-23:30",
    fssaiNumber: "11223344556677",
    initialMenu: [
      { name: "Smoked Paneer Tikka", category: "Starters", price: 280, vegType: "veg", jainFriendly: false },
    ],
  });
  assert.equal(validInit.success, true);

  const orders = buildInitialDemoOrdersState("Saffron & Clay Kitchen");
  assert.equal(orders.orders.length, 18);
  assert.equal(orders.orders[0].isDemoSimulated, true);

  assert.equal(
    DemoSessionMutationSchema.safeParse({ expectedVersion: 0 }).success,
    false,
  );
  assert.equal(
    DemoSessionMutationSchema.safeParse({
      expectedVersion: 1,
      ordersState: orders,
    }).success,
    true,
  );
});
