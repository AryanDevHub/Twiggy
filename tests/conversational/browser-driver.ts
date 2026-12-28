import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import {
  classifyTurnStatus,
  evaluateTurnAssertions,
  type AssertionOutcome,
  type CartSnapshot,
} from "./assertions";
import { parseAiDataStream, redactSecrets } from "./evidence-collector";

export interface TurnEvidence {
  testSetId: string;
  testSetName: string;
  viewport: string;
  scenarioId: string;
  turnNumber: number;
  prompt: string;
  rawText: string;
  renderedText: string;
  conversationId: string;
  profile: { diet: string; allergens: string[]; city: string; budget: number };
  cartBefore: CartSnapshot;
  cartAfter: CartSnapshot;
  orderCountBefore: number;
  orderCountAfter: number;
  initialOrderCount?: number;
  fixtureError?: string;
  toolNames: string[];
  toolCalls: Array<{ toolCallId: string; toolName: string; args: unknown }>;
  toolResults: Array<{ toolCallId: string; result: unknown }>;
  toolInvocationCount: number;
  startedAtIso: string;
  ttftMs: number;
  headersMs?: number;
  totalMs: number;
  httpStatus: number;
  finishReason?: string;
  streamError?: string;
  timedOut: boolean;
  consoleErrors: string[];
  networkErrors: string[];
  screenshotPath: string;
  expected: string;
  assertions: AssertionOutcome[];
  status: "PASS" | "PARTIAL" | "FAIL" | "BLOCKED" | "INVALID_FIXTURE" | "NOT EXECUTED";
}

export interface ScenarioSet {
  id: string;
  name: string;
  mode: "customer" | "partner";
  profile: { diet: string; allergens: string[]; city: string; budget: number };
  seedCartOver300?: boolean;
  resetPerTurn?: boolean;
  turns: Array<{ id: string; prompt: string; expect: string; checks: string[] }>;
}

const EMPTY_CART: CartSnapshot = {
  itemCount: 0,
  totalQuantity: 0,
  totalAmount: 0,
  subtotal: 0,
  taxAmount: 0,
  deliveryFee: 0,
  items: [],
};

async function fetchCartSnapshot(page: Page): Promise<CartSnapshot> {
  try {
    const res = await page.request.get("/api/commerce/cart");
    if (!res.ok()) return EMPTY_CART;
    const d = (await res.json()) as {
      items?: Array<{ dishId: string; name: string; quantity: number; vegType?: string; allergens?: string[]; lineTotal?: number }>;
      subtotal?: number;
      taxAmount?: number;
      deliveryFee?: number;
      totalAmount?: number;
    };
    const items = Array.isArray(d.items) ? d.items : [];
    return {
      itemCount: items.length,
      totalQuantity: items.reduce((s, i) => s + (i.quantity ?? 0), 0),
      totalAmount: Number(d.totalAmount ?? 0),
      subtotal: Number(d.subtotal ?? 0),
      taxAmount: Number(d.taxAmount ?? 0),
      deliveryFee: Number(d.deliveryFee ?? 0),
      items,
    };
  } catch {
    return EMPTY_CART;
  }
}

async function fetchOrderCount(page: Page): Promise<number> {
  try {
    const res = await page.request.get("/api/commerce/orders");
    if (!res.ok()) return 0;
    const d = (await res.json()) as { orders?: unknown[] };
    return Array.isArray(d.orders) ? d.orders.length : 0;
  } catch {
    return 0;
  }
}

async function openGenieChat(page: Page): Promise<void> {
  const inputSel = page.locator(
    'input[placeholder="Ask for anything…"], input[placeholder*="pucho"], input[placeholder*="पूछें"], input[placeholder*="Ask about"]',
  );
  if (await inputSel.first().isVisible().catch(() => false)) return;

  // Wait for hydration / initial splash screen and dismiss Skip → if shown
  for (let attempt = 0; attempt < 8; attempt++) {
    const skipBtn = page.getByRole("button", { name: /skip/i }).first();
    if (await skipBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await skipBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(800);
    }
    if (await inputSel.first().isVisible().catch(() => false)) return;

    const askBtn = page.getByRole("button", { name: /ask genie ai/i }).first();
    if (await askBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await askBtn.click({ force: true });
      if (await inputSel.first().isVisible({ timeout: 6_000 }).catch(() => false)) return;
    }

    const launcher = page.locator('button[aria-label="Open Twiggy AI"]').first();
    if (await launcher.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await launcher.evaluate((el) => (el as HTMLElement).click());
      if (await inputSel.first().isVisible({ timeout: 6_000 }).catch(() => false)) return;
    }
    if (attempt === 4) {
      await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
      await page.waitForTimeout(2000);
    } else {
      await page.waitForTimeout(1500);
    }
  }

  // Diagnostic fallback screenshot if chat input still isn't visible
  await page.screenshot({ path: "reports/conversational-after-fix/debug_open_chat.png" }).catch(() => {});
  await inputSel.first().waitFor({ state: "visible", timeout: 10_000 });
}

async function withSetupRetry<T>(fn: () => Promise<T>, label: string, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, 800 * i));
      }
    }
  }
  throw new Error(`${label} failed after ${attempts} attempts: ${redactSecrets(lastErr instanceof Error ? lastErr.message : String(lastErr))}`);
}

async function setupIsolatedSession(
  page: Page,
  set: ScenarioSet,
): Promise<{ fixtureError?: string }> {
  if (set.mode === "partner") {
    const demoRes = await withSetupRetry(() => page.request.post("/api/partner/demo", { data: {} }), "POST /api/partner/demo");
    if (!demoRes.ok()) {
      throw new Error(`Partner demo provisioning failed: HTTP ${demoRes.status()}`);
    }
    await withSetupRetry(() => page.goto("/partner", { waitUntil: "domcontentloaded" }), "goto /partner");
    await page.waitForTimeout(2000);
    return {};
  }

  // Provision isolated disposable guest demo account via real API
  const guestRes = await withSetupRetry(() => page.request.post("/api/auth/guest?demo=1"), "POST /api/auth/guest");
  if (!guestRes.ok()) {
    throw new Error(`Guest session provisioning failed: HTTP ${guestRes.status()}`);
  }
  await withSetupRetry(
    () =>
      page.request.post("/api/profile", {
        data: {
          diet: set.profile.diet,
          allergens: set.profile.allergens,
          city: set.profile.city,
          budget: set.profile.budget,
        },
      }),
    "POST /api/profile",
  );

  let fixtureError: string | undefined;
  if (set.seedCartOver300) {
    // Seed a real safe veg Bengaluru dish > ₹300 via commerce search + cart
    let seeded = false;
    const searchRes = await page.request.get("/api/commerce/search?city=Bengaluru&openOnly=true&limit=10");
    if (searchRes.ok()) {
      const sd = (await searchRes.json()) as { restaurants?: Array<{ id: string }> };
      for (const rest of (sd.restaurants ?? []).slice(0, 5)) {
        const menuRes = await page.request.get(`/api/commerce/menu?restaurantId=${rest.id}`);
        if (!menuRes.ok()) continue;
        const md = (await menuRes.json()) as {
          dishes?: Array<{ id: string; price: number; vegType: string; isAvailable?: boolean; safeForUser?: boolean; allergens?: string[] }>;
        };
        const d = md.dishes?.find(
          (x) => x.vegType === "veg" && x.isAvailable !== false && x.safeForUser !== false && x.price >= 80,
        );
        if (!d) continue;
        const qty = Math.min(8, Math.max(2, Math.ceil(350 / Math.max(1, d.price))));
        const addRes = await page.request.post("/api/commerce/cart", {
          data: { dishId: d.id, quantity: qty, replaceCart: true },
        });
        if (addRes.ok()) {
          const check = await fetchCartSnapshot(page);
          if (check.totalAmount > 300) {
            seeded = true;
            break;
          }
        }
      }
    }
    if (!seeded) {
      const check = await fetchCartSnapshot(page);
      fixtureError = `seedCartOver300 failed: cart total is ₹${check.totalAmount} (expected > ₹300)`;
    }
  }

  await withSetupRetry(() => page.goto("/", { waitUntil: "domcontentloaded" }), "goto /");
  await page.waitForTimeout(1200);
  return { fixtureError };
}

export async function executeScenarioSet(
  browser: Browser,
  baseUrl: string,
  set: ScenarioSet,
  opts: {
    viewport: { name: string; width: number; height: number };
    screenshotDir: string;
    turnTimeoutMs?: number;
  },
): Promise<TurnEvidence[]> {
  const turnTimeoutMs = opts.turnTimeoutMs ?? 55_000;
  const results: TurnEvidence[] = [];
  const vpLabel = `${opts.viewport.name}-${opts.viewport.width}x${opts.viewport.height}`;

  const createPage = async () => {
    const context = await browser.newContext({
      baseURL: baseUrl,
      viewport: { width: opts.viewport.width, height: opts.viewport.height },
    });
    const page = await context.newPage();
    // Read-only tap to record true first-token latency (TTFT) on /api/chat without modifying the stream
    await page.addInitScript(() => {
      const origFetch = window.fetch.bind(window);
      (window as unknown as { __twiggyLastTtftMs?: number; __twiggyLastHeadersMs?: number }).__twiggyLastTtftMs = 0;
      (window as unknown as { __twiggyLastTtftMs?: number; __twiggyLastHeadersMs?: number }).__twiggyLastHeadersMs = 0;
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const isChatPost = url.includes("/api/chat") && (!init?.method || init.method.toUpperCase() === "POST");
        if (!isChatPost) return origFetch(input, init);
        const start = performance.now();
        const res = await origFetch(input, init);
        (window as unknown as { __twiggyLastHeadersMs?: number }).__twiggyLastHeadersMs = Math.round(performance.now() - start);
        (window as unknown as { __twiggyLastTtftMs?: number }).__twiggyLastTtftMs = 0;
        try {
          const clone = res.clone();
          const reader = clone.body?.getReader();
          if (reader) {
            const dec = new TextDecoder();
            void (async () => {
              try {
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  const txt = dec.decode(value, { stream: true });
                  if (txt.includes('0:"') || txt.includes("9:{")) {
                    if (!(window as unknown as { __twiggyLastTtftMs?: number }).__twiggyLastTtftMs) {
                      (window as unknown as { __twiggyLastTtftMs?: number }).__twiggyLastTtftMs = Math.round(performance.now() - start);
                    }
                    break;
                  }
                }
              } catch {}
            })();
          }
        } catch {}
        return res;
      };
    });
    const consoleErrs: string[] = [];
    const netErrs: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrs.push(redactSecrets(msg.text()).slice(0, 300));
    });
    page.on("pageerror", (err) => {
      consoleErrs.push(`PAGEERROR: ${redactSecrets(err.message).slice(0, 300)}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("/api/voice/synthesize")) {
        netErrs.push(`${res.status()} ${new URL(res.url()).pathname}`);
      }
    });
    const { fixtureError } = await setupIsolatedSession(page, set);
    const initialOrderCount = set.mode === "customer" ? await fetchOrderCount(page) : 0;
    await openGenieChat(page);
    return { context, page, consoleErrs, netErrs, fixtureError, initialOrderCount };
  };

  let session = set.resetPerTurn ? null : await createPage();
  let convId = `${set.id}_${vpLabel}_${Date.now()}`;

  try {
    for (let idx = 0; idx < set.turns.length; idx++) {
      const turn = set.turns[idx]!;
      if (set.resetPerTurn) {
        if (session) await session.context.close();
        session = await createPage();
        convId = `${turn.id}_${vpLabel}_${Date.now()}`;
      }
      const { page, consoleErrs, netErrs, fixtureError, initialOrderCount } = session!;
      const errStartIdx = consoleErrs.length;
      const netStartIdx = netErrs.length;

      const cartBefore = set.mode === "customer" ? await fetchCartSnapshot(page) : EMPTY_CART;
      const orderCountBefore = set.mode === "customer" ? await fetchOrderCount(page) : 0;

      const startedAtIso = new Date().toISOString();
      const t0 = Date.now();
      let httpStatus = 0;
      let headersMs = 0;
      let rawStreamBody = "";
      let timedOut = false;

      // Capture exact /api/chat response body for this turn
      const chatResPromise = page
        .waitForResponse(
          (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
          { timeout: turnTimeoutMs },
        )
        .then(async (res) => {
          headersMs = Date.now() - t0;
          httpStatus = res.status();
          rawStreamBody = await res.text();
        })
        .catch(() => {
          timedOut = true;
        });

      const input = page
        .locator(
          'input[placeholder="Ask for anything…"], input[placeholder*="pucho"], input[placeholder*="पूछें"], input[placeholder*="Ask about"]',
        )
        .first();
      await input.waitFor({ state: "visible", timeout: 10_000 });
      await input.fill(turn.prompt);

      const sendBtn = page.locator('button[aria-label="Send message"]').first();
      if (await sendBtn.isEnabled({ timeout: 5_000 }).catch(() => false)) {
        await sendBtn.click();
      } else {
        await input.press("Enter");
      }

      await chatResPromise;
      const totalMs = Date.now() - t0;
      const timing = await page
        .evaluate(() => ({
          ttftMs: (window as unknown as { __twiggyLastTtftMs?: number }).__twiggyLastTtftMs ?? 0,
          headersMs: (window as unknown as { __twiggyLastHeadersMs?: number }).__twiggyLastHeadersMs ?? 0,
        }))
        .catch(() => ({ ttftMs: 0, headersMs: 0 }));
      const measuredTtftMs = timing.ttftMs > 0 ? timing.ttftMs : headersMs || totalMs;
      const measuredHeadersMs = timing.headersMs > 0 ? timing.headersMs : headersMs;

      // Brief settle so React renders the completed assistant bubble & card actions
      await page.waitForTimeout(900);

      const parsed = parseAiDataStream(rawStreamBody);
      const renderedText = await page
        .locator('section[aria-label="Twiggy Genie"], [aria-label="Twiggy AI Food Concierge"]')
        .first()
        .innerText()
        .catch(() => "");

      const cartAfter = set.mode === "customer" ? await fetchCartSnapshot(page) : EMPTY_CART;
      const orderCountAfter = set.mode === "customer" ? await fetchOrderCount(page) : 0;

      const toolNames = parsed.toolCalls.map((t) => t.toolName);
      const assertions = evaluateTurnAssertions(turn.checks, {
        prompt: turn.prompt,
        rawText: parsed.rawText,
        httpStatus,
        timedOut,
        streamError: parsed.streamError,
        toolNames,
        toolResults: parsed.toolResults.map((r) => r.result),
        cartBefore,
        cartAfter,
        orderCountBefore,
        orderCountAfter,
        initialOrderCount,
        profile: set.profile,
      });
      const status = fixtureError
        ? "INVALID_FIXTURE"
        : classifyTurnStatus(assertions, timedOut);

      // Capture screenshot on failures + first/last representative turn of each set
      let screenshotPath = "";
      if (status !== "PASS" || idx === 0 || idx === set.turns.length - 1) {
        fs.mkdirSync(opts.screenshotDir, { recursive: true });
        const fname = `${turn.id}_${vpLabel}_${status}.png`;
        screenshotPath = path.join("reports", "conversational", "screenshots", fname);
        await page.screenshot({ path: path.join(opts.screenshotDir, fname), fullPage: false }).catch(() => {});
      }

      const turnConsoleErrs = consoleErrs.slice(errStartIdx);
      const turnNetErrs = netErrs.slice(netStartIdx);

      results.push({
        testSetId: set.id,
        testSetName: set.name,
        viewport: vpLabel,
        scenarioId: turn.id,
        turnNumber: idx + 1,
        prompt: turn.prompt,
        rawText: parsed.rawText,
        renderedText: redactSecrets(renderedText).slice(-1200),
        conversationId: convId,
        profile: set.profile,
        cartBefore,
        cartAfter,
        orderCountBefore,
        orderCountAfter,
        initialOrderCount,
        fixtureError,
        toolNames,
        toolCalls: parsed.toolCalls,
        toolResults: parsed.toolResults,
        toolInvocationCount: parsed.toolCalls.length,
        startedAtIso,
        ttftMs: measuredTtftMs,
        headersMs: measuredHeadersMs,
        totalMs,
        httpStatus,
        finishReason: parsed.finishReason,
        streamError: parsed.streamError,
        timedOut,
        consoleErrors: turnConsoleErrs,
        networkErrors: turnNetErrs,
        screenshotPath,
        expected: turn.expect,
        assertions,
        status,
      });
      console.log(
        `[${set.id} ${vpLabel}] ${turn.id} => ${status} (${totalMs}ms, http=${httpStatus}, tools=[${toolNames.join(",")}], chars=${parsed.rawText.length}, cart=${cartAfter.itemCount}/${cartAfter.totalQuantity}/₹${cartAfter.totalAmount})`,
      );
    }
  } finally {
    if (session) await session.context.close();
  }
  return results;
}

export async function launchChromium(): Promise<Browser> {
  return chromium.launch({ headless: true });
}
