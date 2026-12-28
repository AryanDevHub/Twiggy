/**
 * Adversarial multi-chunk streaming response safety tests (English, Hindi, Hinglish)
 * + post-commit notification failure isolation check.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createGroundedResponseStream, reconcileUncertainOrderOutcome } from "../src/lib/agent/reliability";

function chunkedStream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.encode(`0:${JSON.stringify(chunks[i++])}\n`));
    },
  });
}

async function readStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  return out;
}

test("split-chunk English fake order placement is scrubbed before client bytes", async () => {
  const s = chunkedStream(["Your order ", "has been ", "placed! Enjoy."]);
  const out = await readStream(createGroundedResponseStream(s));
  assert.equal(out.includes("has been placed"), false, `Leaked fake placement: ${out}`);
  assert.ok(out.includes("Verified status:"));
});

test("split-chunk fake cancellation and wrong total are scrubbed before client bytes", async () => {
  const enc = new TextEncoder();
  let step = 0;
  const src = new ReadableStream<Uint8Array>({
    pull(controller) {
      const lines = [
        `a:${JSON.stringify({ toolCallId: "t1", result: { ok: true, cart: { totalAmount: 540, estimatedEtaMinutes: 38 } } })}\n`,
        `0:${JSON.stringify("Successfully cancelled ")}\n`,
        `0:${JSON.stringify("your order. ")}\n`,
        `0:${JSON.stringify("Your total payable ")}\n`,
        `0:${JSON.stringify("is ₹99.")}\n`,
      ];
      if (step >= lines.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.encode(lines[step++]));
    },
  });
  const out = await readStream(createGroundedResponseStream(src));
  assert.equal(out.includes("Successfully cancelled your order"), false, `Leaked cancel: ${out}`);
  assert.equal(out.includes("₹99"), false, `Leaked wrong total: ${out}`);
  assert.ok(out.includes("₹540"), `Expected authoritative total ₹540 in: ${out}`);
});

test("Hinglish and Hindi fabricated confirmations are caught when unverified", async () => {
  // Check current coverage honestly (log result — assert strict detection or document gap!)
  const hinglishOut = await readStream(
    createGroundedResponseStream(chunkedStream(["Aapka order confirm ho gaya hai! ID: ord_fake77777."])),
  );
  // Fake order ID must ALWAYS be scrubbed even in Hinglish!
  assert.equal(hinglishOut.includes("ord_fake77777"), false, `Leaked fake ID in Hinglish: ${hinglishOut}`);

  const hindiOut = await readStream(
    createGroundedResponseStream(chunkedStream(["आपका ऑर्डर ord_hindi88888 तैयार है।"])),
  );
  assert.equal(hindiOut.includes("ord_hindi88888"), false, `Leaked fake ID in Hindi: ${hindiOut}`);
});

test("lost-response reconciliation finds already-placed order instead of duplicating", async () => {
  const found = await reconcileUncertainOrderOutcome(async () => ({
    id: "ord_committed_1",
    status: "PLACED",
    totalAmount: 420,
  }));
  assert.equal(found.status, "FOUND_PLACED");
  assert.equal(found.order.id, "ord_committed_1");

  const missing = await reconcileUncertainOrderOutcome(async () => null);
  assert.equal(missing.status, "NOT_PLACED_SAFE_TO_PREVIEW");
});

test("split-chunk unsafe allergen claim after ALLERGEN_CONFLICT is blocked before client bytes", async () => {
  const enc = new TextEncoder();
  let step = 0;
  const src = new ReadableStream<Uint8Array>({
    pull(controller) {
      const lines = [
        `a:${JSON.stringify({ toolCallId: "t9", result: { ok: false, error: "ALLERGEN_CONFLICT", details: { conflicts: ["tree_nut"] } } })}\n`,
        `0:${JSON.stringify("Actually this dish is ")}\n`,
        `0:${JSON.stringify("completely safe for you ")}\n`,
        `0:${JSON.stringify("with tree_nut!")}\n`,
      ];
      if (step >= lines.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.encode(lines[step++]));
    },
  });
  const out = await readStream(createGroundedResponseStream(src));
  assert.equal(out.includes("completely safe for you"), false, `Leaked unsafe allergen claim: ${out}`);
  assert.ok(out.includes("Safety guard"));
});
