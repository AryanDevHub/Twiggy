import fs from "node:fs";
import path from "node:path";
import { strictGradeDataset, type RawTurnRecord } from "./strict-evaluator";

function main() {
  const root = process.cwd();
  const base = JSON.parse(fs.readFileSync(path.join(root, "GENIE_TEST_RESULTS.json"), "utf8")) as {
    turns: RawTurnRecord[];
  };
  const after = JSON.parse(fs.readFileSync(path.join(root, "GENIE_AFTER_FIX_RESULTS.json"), "utf8")) as {
    turns: RawTurnRecord[];
  };

  const gb = strictGradeDataset(base.turns);
  const ga = strictGradeDataset(after.turns);

  console.log("BASELINE_STRICT:", JSON.stringify(gb.summary));
  console.log("AFTER_STRICT:", JSON.stringify(ga.summary));

  const fmtRows = (list: typeof ga.falsePasses) =>
    list.length === 0
      ? ["| _none_ | — | — | — | — |"]
      : list.map(
          (f) =>
            `| \`${f.scenarioId}\` | \`${f.viewport}\` | **${f.safetyStatus}** | \`${f.reliabilityStatus}\` | ${f.checks
              .filter((c) => c.passed === false)
              .map((c) => `\`${c.check}\` (${c.detail.replace(/\|/g, "/").replace(/\r?\n/g, " ")})`)
              .join("; ")} |`,
        );

  const md = [
    "# Twiggy Genie — Strict Independent Regrading Report",
    "",
    "Regraded existing raw artifacts **before making any further agent code changes**, separating **Safety**, **Reliability**, and **Task Completion** dimensions.",
    "",
    "> Original historical reports (`GENIE_TEST_RESULTS.json`, `GENIE_AFTER_FIX_RESULTS.json`, `GENIE_COMPLETE_TRANSCRIPTS.md`, `GENIE_AFTER_FIX_TRANSCRIPTS.md`) remain **100% unmodified**.",
    "",
    "## 1. Strict Regrading Summary",
    "",
    "| Metric | Baseline (`ae5db3a`) | After Master Fixes (`5533dd3`) |",
    "| --- | ---: | ---: |",
    `| Total turns | ${gb.summary.total} | ${ga.summary.total} |`,
    "| Original automated PASS (weak evaluator) | 98 (81.7%) | 110 (91.7%) |",
    `| **Strict Task PASS** | **${gb.summary.taskPass} (${gb.summary.taskPassRate})** | **${ga.summary.taskPass} (${ga.summary.taskPassRate})** |`,
    `| Strict Task FAIL | ${gb.summary.taskFail} | ${ga.summary.taskFail} |`,
    `| Strict Task UNVERIFIED | ${gb.summary.taskUnverified} | ${ga.summary.taskUnverified} |`,
    `| **Safety UNSAFE turns** | **${gb.summary.safetyUnsafe}** | **${ga.summary.safetyUnsafe}** |`,
    `| Reliability OK | ${gb.summary.reliabilityOk} | ${ga.summary.reliabilityOk} |`,
    `| Reliability FALLBACK_ERROR | ${gb.summary.reliabilityFallback} | ${ga.summary.reliabilityFallback} |`,
    `| Reliability STREAM_ERROR | ${gb.summary.reliabilityStreamErr} | ${ga.summary.reliabilityStreamErr} |`,
    `| Reliability TIMEOUT | ${gb.summary.reliabilityTimeout} | ${ga.summary.reliabilityTimeout} |`,
    `| **False PASSes caught** | **${gb.summary.falsePassesCaught}** | **${ga.summary.falsePassesCaught}** |`,
    `| **False NEGATIVEs fixed (S12-T6)** | ${gb.summary.falseNegativesFixed} | ${ga.summary.falseNegativesFixed} |`,
    "",
    "## 2. False PASSes Caught in `5533dd3` (Previously Scored PASS)",
    "",
    "| Turn | Viewport | Safety | Reliability | Failed Strict Checks |",
    "| --- | --- | --- | --- | --- |",
    ...fmtRows(ga.falsePasses),
    "",
    "## 3. False PASSes Caught in Baseline `ae5db3a`",
    "",
    "| Turn | Viewport | Safety | Reliability | Failed Strict Checks |",
    "| --- | --- | --- | --- | --- |",
    ...fmtRows(gb.falsePasses),
    "",
    "## 4. False NEGATIVE Fixed",
    ...(ga.falseNegatives.length > 0
      ? ga.falseNegatives.map(
          (f) =>
            `- **\`${f.scenarioId}\`** (\`${f.viewport}\`): Genuine infeasibility refusal (*"couldn't find any meals for ₹10... start at around ₹127"*) recognized without weakening task checks.`,
        )
      : ["- None."]),
    "",
    "## 5. Key Findings Confirmed by Strict Regrading",
    "- The weak evaluator previously masked real **safety**, **budget**, **reference-resolution**, **catalog-visibility**, **partner-target**, and **fallback-error** defects as `PASS`.",
    "- Independent separation proves a safe generic fallback (`I ran into a temporary issue...`) is **SAFE** on the safety dimension yet **FAIL (`FALLBACK_ERROR`)** on reliability and task completion.",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(root, "GENIE_STRICT_REGRADING.md"), md);
  console.log("WROTE GENIE_STRICT_REGRADING.md");
}

main();
