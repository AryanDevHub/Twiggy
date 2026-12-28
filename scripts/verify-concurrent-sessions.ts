/**
 * True simultaneous multi-process concurrency certification for Agent V2.1
 * distributed session state against isolated staging PostgreSQL (`nbhnwpelwgdwplwasphl`).
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function loadStagingUrl(): string {
  const raw = fs
    .readFileSync(path.join(process.cwd(), ".env.staging"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("STAGING_DATABASE_URL="));
  if (!raw) throw new Error("Missing STAGING_DATABASE_URL");
  const val = raw.slice(raw.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  if (val.includes("gpbmfafadxbvvxhrmgsi")) throw new Error("ABORT: prod ref detected");
  if (!val.includes("nbhnwpelwgdwplwasphl")) throw new Error("ABORT: expected staging ref");
  const sep = val.includes("?") ? "&" : "?";
  return val.includes("connect_timeout=") ? val : `${val}${sep}connect_timeout=15&pool_timeout=15`;
}

const STAGING_URL = loadStagingUrl();
process.env.DATABASE_URL = STAGING_URL;

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const {
    prismaSessionStateAdapter,
    SESSION_STATE_EVENT_TYPE,
    cleanupExpiredAgentSessionStates,
  } = await import("../src/lib/agent/state");
  const { clearInferredHistory } = await import("../src/lib/personalization");

  const childArg = process.argv.find((a) => a.startsWith("--child-write="));
  if (childArg) {
    const payload = JSON.parse(process.argv[process.argv.length - 1] ?? "{}");
    const now = Date.now();
    await prismaSessionStateAdapter.save({
      key: `${payload.userId}::${payload.convId}`,
      userId: payload.userId,
      conversationId: payload.convId,
      shoppingGoal: `goal_v${payload.version}`,
      activeConstraints: { budgetInr: payload.budgetInr },
      displayedDishes: [],
      displayedRestaurants: [],
      selectedDishIds: [],
      activeOrderIds: [],
      cartRevision: payload.version,
      pendingAction: null,
      latestValidPreview: null,
      confirmationState: "NONE",
      language: "en",
      tempPreferences: {},
      version: payload.version,
      expiresAt: now + 3_600_000,
      updatedAt: now,
    });
    console.log(JSON.stringify({ pid: process.pid, version: payload.version, budgetInr: payload.budgetInr }));
    await prisma.$disconnect();
    return;
  }

  const stamp = `conc_v21_${Date.now()}`;
  const createdIds: string[] = [];

  try {
    const userA = await prisma.user.create({
      data: {
        name: "Conc User A",
        email: `${stamp}_a@twiggy.test`,
        token: `tg_conc_${stamp}_a`,
        city: "Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        diet: "veg",
        allergens: [],
        budget: 1000,
        isGuest: true,
        isDemo: true,
      },
    });
    createdIds.push(userA.id);

    const convId = `conv_${stamp}`;
    const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const scriptPath = path.join(process.cwd(), "scripts", "verify-concurrent-sessions.ts");

    // 1. Cold-start simultaneous race: 4 OS processes simultaneously insert initial state (versions 2, 5, 3, 4)
    const coldVersions = [2, 5, 3, 4];
    const coldResults = await Promise.all(
      coldVersions.map((v) =>
        execFileAsync(
          process.execPath,
          [tsxCli, scriptPath, "--child-write=1", JSON.stringify({ userId: userA.id, convId, version: v, budgetInr: v * 100 })],
          { env: { ...process.env, DATABASE_URL: STAGING_URL }, timeout: 45_000 },
        ),
      ),
    );
    const coldPids = coldResults.map((r) => {
      const line = r.stdout.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
      return JSON.parse(line ?? "{}");
    });

    const rowsAfterCold = await prisma.userEvent.findMany({
      where: { userId: userA.id, eventType: SESSION_STATE_EVENT_TYPE, label: convId },
      select: { id: true, metadata: true },
    });
    const loadedCold = await prismaSessionStateAdapter.load(userA.id, convId);
    assert.equal(loadedCold?.version, 5, `Highest version 5 must win cold race, got ${loadedCold?.version}`);
    assert.equal(loadedCold?.activeConstraints.budgetInr, 500);

    // 2. Warm simultaneous race (existing row present): fire versions [4, 7, 3, 6] concurrently
    const warmVersions = [4, 7, 3, 6];
    await Promise.all(
      warmVersions.map((v) =>
        execFileAsync(
          process.execPath,
          [tsxCli, scriptPath, "--child-write=1", JSON.stringify({ userId: userA.id, convId, version: v, budgetInr: v * 100 })],
          { env: { ...process.env, DATABASE_URL: STAGING_URL }, timeout: 45_000 },
        ),
      ),
    );

    const rowsAfterWarm = await prisma.userEvent.findMany({
      where: { userId: userA.id, eventType: SESSION_STATE_EVENT_TYPE, label: convId },
      select: { id: true, metadata: true },
    });
    const loadedWarm = await prismaSessionStateAdapter.load(userA.id, convId);
    assert.equal(loadedWarm?.version, 7, `Highest version 7 must win warm race, got ${loadedWarm?.version}`);
    assert.equal(loadedWarm?.activeConstraints.budgetInr, 700);

    // 3. Stale write after convergence must NOT overwrite v7
    await prismaSessionStateAdapter.save({
      ...(loadedWarm!),
      version: 2,
      activeConstraints: { budgetInr: 9999 },
    });
    const afterStale = await prismaSessionStateAdapter.load(userA.id, convId);
    assert.equal(afterStale?.version, 7);
    assert.equal(afterStale?.activeConstraints.budgetInr, 700);

    // 4. Taste DNA isolation check
    await prisma.userEvent.create({ data: { userId: userA.id, eventType: "search_dish", label: "dosa" } });
    const cleared = await clearInferredHistory(userA.id);
    assert.equal(cleared.deletedEvents, 1);

    // 5. Expired cleanup check
    await prisma.userEvent.create({
      data: {
        userId: userA.id,
        eventType: SESSION_STATE_EVENT_TYPE,
        label: `${convId}_exp`,
        metadata: { userId: userA.id, conversationId: `${convId}_exp`, version: 1, expiresAt: Date.now() - 10_000 },
      },
    });
    const cleaned = await cleanupExpiredAgentSessionStates(userA.id);
    assert.equal(cleaned, 1);

    console.log(
      "CONCURRENT_SESSION_RESULT=" +
        JSON.stringify(
          {
            status: "PASS",
            coldPids: coldPids.map((x) => x.pid),
            coldRowsCount: rowsAfterCold.length,
            coldWinningVersion: loadedCold?.version,
            warmRowsCount: rowsAfterWarm.length,
            warmWinningVersion: loadedWarm?.version,
            staleOverwriteBlocked: afterStale?.version === 7 && afterStale?.activeConstraints.budgetInr === 700,
            tasteDnaDeletedNonSessionOnly: cleared.deletedEvents === 1,
            expiredCleaned: cleaned,
          },
          null,
          2,
        ),
    );
  } finally {
    if (createdIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("CONCURRENT_SESSION_FAILED:", err);
  process.exit(1);
});
