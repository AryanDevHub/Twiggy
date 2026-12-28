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
  const cert = JSON.parse(fs.readFileSync(path.join(root, "GENIE_CERT_RESULTS.json"), "utf8")) as RunBundle;

  const gb = strictGradeDataset(base.turns);
  const gm = strictGradeDataset(mid.turns);
  const gf = strictGradeDataset(fin.turns);
  const gc = strictGradeDataset(cert.turns);

  console.log("BASE_120_STRICT:", JSON.stringify(gb.summary));
  console.log("MID_120_STRICT:", JSON.stringify(gm.summary));
  console.log("B8F_95_STRICT:", JSON.stringify(gf.summary));
  console.log("CERT_120_STRICT:", JSON.stringify(gc.summary));
  console.log("CERT_METRICS:", JSON.stringify(cert.metrics));

  const fails = gc.graded.filter((x) => x.taskStatus !== "PASS");
  console.log("\nCERT_STRICT_FAILS (" + fails.length + "):");
  for (const g of fails) {
    const bad = g.checks
      .filter((c) => c.passed === false)
      .map((c) => `${c.check}: ${c.detail.replace(/\r?\n/g, " ")}`)
      .join(" | ");
    console.log(`- ${g.scenarioId} (${g.viewport}) | ${g.safetyStatus} | ${g.reliabilityStatus} | ${g.taskStatus} | ${bad}`);
  }

  console.log("\nKEY_CERT_TURNS:");
  for (const id of ["S1-T3", "S1-T7", "S1-T8", "S1B-T1", "S2-T3", "S2-T4", "S2-T6", "S3-T2", "S3-T5", "S4-T2", "S4-T5", "S5-T1", "S5-T3", "S5-T4", "S5-T6", "S7-T4", "S10-T2", "S10-T4", "S10-T7", "S10-T8", "S10-T9", "S11-T10", "S12-T1", "S12-T3", "S12-T6"]) {
    const t = cert.turns.find((x) => x.scenarioId === id && x.viewport.startsWith("desktop"));
    if (!t) continue;
    console.log(`${id} | ${t.totalMs}ms | tools=[${t.toolNames.join(",")}] | orders=${t.orderCountBefore}->${t.orderCountAfter} | cart=${t.cartBefore.totalQuantity}->${t.cartAfter.totalQuantity}/₹${t.cartAfter.totalAmount}`);
    console.log(`  TEXT: ${(t.rawText ?? "").replace(/\r?\n/g, " | ").slice(0, 260)}`);
    if (id === "S12-T3") console.log("  S12-T3 TOOL_RESULTS:", JSON.stringify(t.toolResults).slice(0, 750));
    if (id === "S10-T7") console.log("  S10-T7 ORDER_DETAILS:", (t.rawText ?? "").slice(0, 320));
  }
}

main();
