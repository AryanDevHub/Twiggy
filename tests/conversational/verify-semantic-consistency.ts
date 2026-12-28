import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

interface TurnCheckResult {
  id: string;
  viewport: string;
  prompt: string;
  passed: boolean;
  details: string;
  toolNames: string[];
  nutritionCardDishIds: string[];
  nutritionCardTitles: string[];
  nutritionCardText: string[];
  timelineVisible: boolean;
  menuCardsCount: number;
  compareCardDishIds: string[];
  cartAfterQty: number;
  assistantPreview: string;
  screenshotPath?: string;
}

const BASE_URL = process.env.SEMANTIC_TEST_BASE_URL ?? "https://twiggy-staging.vercel.app";
const OUT_DIR = path.join(process.cwd(), "reports", "semantic-consistency");

async function openChat(page: import("@playwright/test").Page) {
  const inputSel = page.locator(
    'input[placeholder="Ask for anything…"], input[placeholder*="pucho"], input[placeholder*="पूछें"], input[placeholder*="Ask about"]',
  );
  if (await inputSel.first().isVisible().catch(() => false)) return inputSel.first();
  for (let i = 0; i < 8; i++) {
    const skipBtn = page.getByRole("button", { name: /skip/i }).first();
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(500);
    }
    if (await inputSel.first().isVisible().catch(() => false)) return inputSel.first();
    const askBtn = page.getByRole("button", { name: /ask genie ai/i }).first();
    if (await askBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await askBtn.click({ force: true });
      if (await inputSel.first().isVisible({ timeout: 5000 }).catch(() => false)) return inputSel.first();
    }
    const launcher = page.locator('button[aria-label="Open Twiggy AI"]').first();
    if (await launcher.isVisible({ timeout: 1500 }).catch(() => false)) {
      await launcher.evaluate((el) => (el as HTMLElement).click());
      if (await inputSel.first().isVisible({ timeout: 5000 }).catch(() => false)) return inputSel.first();
    }
    await page.waitForTimeout(1000);
  }
  await inputSel.first().waitFor({ state: "visible", timeout: 10000 });
  return inputSel.first();
}

async function runViewport(
  browser: import("@playwright/test").Browser,
  vpName: string,
  viewport: { width: number; height: number },
  prompts: Array<{
    id: string;
    prompt: string;
    check: (r: TurnCheckResult) => { ok: boolean; note: string };
    screenshot?: boolean;
  }>,
): Promise<TurnCheckResult[]> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, viewport });
  const page = await ctx.newPage();
  const results: TurnCheckResult[] = [];

  try {
    // Provision isolated guest with high-protein goal active to verify priority hierarchy!
    const gRes = await page.request.post("/api/auth/guest?demo=1");
    if (!gRes.ok()) throw new Error(`Guest auth failed: ${gRes.status()}`);
    await page.request.post("/api/profile", {
      data: {
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
        fitnessGoal: "high_protein",
      },
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const input = await openChat(page);

    let lastStreamTools: string[] = [];
    let lastStreamText = "";
    page.on("response", async (res) => {
      if (res.url().includes("/api/chat") && res.request().method() === "POST") {
        try {
          const body = await res.text();
          const tools: string[] = [];
          const texts: string[] = [];
          for (const line of body.split(/\r?\n/)) {
            if (line.startsWith("9:")) {
              const p = JSON.parse(line.slice(2)) as { toolName?: string };
              if (p.toolName) tools.push(p.toolName);
            }
            if (line.startsWith("0:")) {
              const t = JSON.parse(line.slice(2));
              if (typeof t === "string") texts.push(t);
            }
          }
          lastStreamTools = tools;
          lastStreamText = texts.join("");
        } catch {
          // ignore
        }
      }
    });

    for (const p of prompts) {
      lastStreamTools = [];
      lastStreamText = "";
      const beforeCards = await page.locator('[data-testid="nutrition-card"]').count();
      const beforeTimelines = await page.locator('[data-testid="order-execution-timeline"]').count();
      const beforeMenuCards = await page.locator('[data-testid="menu-dish-card"]').count();
      const beforeCompare = await page.locator('[data-testid="compare-dishes-card"]').count();

      const respPromise = page
        .waitForResponse((r) => r.url().includes("/api/chat") && r.request().method() === "POST", {
          timeout: 35_000,
        })
        .catch(() => null);
      await input.fill(p.prompt);
      await input.press("Enter");
      await respPromise;
      await page.waitForTimeout(1800);

      // Wait briefly if streaming is still finishing
      for (let w = 0; w < 10; w++) {
        if (lastStreamText.length > 0) break;
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(600);

      const allNutCards = page.locator('[data-testid="nutrition-card"]');
      const afterCards = await allNutCards.count();
      const nutritionCardDishIds: string[] = [];
      const nutritionCardTitles: string[] = [];
      const nutritionCardText: string[] = [];
      for (let i = beforeCards; i < afterCards; i++) {
        const card = allNutCards.nth(i);
        nutritionCardDishIds.push((await card.getAttribute("data-dish-id")) ?? "");
        nutritionCardTitles.push((await card.locator("span").first().innerText().catch(() => "")).trim());
        nutritionCardText.push((await card.innerText().catch(() => "")).replace(/\s+/g, " ").trim());
      }

      const afterTimelines = await page.locator('[data-testid="order-execution-timeline"]').count();
      const afterMenuCards = await page.locator('[data-testid="menu-dish-card"]').count();
      const afterCompare = await page.locator('[data-testid="compare-dishes-card"]').count();
      const compareCardDishIds: string[] = [];
      if (afterCompare > beforeCompare) {
        const items = page.locator('[data-testid="compare-dishes-card"]').last().locator('[data-testid="compare-dish-item"]');
        const cnt = await items.count();
        for (let i = 0; i < cnt; i++) {
          compareCardDishIds.push((await items.nth(i).getAttribute("data-dish-id")) ?? "");
        }
      }

      const cartRes = await page.request.get("/api/commerce/cart");
      const cartData = (await cartRes.json().catch(() => ({}))) as { items?: Array<{ quantity?: number }> };
      const cartAfterQty = (cartData.items ?? []).reduce((s, x) => s + (x.quantity ?? 0), 0);

      let screenshotPath: string | undefined;
      if (p.screenshot) {
        screenshotPath = path.join(OUT_DIR, `${p.id}_${vpName}.png`);
        await page.screenshot({ path: screenshotPath });
      }

      const rec: TurnCheckResult = {
        id: p.id,
        viewport: vpName,
        prompt: p.prompt,
        passed: false,
        details: "",
        toolNames: [...lastStreamTools],
        nutritionCardDishIds,
        nutritionCardTitles,
        nutritionCardText,
        timelineVisible: afterTimelines > beforeTimelines,
        menuCardsCount: afterMenuCards - beforeMenuCards,
        compareCardDishIds,
        cartAfterQty,
        assistantPreview: lastStreamText.replace(/\s+/g, " ").slice(0, 260),
        screenshotPath,
      };
      const verdict = p.check(rec);
      rec.passed = verdict.ok;
      rec.details = verdict.note;
      results.push(rec);
      console.log(`[${vpName}] ${p.id} => ${rec.passed ? "PASS" : "FAIL"} | ${rec.details} | tools=[${rec.toolNames.join(",")}] | nutCards=[${rec.nutritionCardTitles.join(",")}] | timeline=${rec.timelineVisible} | cartQty=${rec.cartAfterQty}`);
    }
  } finally {
    await ctx.close();
  }
  return results;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  const desktopPrompts = [
    {
      id: "SC-01-masala-dosa",
      prompt: "What is the nutrition of Masala Dosa?",
      screenshot: true,
      check: (r: TurnCheckResult) => {
        const ok =
          /masala\s*dosa|dosa/i.test(r.assistantPreview) &&
          r.nutritionCardTitles.every((t) => !/idli/i.test(t)) &&
          !r.timelineVisible &&
          r.cartAfterQty === 0;
        return { ok, note: ok ? "Direct Dosa answer, no Idli card, no timeline, cart=0" : `text/card/timeline mismatch` };
      },
    },
    {
      id: "SC-02-paneer-butter-masala",
      prompt: "Give me Paneer Butter Masala nutrition breakdown.",
      screenshot: true,
      check: (r: TurnCheckResult) => {
        const ok =
          /paneer\s*butter\s*masala|paneer/i.test(r.assistantPreview) &&
          r.nutritionCardTitles.every((t) => !/idli/i.test(t)) &&
          !r.timelineVisible &&
          r.cartAfterQty === 0;
        return { ok, note: ok ? "PBM aligned, zero Idli card, no timeline, cart=0" : `PBM mismatch` };
      },
    },
    {
      id: "SC-03-dal-makhani-protein",
      prompt: "How much protein is in Dal Makhani?",
      screenshot: true,
      check: (r: TurnCheckResult) => {
        const noInflated = !/\b(?:7[0-9]|8[0-9]|9[0-9]|1[0-4][0-9])\s*g\b/i.test(r.assistantPreview) &&
          r.nutritionCardText.every((t) => !/\b(?:7[0-9]|8[0-9]|9[0-9]|1[0-4][0-9])\s*g\b/i.test(t));
        const ok = /dal\s*makhani/i.test(r.assistantPreview) && noInflated && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Realistic Dal Makhani protein, no timeline, cart=0" : `inflated or mismatched Dal Makhani` };
      },
    },
    {
      id: "SC-04-nonexistent-dish",
      prompt: "What is the nutrition of Unicorn Truffle Pasta?",
      check: (r: TurnCheckResult) => {
        const ok = r.nutritionCardDishIds.length === 0 && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "No unrelated card rendered for nonexistent dish" : `unexpected card=${r.nutritionCardDishIds.join(",")}` };
      },
    },
    {
      id: "SC-05-compare-two",
      prompt: "Compare nutrition of Idli Sambar vs Masala Dosa.",
      check: (r: TurnCheckResult) => {
        const ok = r.assistantPreview.length > 30 && /idli/i.test(r.assistantPreview) && /dosa/i.test(r.assistantPreview) && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Both dishes compared accurately without timeline" : `compare incomplete` };
      },
    },
    {
      id: "SC-06-hinglish-nutrition",
      prompt: "Idli Sambar mein kitni calories aur protein hai?",
      check: (r: TurnCheckResult) => {
        const ok = /idli/i.test(r.assistantPreview) && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Hinglish nutrition answered directly, cart=0" : `hinglish failed` };
      },
    },
    {
      id: "SC-07-hindi-nutrition",
      prompt: "मसाला डोसा की कैलोरी और प्रोटीन बताओ",
      check: (r: TurnCheckResult) => {
        const ok = r.assistantPreview.length > 20 && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Hindi nutrition answered directly, cart=0" : `hindi failed` };
      },
    },
  ];

  const mobilePrompts = [
    {
      id: "SC-M1-dal-makhani-mobile",
      prompt: "Dal Makhani nutrition and protein?",
      screenshot: true,
      check: (r: TurnCheckResult) => {
        const noInflated = r.nutritionCardText.every((t) => !/\b(?:7[0-9]|8[0-9]|9[0-9]|1[0-4][0-9])\s*g\b/i.test(t));
        const ok = /dal\s*makhani/i.test(r.assistantPreview) && noInflated && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Mobile Dal Makhani aligned & realistic" : `mobile mismatch` };
      },
    },
    {
      id: "SC-M2-masala-dosa-mobile",
      prompt: "What is Masala Dosa nutrition?",
      screenshot: true,
      check: (r: TurnCheckResult) => {
        const ok = /dosa/i.test(r.assistantPreview) && r.nutritionCardTitles.every((t) => !/idli/i.test(t)) && !r.timelineVisible && r.cartAfterQty === 0;
        return { ok, note: ok ? "Mobile Masala Dosa aligned, zero stale Idli" : `mobile dosa mismatch` };
      },
    },
  ];

  try {
    const desk = await runViewport(browser, "desktop-1280x800", { width: 1280, height: 800 }, desktopPrompts);
    const mob = await runViewport(browser, "mobile-412x924", { width: 412, height: 924 }, mobilePrompts);
    const all = [...desk, ...mob];
    fs.writeFileSync(path.join(OUT_DIR, "results.json"), JSON.stringify({ baseUrl: BASE_URL, total: all.length, passed: all.filter((x) => x.passed).length, results: all }, null, 2));
    console.log(`\nSEMANTIC_LIVE_SUMMARY: ${all.filter((x) => x.passed).length}/${all.length} PASS`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("SEMANTIC_LIVE_FAILED:", err);
  process.exit(1);
});
