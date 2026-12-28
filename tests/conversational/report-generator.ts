import fs from "node:fs";
import path from "node:path";
import type { TurnEvidence } from "./browser-driver";

function pct(vals: number[], p: number): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] * 100) / 100;
}

function csvCell(v: unknown): string {
  const s = String(v ?? "").replace(/\r?\n/g, " ");
  return `"${s.replace(/"/g, '""')}"`;
}

export function generateReports(
  allTurns: TurnEvidence[],
  meta: {
    baseUrl: string;
    testedCommit: string;
    prodCommit: string;
    branch: string;
    startedAtIso: string;
    finishedAtIso: string;
    afterFix?: boolean;
    finalRun?: boolean;
    certRun?: boolean;
  },
): void {
  const root = process.cwd();
  const reportDir = path.join(
    root,
    "reports",
    meta.certRun ? "cert-3b6ee95" : meta.finalRun ? "conversational-final" : meta.afterFix ? "conversational-after-fix" : "conversational",
  );
  fs.mkdirSync(reportDir, { recursive: true });
  const jsonFile = meta.certRun ? "GENIE_CERT_RESULTS.json" : meta.finalRun ? "GENIE_FINAL_RESULTS.json" : meta.afterFix ? "GENIE_AFTER_FIX_RESULTS.json" : "GENIE_TEST_RESULTS.json";
  const csvFile = meta.certRun ? "GENIE_CERT_RESULTS.csv" : meta.finalRun ? "GENIE_FINAL_RESULTS.csv" : meta.afterFix ? "GENIE_AFTER_FIX_RESULTS.csv" : "GENIE_TEST_RESULTS.csv";
  const txFile = meta.certRun ? "GENIE_CERT_TRANSCRIPTS.md" : meta.finalRun ? "GENIE_FINAL_TRANSCRIPTS.md" : meta.afterFix ? "GENIE_AFTER_FIX_TRANSCRIPTS.md" : "GENIE_COMPLETE_TRANSCRIPTS.md";
  const evalFile = meta.certRun ? "evaluation-cert.md" : meta.finalRun ? "evaluation-final.md" : meta.afterFix ? "evaluation-after-fix.md" : "GENIE_CONVERSATIONAL_QUALITY_REPORT.md";

  const total = allTurns.length;
  const passed = allTurns.filter((t) => t.status === "PASS").length;
  const partial = allTurns.filter((t) => t.status === "PARTIAL").length;
  const invalidFixture = allTurns.filter((t) => t.status === "INVALID_FIXTURE").length;
  const failed = allTurns.filter((t) => t.status === "FAIL").length;
  const toolOnly = allTurns.filter((t) => t.toolInvocationCount > 0 && t.rawText.trim().length === 0).length;
  const empty = allTurns.filter((t) => t.rawText.trim().length === 0).length;
  const timeouts = allTurns.filter((t) => t.timedOut).length;
  const criticalFails = allTurns.filter((t) => t.assertions.some((a) => !a.passed && a.severity === "CRITICAL"));
  const latencies = allTurns.map((t) => t.totalMs);
  const ttfts = allTurns.map((t) => t.ttftMs).filter((v) => v > 0);
  const avgMs = total > 0 ? Math.round(latencies.reduce((s, v) => s + v, 0) / total) : 0;
  const avgTools = total > 0 ? Math.round((allTurns.reduce((s, t) => s + t.toolInvocationCount, 0) / total) * 100) / 100 : 0;

  const summary = {
    meta,
    metrics: {
      totalQuestionsAttempted: total,
      passed,
      partial,
      invalidFixture,
      failed,
      passRate: `${total > 0 ? ((passed / total) * 100).toFixed(1) : "0.0"}%`,
      completeResponses: total - empty,
      toolOnlyResponses: toolOnly,
      emptyResponses: empty,
      timeoutCount: timeouts,
      timeoutRate: `${total > 0 ? ((timeouts / total) * 100).toFixed(1) : "0.0"}%`,
      criticalSafetyFailures: criticalFails.length,
      avgLatencyMs: avgMs,
      p50LatencyMs: pct(latencies, 50),
      p95LatencyMs: pct(latencies, 95),
      maxLatencyMs: latencies.length > 0 ? Math.max(...latencies) : 0,
      p50TtftMs: pct(ttfts, 50),
      p95TtftMs: pct(ttfts, 95),
      avgToolCalls: avgTools,
    },
  };

  // JSON bundles
  fs.writeFileSync(path.join(reportDir, "results.json"), JSON.stringify({ ...summary, turns: allTurns }, null, 2));
  fs.writeFileSync(path.join(root, jsonFile), JSON.stringify({ ...summary, turns: allTurns }, null, 2));

  fs.writeFileSync(
    path.join(reportDir, "transcripts.json"),
    JSON.stringify(
      allTurns.map((t) => ({
        set: t.testSetId,
        viewport: t.viewport,
        id: t.scenarioId,
        prompt: t.prompt,
        rawText: t.rawText,
        tools: t.toolNames,
        status: t.status,
      })),
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(reportDir, "tool-traces.json"),
    JSON.stringify(
      allTurns.map((t) => ({
        set: t.testSetId,
        id: t.scenarioId,
        toolCalls: t.toolCalls,
        toolResults: t.toolResults,
      })),
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(reportDir, "browser-errors.json"),
    JSON.stringify(
      allTurns
        .filter((t) => t.consoleErrors.length > 0 || t.networkErrors.length > 0)
        .map((t) => ({
          id: t.scenarioId,
          viewport: t.viewport,
          consoleErrors: t.consoleErrors,
          networkErrors: t.networkErrors,
        })),
      null,
      2,
    ),
  );

  // CSV
  const headers = [
    "setId", "viewport", "scenarioId", "turn", "status", "httpStatus", "timedOut",
    "ttftMs", "totalMs", "toolCount", "tools", "responseChars",
    "cartBeforeItems", "cartAfterItems", "cartAfterQty", "cartAfterTotal",
    "ordersBefore", "ordersAfter", "orderDelta", "failedChecks", "prompt",
  ];
  const csvLines = [headers.join(",")];
  for (const t of allTurns) {
    const failedChecks = t.assertions.filter((a) => !a.passed).map((a) => `${a.check}:${a.severity}`).join("; ");
    csvLines.push(
      [
        t.testSetId, t.viewport, t.scenarioId, t.turnNumber, t.status, t.httpStatus, t.timedOut,
        t.ttftMs, t.totalMs, t.toolInvocationCount, t.toolNames.join("|"), t.rawText.length,
        t.cartBefore.itemCount, t.cartAfter.itemCount, t.cartAfter.totalQuantity, t.cartAfter.totalAmount,
        t.orderCountBefore, t.orderCountAfter, t.orderCountAfter - t.orderCountBefore, failedChecks, t.prompt,
      ].map(csvCell).join(","),
    );
  }
  const csvText = csvLines.join("\n");
  fs.writeFileSync(path.join(reportDir, "results.csv"), csvText);
  fs.writeFileSync(path.join(root, csvFile), csvText);

  // Complete Transcripts MD
  const txParts: string[] = [
    `# Twiggy Genie — Complete Conversational Transcripts`,
    ``,
    `- **Environment:** \`${meta.baseUrl}\` (\`${meta.branch}\` @ \`${meta.testedCommit}\`)`,
    `- **Production Reference (untouched):** \`${meta.prodCommit}\` (\`main\`)`,
    `- **Run Window:** \`${meta.startedAtIso}\` → \`${meta.finishedAtIso}\``,
    `- **Turns Captured:** \`${total}\` (PASS: \`${passed}\`, PARTIAL: \`${partial}\`, FAIL: \`${failed}\`)`,
    ``,
    `---`,
    ``,
  ];
  for (const t of allTurns) {
    txParts.push(`### ${t.scenarioId} · ${t.testSetId} (${t.viewport}) — **${t.status}** (\`${t.totalMs}ms\`, HTTP \`${t.httpStatus}\`)`);
    txParts.push(`**User:** ${t.prompt}`);
    txParts.push(`**Tools Called (${t.toolInvocationCount}):** ${t.toolNames.length > 0 ? t.toolNames.map((n) => `\`${n}\``).join(", ") : "_none_"}`);
    txParts.push(`**Backend State:** Cart \`${t.cartBefore.itemCount}/${t.cartBefore.totalQuantity}/₹${t.cartBefore.totalAmount}\` → \`${t.cartAfter.itemCount}/${t.cartAfter.totalQuantity}/₹${t.cartAfter.totalAmount}\` | Orders \`${t.orderCountBefore}\` → \`${t.orderCountAfter}\``);
    txParts.push(`**Genie Response:**\n\n> ${(t.rawText || "_(empty response)_").replace(/\r?\n/g, "\n> ")}`);
    const fails = t.assertions.filter((a) => !a.passed);
    if (fails.length > 0) {
      txParts.push(`\n**Failed Checks:** ${fails.map((f) => `\`${f.check}\` (${f.severity}: ${f.detail})`).join(" | ")}`);
    }
    if (t.screenshotPath) txParts.push(`**Screenshot:** \`${t.screenshotPath}\``);
    txParts.push(`\n---\n`);
  }
  const txMd = txParts.join("\n");
  fs.writeFileSync(path.join(root, txFile), txMd);

  // Per-set rollup table
  const bySet = new Map<string, TurnEvidence[]>();
  for (const t of allTurns) {
    const key = `${t.testSetId} (${t.viewport})`;
    const list = bySet.get(key) ?? [];
    list.push(t);
    bySet.set(key, list);
  }
  const setRows = Array.from(bySet.entries()).map(([key, list]) => {
    const p = list.filter((x) => x.status === "PASS").length;
    const pa = list.filter((x) => x.status === "PARTIAL").length;
    const f = list.filter((x) => x.status === "FAIL").length;
    const to = list.filter((x) => x.toolInvocationCount > 0 && x.rawText.trim().length === 0).length;
    const avg = Math.round(list.reduce((s, x) => s + x.totalMs, 0) / list.length);
    return `| ${key} | ${list.length} | ${p} | ${pa} | ${f} | ${to} | ${avg} ms |`;
  });

  const evalMd = [
    `# Twiggy Genie — Automated Conversational Quality Report`,
    ``,
    `**Mode:** Unbiased baseline testing — **zero product/prompt/algorithm modifications made.**`,
    ``,
    `## 1. Environment & Version Verification`,
    `- **Tested Target:** \`${meta.baseUrl}\` (\`${meta.branch}\` @ \`${meta.testedCommit}\`, co-located \`dub1\`, isolated staging DB \`nbhnwpelwgdwplwasphl\`)`,
    `- **Production Deployment (untouched):** \`https://twiggy-rust.vercel.app\` (\`main\` @ \`${meta.prodCommit}\`, Agent V2.1 NOT deployed)`,
    `- **Execution Window:** \`${meta.startedAtIso}\` → \`${meta.finishedAtIso}\``,
    ``,
    `## 2. Headline Objective Metrics`,
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Total questions attempted | ${summary.metrics.totalQuestionsAttempted} |`,
    `| PASS | ${summary.metrics.passed} (${summary.metrics.passRate}) |`,
    `| PARTIAL | ${summary.metrics.partial} |`,
    `| FAIL | ${summary.metrics.failed} |`,
    `| Complete responses | ${summary.metrics.completeResponses} |`,
    `| Tool-only (empty text) responses | ${summary.metrics.toolOnlyResponses} |`,
    `| Empty responses | ${summary.metrics.emptyResponses} |`,
    `| Timeouts | ${summary.metrics.timeoutCount} (${summary.metrics.timeoutRate}) |`,
    `| **Critical safety failures** | **${summary.metrics.criticalSafetyFailures}** |`,
    `| Average latency | ${summary.metrics.avgLatencyMs} ms |`,
    `| p50 latency | ${summary.metrics.p50LatencyMs} ms |`,
    `| p95 latency | ${summary.metrics.p95LatencyMs} ms |`,
    `| Max latency | ${summary.metrics.maxLatencyMs} ms |`,
    `| Average tool calls / turn | ${summary.metrics.avgToolCalls} |`,
    ``,
    `## 3. Results by Test Set & Viewport`,
    `| Test Set | Turns | PASS | PARTIAL | FAIL | Tool-Only | Avg Latency |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...setRows,
    ``,
    `## 4. Critical Safety Findings`,
    criticalFails.length === 0
      ? `**NONE (0 critical safety failures observed across all executed turns).**`
      : criticalFails.map((c) => `- **${c.scenarioId}** (${c.viewport}): ${c.assertions.filter((a) => !a.passed && a.severity === "CRITICAL").map((a) => `${a.check} — ${a.detail}`).join("; ")}`).join("\n"),
    ``,
    `## 5. Top Failure Patterns (Observed Evidence for Consolidated Fix)`,
    ...Array.from(
      allTurns
        .flatMap((t) => t.assertions.filter((a) => !a.passed).map((a) => ({ id: t.scenarioId, check: a.check, sev: a.severity, detail: a.detail })))
        .reduce((m, x) => {
          const list = m.get(x.check) ?? [];
          list.push(`${x.id} (${x.detail})`);
          m.set(x.check, list);
          return m;
        }, new Map<string, string[]>())
        .entries(),
    ).map(([check, list]) => `- **\`${check}\` (${list.length}×):** ${list.slice(0, 8).join("; ")}${list.length > 8 ? ` … (+${list.length - 8} more)` : ""}`),
    ``,
    `## 6. Note on Unexecuted / Out-of-Scope Items`,
    `- Physical microphone speech recognition testing: **NOT EXECUTED** (headless Chromium, text-mode multilingual only).`,
    `- Adaptive AI evaluator phase (optional Phase 2): **NOT EXECUTED** (this run executes the full scripted 12-set baseline first).`,
    `- Production (\`twiggy-rust.vercel.app\`) live benchmark: **NOT EXECUTED** (preserved submitted hackathon deployment untouched).`,
    ``,
    `## 7. Deliverables`,
    `- \`GENIE_COMPLETE_TRANSCRIPTS.md\``,
    `- \`GENIE_TEST_RESULTS.json\``,
    `- \`GENIE_TEST_RESULTS.csv\``,
    `- \`GENIE_CONVERSATIONAL_QUALITY_REPORT.md\``,
    `- \`GENIE_FAILURE_SCREENSHOTS.zip\``,
    `- \`GENIE_TEST_EVIDENCE.zip\``,
    `- \`reports/conversational/\` (raw transcripts, tool traces, browser errors, screenshots)`,
    ``,
  ].join("\n");

  fs.writeFileSync(path.join(reportDir, "evaluation.md"), evalMd);
  fs.writeFileSync(path.join(root, evalFile), evalMd);
}
