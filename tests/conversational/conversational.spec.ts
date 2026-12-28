import fs from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { executeScenarioSet, type ScenarioSet } from "./browser-driver";

/**
 * Playwright wrapper matching repository conventions under tests/conversational/.
 * Full 12-set evidence bundle is executed via:
 *   npx tsx tests/conversational/run-benchmark.ts --mobile
 */
test("SET-03 Ambiguity and Common Sense runs cleanly through the visible chat UI", async ({
  browser,
}) => {
  const baseUrl = process.env.BENCH_BASE_URL ?? "https://twiggy-staging.vercel.app";
  const file = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "tests", "conversational", "scenarios.json"), "utf8"),
  ) as { sets: ScenarioSet[] };
  const set3 = file.sets.find((s) => s.id === "SET-03")!;
  await executeScenarioSet(browser, baseUrl, set3, {
    viewport: { name: "desktop", width: 1280, height: 800 },
    screenshotDir: path.join(process.cwd(), "reports", "conversational", "screenshots"),
  });
});
