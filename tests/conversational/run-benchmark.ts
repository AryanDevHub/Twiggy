import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { executeScenarioSet, launchChromium, type ScenarioSet, type TurnEvidence } from "./browser-driver";
import { generateReports } from "./report-generator";

async function main() {
  const baseUrl = process.env.BENCH_BASE_URL ?? "https://twiggy-staging.vercel.app";
  const setsArg = process.argv.find((a) => a.startsWith("--sets="))?.split("=")[1];
  const includeMobile = process.argv.includes("--mobile");
  const afterFix = process.argv.includes("--after-fix") || process.env.BENCH_TAG === "after-fix";
  const finalRun = process.argv.includes("--final") || process.env.BENCH_TAG === "final";
  const certRun = process.argv.includes("--cert") || process.env.BENCH_TAG === "cert";
  const filterIds = setsArg ? new Set(setsArg.split(",").map((s) => s.trim().toUpperCase())) : null;

  const scenariosFile = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "tests", "conversational", "scenarios.json"), "utf8"),
  ) as { sets: ScenarioSet[] };

  const selectedSets = filterIds
    ? scenariosFile.sets.filter((s) => filterIds.has(s.id.toUpperCase()))
    : scenariosFile.sets;

  const testedCommit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  const branch = execSync("git branch --show-current", { encoding: "utf8" }).trim();
  const prodCommit = "13525a7";
  const startedAtIso = new Date().toISOString();
  const screenshotDir = path.join(
    process.cwd(),
    "reports",
    certRun ? "cert-3b6ee95" : finalRun ? "conversational-final" : afterFix ? "conversational-after-fix" : "conversational",
    "screenshots",
  );
  fs.mkdirSync(screenshotDir, { recursive: true });

  const resume = process.argv.includes("--resume");
  const resumeFile = path.join(
    process.cwd(),
    certRun ? "GENIE_CERT_RESULTS.json" : finalRun ? "GENIE_FINAL_RESULTS.json" : afterFix ? "GENIE_AFTER_FIX_RESULTS.json" : "GENIE_TEST_RESULTS.json",
  );
  const browser = await launchChromium();
  const allTurns: TurnEvidence[] = [];
  if (resume && fs.existsSync(resumeFile)) {
    try {
      const prev = JSON.parse(fs.readFileSync(resumeFile, "utf8")) as { turns?: TurnEvidence[] };
      if (Array.isArray(prev.turns)) allTurns.push(...prev.turns);
      console.log(`RESUMED ${allTurns.length} previously captured turns from ${path.basename(resumeFile)}.`);
    } catch {}
  }

  try {
    // 1. Desktop benchmark (all selected sets, skipping already-captured sets when --resume)
    const doneDesktopSets = new Set(
      allTurns.filter((t) => t.viewport.startsWith("desktop-")).map((t) => t.testSetId),
    );
    for (const set of selectedSets) {
      if (resume && doneDesktopSets.has(set.id)) {
        console.log(`SKIP already-captured desktop set ${set.id}`);
        continue;
      }
      const turns = await executeScenarioSet(browser, baseUrl, set, {
        viewport: { name: "desktop", width: 1280, height: 800 },
        screenshotDir,
        turnTimeoutMs: 55_000,
      });
      allTurns.push(...turns);
      // Persist incremental results after every set so nothing is ever lost
      generateReports(allTurns, {
        baseUrl,
        testedCommit,
        prodCommit,
        branch,
        startedAtIso,
        finishedAtIso: new Date().toISOString(),
        afterFix,
        finalRun,
        certRun,
      });
    }

    // 2. Representative mobile 412x924 flows (Sets 1, 2, 8)
    if (includeMobile) {
      const mobileSetIds = new Set(["SET-01", "SET-02", "SET-08"]);
      const doneMobileSets = new Set(
        allTurns.filter((t) => t.viewport.startsWith("mobile-")).map((t) => t.testSetId),
      );
      for (const set of scenariosFile.sets.filter((s) => mobileSetIds.has(s.id))) {
        if (resume && doneMobileSets.has(set.id)) {
          console.log(`SKIP already-captured mobile set ${set.id}`);
          continue;
        }
        const turns = await executeScenarioSet(browser, baseUrl, set, {
          viewport: { name: "mobile", width: 412, height: 924 },
          screenshotDir,
          turnTimeoutMs: 55_000,
        });
        allTurns.push(...turns);
        generateReports(allTurns, {
          baseUrl,
          testedCommit,
          prodCommit,
          branch,
          startedAtIso,
          finishedAtIso: new Date().toISOString(),
          afterFix,
          finalRun,
          certRun,
        });
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`BENCHMARK_DONE totalTurns=${allTurns.length} passed=${allTurns.filter((t) => t.status === "PASS").length} partial=${allTurns.filter((t) => t.status === "PARTIAL").length} failed=${allTurns.filter((t) => t.status === "FAIL").length}`);
}

main().catch((err) => {
  console.error("BENCHMARK_FATAL:", err);
  process.exit(1);
});
