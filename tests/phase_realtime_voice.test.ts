import assert from "node:assert/strict";
import test from "node:test";
import {
  VoiceLatencyRecorder,
  computeLatencyPercentiles,
  computeTurnLatencies,
  extractCompletedSentences,
} from "@/lib/voice-latency";
import { SINGLE_TTS_VOICE, TtsServiceError, synthesizeSpeech, type TtsProvider } from "@/lib/tts";

test("extractCompletedSentences splits streaming text incrementally without duplicating or dropping words", () => {
  let offset = 0;
  const allSentences: string[] = [];

  // Chunk 1: incomplete sentence
  let res = extractCompletedSentences("Checking today's", offset, 12);
  assert.deepEqual(res.sentences, []);
  assert.equal(res.nextOffset, 0);

  // Chunk 2: first sentence completes while second is still streaming
  const buf2 = "Checking today's sales now. Your gross revenue is";
  res = extractCompletedSentences(buf2, offset, 12);
  assert.deepEqual(res.sentences, ["Checking today's sales now."]);
  offset = res.nextOffset;
  allSentences.push(...res.sentences);

  // Chunk 3: short fragment ("Ok.") groups with following sentence
  const buf3 = buf2 + " nine thousand rupees! Ok. Anything else you need?";
  res = extractCompletedSentences(buf3, offset, 12);
  assert.deepEqual(res.sentences, [
    "Your gross revenue is nine thousand rupees!",
    "Ok. Anything else you need?",
  ]);
  offset = res.nextOffset;
  allSentences.push(...res.sentences);

  assert.equal(
    allSentences.join(" "),
    "Checking today's sales now. Your gross revenue is nine thousand rupees! Ok. Anything else you need?",
  );
  assert.equal(offset, buf3.length);
});

test("VoiceLatencyRecorder computes per-turn latencies and P50/P95 percentiles", () => {
  const recorder = new VoiceLatencyRecorder();

  recorder.startTurn("t1", {
    speechStartAt: 100,
    speechEndAt: 500,
    finalTranscriptAt: 520,
    aiRequestStartAt: 525,
    firstTokenAt: 700,
    firstSentenceAt: 780,
    firstTtsRequestAt: 785,
    firstAudioBytesAt: 1050,
    firstPlaybackAt: 1100,
    toolStartAt: 600,
    toolEndAt: 690,
    completedAt: 1400,
  });

  const t1 = recorder.getTurn("t1");
  assert.ok(t1);
  assert.equal(t1.speechEndToFirstTokenMs, 200);
  assert.equal(t1.speechEndToFirstAudioMs, 600);
  assert.equal(t1.ttsGenerationMs, 265);
  assert.equal(t1.toolExecutionMs, 90);
  assert.equal(t1.totalTurnMs, 900);

  recorder.startTurn("t2", { speechEndAt: 1000, firstTokenAt: 1300, firstPlaybackAt: 1900 });
  recorder.startTurn("t3", { speechEndAt: 2000, firstTokenAt: 2150, firstPlaybackAt: 2500 });

  const summary = recorder.getSummary();
  assert.equal(summary.count, 3);
  assert.equal(summary.p50FirstAudioMs, 600);
  assert.equal(summary.p95FirstAudioMs, 900);
  assert.equal(summary.p50FirstTokenMs, 200);
  assert.equal(summary.p95FirstTokenMs, 300);

  const emptySummary = computeLatencyPercentiles([]);
  assert.equal(emptySummary.p50FirstAudioMs, null);
  assert.equal(computeTurnLatencies({ turnId: "x" }).totalTurnMs, null);
});

test("Sequential TTS queue preserves order and enforces single voice en-IN-PrabhatNeural", async () => {
  const spokenOrder: string[] = [];
  const mockProvider: TtsProvider = {
    name: "mock-stream-tts",
    async synthesize(input) {
      assert.equal(input.voice, SINGLE_TTS_VOICE);
      spokenOrder.push(input.text);
      return Buffer.from(`MP3:${input.text}`);
    },
  };

  await synthesizeSpeech({ text: "First sentence ready." }, undefined, mockProvider);
  await synthesizeSpeech({ text: "Second sentence ready." }, undefined, mockProvider);
  assert.deepEqual(spokenOrder, ["First sentence ready.", "Second sentence ready."]);

  await assert.rejects(
    () =>
      synthesizeSpeech(
        { text: "Test", voice: "en-IN-NeerjaNeural" },
        undefined,
        mockProvider,
      ),
    (err: unknown) => err instanceof TtsServiceError && err.status === 400,
  );
});
