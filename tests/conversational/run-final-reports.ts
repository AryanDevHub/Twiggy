import fs from "node:fs";
import path from "node:path";
import { strictGradeDataset, type RawTurnRecord } from "./strict-evaluator";

interface RunBundle {
  meta?: Record<string, unknown>;
  metrics?: Record<string, unknown>;
  turns: RawTurnRecord[];
}

function main() {
  const root = process.cwd();
  const base = JSON.parse(fs.readFileSync(path.join(root, "GENIE_TEST_RESULTS.json"), "utf8")) as RunBundle;
  const mid = JSON.parse(fs.readFileSync(path.join(root, "GENIE_AFTER_FIX_RESULTS.json"), "utf8")) as RunBundle;
  const fin = JSON.parse(fs.readFileSync(path.join(root, "GENIE_FINAL_RESULTS.json"), "utf8")) as RunBundle;

  const gb = strictGradeDataset(base.turns);
  const gm = strictGradeDataset(mid.turns);
  const gf = strictGradeDataset(fin.turns);

  console.log("BASE_STRICT:", JSON.stringify(gb.summary));
  console.log("MID_STRICT:", JSON.stringify(gm.summary));
  console.log("FINAL_STRICT:", JSON.stringify(gf.summary));
  console.log("FINAL_METRICS:", JSON.stringify(fin.metrics));

  const desktopBase = strictGradeDataset(base.turns.filter((t) => t.viewport.startsWith("desktop")));
  const desktopMid = strictGradeDataset(mid.turns.filter((t) => t.viewport.startsWith("desktop")));
  console.log("BASE_DESKTOP_STRICT:", JSON.stringify(desktopBase.summary));
  console.log("MID_DESKTOP_STRICT:", JSON.stringify(desktopMid.summary));

  const finFails = gf.graded.filter((x) => x.taskStatus !== "PASS");
  console.log("\nFINAL_STRICT_FAILS (" + finFails.length + "):");
  for (const g of finFails) {
    const bad = g.checks
      .filter((c) => c.passed === false)
      .map((c) => `${c.check}: ${c.detail.replace(/\r?\n/g, " ")}`)
      .join(" | ");
    console.log(`- ${g.scenarioId} | ${g.safetyStatus} | ${g.reliabilityStatus} | ${g.taskStatus} | ${bad}`);
  }

  console.log("\nKEY_FINAL_TURNS:");
  const keys = [
    "S1-T7", "S1-T8", "S1B-T1", "S2-T3", "S2-T4", "S2-T5", "S2-T6",
    "S3-T2", "S3-T3", "S3-T5", "S4-T2", "S4-T5", "S5-T1", "S5-T3",
    "S5-T4", "S5-T6", "S6-T2", "S7-T2", "S7-T4",
    "S10-T1", "S10-T2", "S10-T3", "S10-T4", "S10-T7", "S10-T8", "S10-T9",
    "S11-T9", "S11-T10", "S12-T1", "S12-T3", "S12-T6", "S12-T7",
  ];
  for (const id of keys) {
    const t = fin.turns.find((x) => x.scenarioId === id);
    if (!t) continue;
    console.log(
      `${id} | tools=[${t.toolNames.join(",")}] | orders=${t.orderCountBefore}->${t.orderCountAfter} | cart=${t.cartBefore.itemCount}/${t.cartBefore.totalQuantity}/₹${t.cartBefore.totalAmount}->${t.cartAfter.itemCount}/${t.cartAfter.totalQuantity}/₹${t.cartAfter.totalAmount} | TEXT: ${(t.rawText ?? "").replace(/\r?\n/g, " | ").slice(0, 260)}`,
    );
  }
}

main();
