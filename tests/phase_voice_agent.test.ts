import assert from "node:assert/strict";
import test from "node:test";
import { canTransitionPartnerOrder } from "../src/lib/partner-lifecycle";
import {
  classifyVoiceActionSafety,
  resolveOrderReference,
  resolveSemanticNavTarget,
  VOICE_NAV_REGISTRY,
} from "../src/lib/voice-control";

test("VOICE_NAV_REGISTRY resolves partner and customer routes and enforces role scope", () => {
  const partnerOrders = resolveSemanticNavTarget("orders", true);
  assert.equal(partnerOrders?.id, "partner_orders");
  assert.equal(partnerOrders?.tab, "orders");

  const customerOrders = resolveSemanticNavTarget("order history", false);
  assert.equal(customerOrders?.id, "customer_orders");

  // Customer cannot resolve partner-only routes
  const blockedPartnerNav = resolveSemanticNavTarget("partner_analytics", false);
  assert.equal(blockedPartnerNav, null);

  assert.ok(VOICE_NAV_REGISTRY.length >= 12);
});

test("classifyVoiceActionSafety enforces Category A/B/C boundaries", () => {
  assert.equal(classifyVoiceActionSafety("navigate_app"), "A_READ_ONLY");
  assert.equal(classifyVoiceActionSafety("get_partner_analytics"), "A_READ_ONLY");
  assert.equal(classifyVoiceActionSafety("control_analytics_view"), "B_REVERSIBLE");
  assert.equal(classifyVoiceActionSafety("place_order"), "C_CONSEQUENTIAL");
  assert.equal(classifyVoiceActionSafety("cancel_order"), "C_CONSEQUENTIAL");
  assert.equal(classifyVoiceActionSafety("partner_order_action"), "C_CONSEQUENTIAL");
});

test("resolveOrderReference resolves direct IDs, ordinals, and flags ambiguous pronouns", () => {
  const sampleOrders = [
    { id: "DEMO-ORD-101", status: "PLACED" },
    { id: "DEMO-ORD-102", status: "PREPARING" },
    { id: "DEMO-ORD-103", status: "ACCEPTED" },
  ];

  const byId = resolveOrderReference(sampleOrders, "102");
  assert.equal(byId.resolved, true);
  if (byId.resolved) assert.equal(byId.order.id, "DEMO-ORD-102");

  const second = resolveOrderReference(sampleOrders, "open the second one");
  assert.equal(second.resolved, true);
  if (second.resolved) assert.equal(second.order.id, "DEMO-ORD-102");

  // Ambiguous pronoun without prior context asks for clarification
  const ambiguous = resolveOrderReference(sampleOrders, "mark it ready", null);
  assert.equal(ambiguous.resolved, false);
  if (!ambiguous.resolved) {
    assert.equal(ambiguous.ambiguous, true);
    assert.equal(ambiguous.candidates.length, 3);
  }

  // With remembered context, pronoun resolves cleanly
  const remembered = resolveOrderReference(sampleOrders, "mark it ready", "DEMO-ORD-102");
  assert.equal(remembered.resolved, true);
  if (remembered.resolved) {
    assert.equal(
      canTransitionPartnerOrder(remembered.order.status as never, "READY_FOR_PICKUP"),
      true,
    );
    assert.equal(
      canTransitionPartnerOrder("DELIVERED", "PREPARING"),
      false,
    );
  }
});
