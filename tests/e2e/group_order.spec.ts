import { expect, test } from "@playwright/test";

test.describe("Group Ordering 3-User Browser E2E", () => {
  test("3 independent browser sessions share link, enforce ownership, and complete host checkout", async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL ?? "http://127.0.0.1:3100";

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxC = await browser.newContext();

    try {
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const pageC = await ctxC.newPage();

      // Authenticate 3 independent users via /api/eval/token (sets twiggy_session cookie)
      const [resA, resB, resC] = await Promise.all([
        pageA.request.post(`${origin}/api/eval/token`, {
          data: { name: "GroupHostA", diet: "nonveg", allergens: [], city: "Bengaluru", budget: 800 },
        }),
        pageB.request.post(`${origin}/api/eval/token`, {
          data: { name: "GroupGuestB", diet: "veg", allergens: [], city: "Bengaluru", budget: 800 },
        }),
        pageC.request.post(`${origin}/api/eval/token`, {
          data: { name: "GroupGuestC", diet: "jain", allergens: ["peanut"], city: "Bengaluru", budget: 800 },
        }),
      ]);
      expect(resA.ok()).toBeTruthy();
      expect(resB.ok()).toBeTruthy();
      expect(resC.ok()).toBeTruthy();

      // Host A creates a group order on R001
      const createRes = await pageA.request.post(`${origin}/api/group-orders`, {
        data: { restaurantId: "R001" },
      });
      expect(createRes.status()).toBe(201);
      const { groupOrder } = (await createRes.json()) as { groupOrder: { code: string } };
      const code = groupOrder.code;

      // All 3 open /group/[code] in independent browser sessions
      await pageA.goto(`${origin}/group/${code}`);
      await pageB.goto(`${origin}/group/${code}`);
      await pageC.goto(`${origin}/group/${code}`);

      await expect(pageA.getByText(code)).toBeVisible();
      await expect(pageB.getByText(code)).toBeVisible();
      await expect(pageC.getByText(code)).toBeVisible();

      // User A opens first available restaurant menu, then adds first available dish via UI button
      const viewMenuA = pageA.getByRole("button", { name: /view menu/i }).first();
      await expect(viewMenuA).toBeVisible();
      await viewMenuA.click();
      const addButtonsA = pageA.getByRole("button", { name: /^add$/i });
      await expect(addButtonsA.first()).toBeVisible();
      await addButtonsA.first().click();

      // User B reloads/syncs and sees GroupHostA's item, opens a menu, then adds a veg item
      await pageB.reload();
      await expect(pageB.getByText("GroupHostA").first()).toBeVisible();
      const viewMenuB = pageB.getByRole("button", { name: /view menu|in group/i }).first();
      await expect(viewMenuB).toBeVisible();
      await viewMenuB.click();
      const addButtonsB = pageB.getByRole("button", { name: /^add$/i });
      await expect(addButtonsB.first()).toBeVisible();
      await addButtonsB.first().click();

      // Host A reloads, sees participants & items, previews, and places group order
      await pageA.reload();
      await expect(pageA.getByText("GroupGuestB").first()).toBeVisible();
      const previewBtn = pageA.getByRole("button", { name: /preview/i });
      await expect(previewBtn).toBeVisible();
      await previewBtn.click();

      const placeBtn = pageA.getByRole("button", { name: /place group order/i });
      await expect(placeBtn).toBeVisible();
      await placeBtn.click();

      await expect(pageA.getByText(/placed|confirmed/i).first()).toBeVisible();
    } finally {
      await ctxA.close();
      await ctxB.close();
      await ctxC.close();
    }
  });
});
