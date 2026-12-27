import assert from "node:assert/strict";
import test from "node:test";
import { CreateNotificationSchema } from "../src/lib/notifications";

test("CreateNotificationSchema enforces userId, eventKey, title, and message bounds", () => {
  assert.equal(
    CreateNotificationSchema.safeParse({
      userId: "u1",
      type: "ORDER_PLACED",
      title: "Order Placed",
      message: "Your order #123 has been placed.",
      orderId: "ord_123",
      eventKey: "order:ord_123:PLACED",
    }).success,
    true,
  );

  assert.equal(
    CreateNotificationSchema.safeParse({
      userId: "u1",
      type: "ORDER_PLACED",
      title: "x",
      message: "y",
      eventKey: "ab",
    }).success,
    false,
  );
});
