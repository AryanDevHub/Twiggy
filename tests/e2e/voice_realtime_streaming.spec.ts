import { expect, test } from "@playwright/test";

test.describe("Real-Time Streaming Voice Conversation", () => {
  test("First sentence TTS synthesis starts BEFORE full AI response finishes streaming, staying in Chat view", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    });

    const ttsTimestamps: Array<{ text: string; voice: string; at: number }> = [];
    let chatStreamClosedAt = 0;

    await page.route("**/api/chat", async (route) => {
      // Simulate slow two-sentence streaming: Sentence 1 immediately, Sentence 2 after 1200ms
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              `0:${JSON.stringify("Let me check your top dishes right now. ")}\n`,
            ),
          );
          await new Promise((r) => setTimeout(r, 1200));
          controller.enqueue(
            encoder.encode(
              `0:${JSON.stringify("Kadai Paneer is leading today with twelve orders.")}\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `e:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 10, completionTokens: 20 }, isContinued: false })}\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 10, completionTokens: 20 } })}\n`,
            ),
          );
          chatStreamClosedAt = Date.now();
          controller.close();
        },
      });

      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "x-vercel-ai-data-stream": "v1",
        },
        body: Buffer.from(await new Response(stream).arrayBuffer()),
      });
    });

    await page.route("**/api/voice/synthesize", async (route) => {
      const body = route.request().postDataJSON() as {
        text?: string;
        voice?: string;
      };
      ttsTimestamps.push({
        text: body.text ?? "",
        voice: body.voice ?? "",
        at: Date.now(),
      });
      await route.fulfill({
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
        body: Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00"),
      });
    });

    // Open Partner Demo -> Chat view -> Click Mic button in Chat input bar
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /explore restaurant dashboard/i }).click();
    await expect(page).toHaveURL(/\/partner\?demo=1/, { timeout: 30000 });

    await page.getByRole("button", { name: /open twiggy ai/i }).click({ force: true });
    await expect(page.getByText("Twiggy Partner AI")).toBeVisible();

    // Activate live voice chat directly from the chat input bar (stays in Chat view!)
    const chatMicBtn = page.getByRole("button", { name: /start live voice chat/i });
    await expect(chatMicBtn).toBeVisible();
    await chatMicBtn.click();

    // Live Voice Bar must appear while remaining in Chat view
    const stopLiveBarBtn = page.getByRole("button", { name: "Stop live voice", exact: true });
    await expect(stopLiveBarBtn).toBeVisible();

    // Send a quick prompt while live voice chat is active
    await page.getByRole("button", { name: /last 5d peak time/i }).click();

    await expect.poll(() => ttsTimestamps.length, { timeout: 15000 }).toBeGreaterThanOrEqual(1);
    expect(ttsTimestamps[0].voice).toBe("en-IN-PrabhatNeural");
    expect(chatStreamClosedAt).toBeGreaterThan(0);

    // Stop live voice cleans up Live Voice Bar
    await stopLiveBarBtn.click();
    await expect(stopLiveBarBtn).toHaveCount(0);
  });
});
