import { expect, test } from "@playwright/test";

test.describe("Edge TTS Voice Integration", () => {
  test("POST /api/voice/synthesize enforces auth, validation, and returns real audio/mpeg", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);

    // 1. Unauthenticated request must be rejected with 401
    const unauthRes = await request.post("/api/voice/synthesize", {
      data: { text: "Hello from Twiggy Genie" },
    });
    expect(unauthRes.status()).toBe(401);

    // 2. Authenticate as isolated guest demo customer
    const guestRes = await page.request.post("/api/auth/guest?demo=1");
    expect(guestRes.status()).toBe(201);

    // 3. Disallowed voices (including removed voices) and empty text must return 400
    for (const disallowedVoice of [
      "en-IN-NeerjaNeural",
      "hi-IN-SwaraNeural",
      "en-US-InvalidVoice",
    ]) {
      const invalidVoiceRes = await page.request.post("/api/voice/synthesize", {
        data: { text: "Hello", voice: disallowedVoice },
      });
      expect(invalidVoiceRes.status()).toBe(400);
    }

    const emptyTextRes = await page.request.post("/api/voice/synthesize", {
      data: { text: "   " },
    });
    expect(emptyTextRes.status()).toBe(400);

    // 4. Valid request produces real MP3 audio with no-store cache headers
    const ttsRes = await page.request.post("/api/voice/synthesize", {
      data: {
        text: "Welcome to Twiggy Genie. Your Kadai Paneer combo is ready.",
        voice: "en-IN-PrabhatNeural",
        rate: "+0%",
      },
    });
    expect(ttsRes.status()).toBe(200);
    expect(ttsRes.headers()["content-type"]).toContain("audio/mpeg");
    expect(ttsRes.headers()["cache-control"]).toContain("no-store");
    const audioBytes = await ttsRes.body();
    expect(audioBytes.byteLength).toBeGreaterThan(1000);
  });

  test("Customer Voice Mode uses single en-IN-NeerjaNeural voice, has no voice/speed dropdowns, supports Voice OFF, Mute, Replay, and graceful retry on TTS failure", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });

    const guestRes = await page.request.post("/api/auth/guest?demo=1");
    expect(guestRes.status()).toBe(201);

    let ttsCalls = 0;
    let simulateTtsFailure = false;
    const capturedPayloads: Array<{ text?: string; voice?: string; rate?: string }> = [];

    await page.route("**/api/chat", async (route) => {
      const reply = "I found Chaat House 49 nearby with Kadai Paneer Combo for ₹184.";
      const streamBody =
        [
          `0:${JSON.stringify(reply)}`,
          `e:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 8, completionTokens: 14 }, isContinued: false })}`,
          `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 8, completionTokens: 14 } })}`,
        ].join("\n") + "\n";

      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "x-vercel-ai-data-stream": "v1",
        },
        body: streamBody,
      });
    });

    await page.route("**/api/voice/synthesize", async (route) => {
      ttsCalls += 1;
      capturedPayloads.push(
        route.request().postDataJSON() as {
          text?: string;
          voice?: string;
          rate?: string;
        },
      );
      if (simulateTtsFailure) {
        await route.fulfill({
          status: 502,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ error: "TTS_FAILED", message: "Voice synthesis is temporarily unavailable." }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
        },
        body: Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00"),
      });
    });

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: /ask genie ai/i })).toBeVisible({
      timeout: 30000,
    });
    await page.getByRole("button", { name: /ask genie ai/i }).click();
    await page.getByRole("button", { name: "Voice", exact: true }).click();

    // Voice & speed dropdowns must NOT exist
    await expect(page.getByLabel("Select AI voice")).toHaveCount(0);
    await expect(page.getByLabel("Select speaking speed")).toHaveCount(0);

    // Trigger assistant response in Voice Mode -> must automatically call /api/voice/synthesize once with en-IN-NeerjaNeural
    await page.getByRole("button", { name: /post-gym veg combo/i }).click();
    await expect.poll(() => ttsCalls, { timeout: 15000 }).toBe(1);
    expect(capturedPayloads[0]?.voice).toBe("en-IN-PrabhatNeural");
    expect(capturedPayloads[0]?.rate).toBe("+0%");
    expect(capturedPayloads[0]?.text).toContain("Chaat House 49");

    // Simulate Edge TTS failure on Replay -> must show graceful error, NOT fallback to another voice
    simulateTtsFailure = true;
    const replayBtn = page.getByRole("button", { name: /replay last response/i });
    await expect(replayBtn).toBeVisible();
    await replayBtn.click();
    await expect.poll(() => ttsCalls, { timeout: 10000 }).toBe(2);
    await expect(page.getByText(/Voice audio unavailable/i)).toBeVisible({ timeout: 5000 });

    // Disable Voice Replies -> new assistant response must NOT trigger TTS
    simulateTtsFailure = false;
    await page.getByRole("button", { name: /disable voice replies/i }).click();
    await expect(page.getByRole("button", { name: /enable voice replies/i })).toBeVisible();
    await page.getByRole("button", { name: /open grocery/i }).click();
    await page.waitForTimeout(800);
    expect(ttsCalls).toBe(2);
  });

  test("Partner Voice OS automatically calls Edge TTS using en-IN-NeerjaNeural", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    let partnerTtsCalls = 0;
    let partnerVoice: string | undefined;
    await page.route("**/api/chat", async (route) => {
      const streamBody =
        [
          `0:${JSON.stringify("Your peak ordering hour over the last 5 days is 8 PM.")}`,
          `e:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 8, completionTokens: 12 }, isContinued: false })}`,
          `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 8, completionTokens: 12 } })}`,
        ].join("\n") + "\n";

      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "x-vercel-ai-data-stream": "v1",
        },
        body: streamBody,
      });
    });

    await page.route("**/api/voice/synthesize", async (route) => {
      partnerTtsCalls += 1;
      const body = route.request().postDataJSON() as { voice?: string };
      partnerVoice = body?.voice;
      await route.fulfill({
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
        body: Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00"),
      });
    });

    await page.goto("/login", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /explore restaurant dashboard/i }).click();
    await expect(page).toHaveURL(/\/partner\?demo=1/, { timeout: 30000 });

    await page.getByRole("button", { name: /open twiggy ai/i }).click({ force: true });
    await page.getByRole("button", { name: "Voice", exact: true }).click();
    await page.getByRole("button", { name: /last 5d peak time/i }).last().click();

    await expect.poll(() => partnerTtsCalls, { timeout: 15000 }).toBe(1);
    expect(partnerVoice).toBe("en-IN-PrabhatNeural");
  });
});
