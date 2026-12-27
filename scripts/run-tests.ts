import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const testsDir = path.join(process.cwd(), "tests");
const testFiles = fs
  .readdirSync(testsDir)
  .filter((f) => f.endsWith(".test.ts"))
  .sort();

if (testFiles.length === 0) {
  console.error("No .test.ts files found in tests/");
  process.exit(1);
}

console.log(`Discovered ${testFiles.length} test files in tests/`);

let failedFiles = 0;
for (const file of testFiles) {
  const fullPath = path.join("tests", file);
  console.log(`\n=== Running ${fullPath} ===`);
  const res = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["tsx", fullPath],
    {
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );
  if (res.status !== 0) {
    failedFiles += 1;
    console.error(`FAILED: ${fullPath} (exit ${res.status ?? 1})`);
  }
}

console.log(
  `\nSummary: ${testFiles.length - failedFiles}/${testFiles.length} test files passed.`,
);
if (failedFiles > 0) {
  process.exit(1);
}
