import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

function loadStagingUrl(): string {
  const envPath = path.resolve(process.cwd(), ".env.staging");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.staging is required to run Playwright E2E against staging.");
  }
  const line = fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("STAGING_DATABASE_URL="));
  if (!line) {
    throw new Error("STAGING_DATABASE_URL missing in .env.staging");
  }
  const url = line.slice("STAGING_DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  const u = new URL(url);
  const projectRef = u.username.split(".")[1] || "";
  if (projectRef === "gpbmfafadxbvvxhrmgsi" || projectRef !== "nbhnwpelwgdwplwasphl") {
    throw new Error(`Refusing to run E2E against non-staging projectRef=${projectRef}`);
  }
  if (!u.searchParams.has("connection_limit")) {
    u.searchParams.set("connection_limit", "3");
    u.searchParams.set("pool_timeout", "20");
  }
  return u.toString();
}

const stagingDbUrl = loadStagingUrl();

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npx next start -p 3100",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      DATABASE_URL: stagingDbUrl,
    },
  },
});
