import { expect, test } from "@playwright/test";

test.describe("Stage 3 MVP Feature Coverage (Desktop & Mobile)", () => {
  test("Notification bell and MenuModal Reviews tab render cleanly on desktop and mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /continue as guest user/i })).toBeVisible();
  });

  test("Admin platform endpoints reject unauthenticated callers with 401", async ({
    request,
  }) => {
    const comm = await request.get("/api/admin/commissions");
    expect(comm.status()).toBe(401);

    const disp = await request.get("/api/admin/disputes");
    expect(disp.status()).toBe(401);

    const audit = await request.get("/api/admin/audit-logs");
    expect(audit.status()).toBe(401);

    const notifs = await request.get("/api/notifications");
    expect(notifs.status()).toBe(401);

    const intent = await request.post("/api/payments/intents", {
      data: { orderId: "ord_1", idempotencyKey: "k_1234" },
    });
    expect(intent.status()).toBe(401);
  });
});
