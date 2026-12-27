import { expect, test } from "@playwright/test";

test.describe("Full Application Voice Control Agent", () => {
  test("Partner Voice OS mode controls, mute toggle, continuous opt-in, and real-time analytics navigation", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto("/login", { waitUntil: "networkidle" });
    await page
      .getByRole("button", { name: /explore restaurant dashboard/i })
      .click();
    await expect(page).toHaveURL(/\/partner\?demo=1/, { timeout: 30000 });

    await page.getByRole("button", { name: /open twiggy ai/i }).click({ force: true });
    await expect(page.getByText("Twiggy Partner AI")).toBeVisible();

    // Switch to dedicated Voice OS mode
    await page.getByRole("button", { name: "Voice", exact: true }).click();
    await expect(page.getByText("Partner Voice OS")).toBeVisible();
    await expect(page.getByRole("button", { name: /push-to-talk/i })).toBeVisible();

    // Opt-in to Continuous mode and toggle Mute
    await page.getByRole("button", { name: /push-to-talk/i }).click();
    await expect(page.getByRole("button", { name: /continuous on/i })).toBeVisible();
    await page.getByRole("button", { name: /mute spoken replies/i }).click();
    await expect(page.getByRole("button", { name: /unmute spoken replies/i })).toBeVisible();

    // Intercept /api/chat with a deterministic AI SDK v4 data stream containing control_analytics_view
    await page.route("**/api/chat", async (route) => {
      const streamBody = [
        `9:${JSON.stringify({
          toolCallId: "call_voice_analytics_1",
          toolName: "control_analytics_view",
          args: { period: "30d" },
        })}`,
        `a:${JSON.stringify({
          toolCallId: "call_voice_analytics_1",
          result: {
            ok: true,
            uiAction: { type: "ANALYTICS_CONTROL", period: "30d" },
          },
        })}`,
        `0:${JSON.stringify("Opening Analytics and switching to the 30-day view.")}`,
        `e:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 10, completionTokens: 12 }, isContinued: false })}`,
        `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 10, completionTokens: 12 } })}`,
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

    // Trigger voice command preset "Open Analytics" -> real-time tab switch via control_analytics_view -> VOICE_CONTROL_EVENT
    await page.getByRole("button", { name: /open analytics/i }).click();
    await expect(page.getByText(/Revenue Trend \(Gross vs Net\)/i)).toBeVisible({
      timeout: 30000,
    });
  });

  test("Customer Voice Control mode renders with push-to-talk and mute controls", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });

    const guestRes = await page.request.post("/api/auth/guest?demo=1");
    expect(guestRes.status()).toBe(201);

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: /ask genie ai/i })).toBeVisible({
      timeout: 30000,
    });
    await page.getByRole("button", { name: /ask genie ai/i }).click();
    await page.getByRole("button", { name: "Voice", exact: true }).click();

    await expect(page.getByText("Voice Control")).toBeVisible();
    await expect(page.getByRole("button", { name: /push-to-talk/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /mute spoken replies/i })).toBeVisible();
  });
});
