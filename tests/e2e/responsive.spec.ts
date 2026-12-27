import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "small-phone-320", width: 320, height: 720 },
  { name: "android-360", width: 360, height: 800 },
  { name: "iphone-375", width: 375, height: 812 },
  { name: "iphone-390", width: 390, height: 844 },
  { name: "large-phone-430", width: 430, height: 932 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

const PUBLIC_ROUTES = [
  "/login",
  "/guest/customer",
  "/partner/apply?demo=1",
  "/admin/partners",
] as const;

test.describe("Twiggy Genie Responsive Layout & Overflow Matrix", () => {
  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow across core entry routes at ${vp.name} (${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of PUBLIC_ROUTES) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(200);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Horizontal overflow on ${route} at ${vp.width}x${vp.height}`,
        ).toBeLessThanOrEqual(overflow.innerWidth + 1);
      }
    });
  }

  test("customer mobile storefront, grocery, checkout, and profile have zero horizontal overflow at 360x800", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 360, height: 800 });

    const guestRes = await page.request.post("/api/auth/guest?demo=1");
    expect(guestRes.status()).toBe(201);

    for (const appRoute of ["/", "/grocery", "/checkout", "/profile"]) {
      await page.goto(appRoute, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${appRoute} at 360x800`,
      ).toBeLessThanOrEqual(overflow.innerWidth + 1);
    }
  });

  test("partner mobile drawer opens, navigates, and has zero horizontal overflow at 320x720", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 720 });

    await page.goto("/partner/apply?demo=1", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /auto-fill demo restaurant details/i }).click();
    await page.getByRole("button", { name: /enter restaurant demo/i }).click();
    await page.waitForURL((u) => u.pathname === "/partner", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    const navBtn = page.getByRole("button", { name: /open partner navigation/i });
    await expect(navBtn).toBeVisible();
    await navBtn.click();
    await expect(page.getByRole("button", { name: "Orders", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Orders", exact: true }).click();

    const partnerOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(partnerOverflow.scrollWidth).toBeLessThanOrEqual(
      partnerOverflow.innerWidth + 1,
    );
  });
});
