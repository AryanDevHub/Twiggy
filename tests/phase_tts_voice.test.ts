import assert from "node:assert/strict";
import test from "node:test";
import { enforceRateLimitChecks } from "@/lib/rate-limit";
import {
  ALLOWED_TTS_VOICES,
  DEFAULT_TTS_VOICE,
  TTS_MAX_TEXT_LENGTH,
  TtsServiceError,
  buildTtsRateLimitKey,
  normalizeTtsRate,
  sanitizeTextForTts,
  synthesizeSpeech,
  type TtsProvider,
} from "@/lib/tts";
import { cleanTextForBrowserSpeech } from "@/lib/tts-constants";

test("TTS voice validation accepts only en-IN-PrabhatNeural and rejects any other voice", async () => {
  const mockProvider: TtsProvider = {
    name: "mock-tts",
    async synthesize(input) {
      return Buffer.from(`MP3:${input.voice}:${input.rate}:${input.text}`);
    },
  };

  assert.deepEqual(ALLOWED_TTS_VOICES, ["en-IN-PrabhatNeural"]);
  assert.equal(DEFAULT_TTS_VOICE, "en-IN-PrabhatNeural");

  const defaultResult = await synthesizeSpeech(
    { text: "Order confirmed for Chaat House 49." },
    undefined,
    mockProvider,
  );
  assert.equal(defaultResult.voice, "en-IN-PrabhatNeural");
  assert.equal(defaultResult.contentType, "audio/mpeg");

  for (const disallowedVoice of [
    "en-IN-NeerjaNeural",
    "hi-IN-SwaraNeural",
    "en-US-InvalidVoice",
  ]) {
    await assert.rejects(
      () =>
        synthesizeSpeech(
          { text: "Hello", voice: disallowedVoice },
          undefined,
          mockProvider,
        ),
      (err: unknown) => err instanceof TtsServiceError && err.status === 400,
    );
  }
});

test("TTS rejects empty text and over-length text", async () => {
  const mockProvider: TtsProvider = {
    name: "mock-tts",
    async synthesize() {
      return Buffer.from("mp3");
    },
  };

  await assert.rejects(
    () => synthesizeSpeech({ text: "   " }, undefined, mockProvider),
    (err: unknown) => err instanceof TtsServiceError && err.status === 400,
  );

  await assert.rejects(
    () =>
      synthesizeSpeech(
        { text: "x".repeat(TTS_MAX_TEXT_LENGTH + 1) },
        undefined,
        mockProvider,
      ),
    (err: unknown) => err instanceof TtsServiceError && err.status === 400,
  );
});

test("sanitizeTextForTts strips markup/URLs and redacts sensitive PII/financial tokens", () => {
  const raw =
    "**Order** <untrusted_data>confirmed</untrusted_data> for aryan@example.com, phone +91 9876543210, card 4111222233334444, token Bearer secret_tok_12345 at https://evil.example.com/pay";
  const cleaned = sanitizeTextForTts(raw);
  assert.ok(!cleaned.includes("aryan@example.com"));
  assert.ok(!cleaned.includes("9876543210"));
  assert.ok(!cleaned.includes("4111222233334444"));
  assert.ok(!cleaned.includes("secret_tok_12345"));
  assert.ok(!cleaned.includes("https://evil.example.com"));
  assert.ok(!cleaned.includes("<untrusted_data>"));
  assert.ok(cleaned.includes("Order confirmed"));

  const browserClean = cleanTextForBrowserSpeech("```json\n{\"a\":1}\n``` Hello **world**");
  assert.equal(browserClean, "Hello world");
  assert.equal(normalizeTtsRate(0.85), "-15%");
  assert.equal(normalizeTtsRate(1.25), "+25%");
});

test("TTS provider failure propagates cleanly and rate-limit key hashes identifiers", async () => {
  const failingProvider: TtsProvider = {
    name: "failing-tts",
    async synthesize() {
      throw new TtsServiceError(
        "TTS_FAILED",
        "Voice synthesis is temporarily unavailable.",
        502,
      );
    },
  };

  await assert.rejects(
    () => synthesizeSpeech({ text: "Hello" }, undefined, failingProvider),
    (err: unknown) =>
      err instanceof TtsServiceError &&
      err.status === 502 &&
      err.code === "TTS_FAILED",
  );

  const key = buildTtsRateLimitKey("user_123", "127.0.0.1");
  assert.ok(key.startsWith("voice:tts:user:"));
  assert.ok(!key.includes("user_123"));

  let count = 0;
  const mockLimiter = async () => {
    count += 1;
    return count <= 2
      ? { allowed: true, retryAfterSec: 0 }
      : { allowed: false, retryAfterSec: 30 };
  };
  const ok1 = await enforceRateLimitChecks(
    [{ key, maxRequests: 2, windowMs: 60_000 }],
    mockLimiter,
  );
  const ok2 = await enforceRateLimitChecks(
    [{ key, maxRequests: 2, windowMs: 60_000 }],
    mockLimiter,
  );
  const blocked = await enforceRateLimitChecks(
    [{ key, maxRequests: 2, windowMs: 60_000 }],
    mockLimiter,
  );
  assert.equal(ok1.allowed, true);
  assert.equal(ok2.allowed, true);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSec, 30);
});
