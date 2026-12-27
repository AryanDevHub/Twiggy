import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  attemptPartnerSettlementPayout,
  canTransitionPaymentIntent,
  isLivePaymentConfigured,
  verifyWebhookSignature,
} from "../src/lib/payments";

test("verifyWebhookSignature validates genuine HMAC-SHA256 and rejects tampered payloads", () => {
  const secret = "test_webhook_secret_123";
  const payload = JSON.stringify({
    eventId: "evt_1",
    eventType: "payment.captured",
    providerOrderId: "rzp_ord_1",
    amountPaise: 50000,
  });

  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  assert.equal(verifyWebhookSignature(payload, sig, secret), true);
  assert.equal(verifyWebhookSignature(payload + " ", sig, secret), false);
  assert.equal(verifyWebhookSignature(payload, "deadbeef", secret), false);
  assert.equal(verifyWebhookSignature(payload, null, secret), false);
});

test("canTransitionPaymentIntent enforces strict payment lifecycle state machine", () => {
  assert.equal(canTransitionPaymentIntent("CREATED", "CAPTURED"), true);
  assert.equal(canTransitionPaymentIntent("CAPTURED", "REFUNDED"), true);
  assert.equal(canTransitionPaymentIntent("FAILED", "CAPTURED"), false);
  assert.equal(canTransitionPaymentIntent("REFUNDED", "CAPTURED"), false);
});

test("live payment mode stays disabled without credentials and payout boundary never claims real transfer", () => {
  assert.equal(isLivePaymentConfigured(), false);
  const payout = attemptPartnerSettlementPayout();
  assert.equal(payout.executed, false);
  assert.equal(payout.isSimulated, true);
});
