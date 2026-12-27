import { expect, test } from "@playwright/test";

test.describe("Demo Mode & Partner Analytics BI Dashboard", () => {
  test("Explore Restaurant Dashboard launches The Urban Tandoor and renders interactive Analytics", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto("/login", { waitUntil: "networkidle" });
    await page
      .getByRole("button", { name: /explore restaurant dashboard/i })
      .click();
    await expect(page).toHaveURL(/\/partner\?demo=1/, { timeout: 30000 });

    await expect(page.getByText(/DEMO MODE/i)).toBeVisible();
    await expect(page.getByText(/The Urban Tandoor/i).first()).toBeVisible();

    await page.getByRole("button", { name: "Analytics", exact: true }).click();
    await expect(page.getByText(/Revenue Trend \(Gross vs Net\)/i)).toBeVisible();
    await expect(page.getByText(/Dish Performance Leaderboard/i)).toBeVisible();
    await expect(page.getByText(/Peak Ordering Hours/i)).toBeVisible();

    // Test period filter switch updates report label
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.getByText(/Restaurant Intelligence · Today/i)).toBeVisible();

    await page.getByRole("button", { name: "90D", exact: true }).click();
    await expect(page.getByText(/Restaurant Intelligence · Last 90 days/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /export csv/i })).toBeVisible();

    // Verify mobile viewport (375x812) has zero horizontal overflow on Analytics tab
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
  });
});
