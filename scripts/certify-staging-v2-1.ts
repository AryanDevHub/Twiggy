/**
 * Physical cross-process & real-PostgreSQL certification script for Agent V2.1.
 *
 * SAFETY: Strictly refuses to run unless STAGING_DATABASE_URL points exclusively
 * to staging project ref `nbhnwpelwgdwplwasphl` and NEVER `gpbmfafadxbvvxhrmgsi`.
 * All created disposable records are deleted in finally{}.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function loadStagingDatabaseUrl(): string {
  const envPath = path.join(process.cwd(), ".env.staging");
  if (!fs.existsSync(envPath)) {
    throw new Error("Missing .env.staging");
  }
  const raw = fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("STAGING_DATABASE_URL="));
  if (!raw) throw new Error("Missing STAGING_DATABASE_URL in .env.staging");
  const val = raw.slice(raw.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  if (val.includes("gpbmfafadxbvvxhrmgsi")) {
    throw new Error("SAFETY ABORT: production project ref detected in .env.staging");
  }
  if (!val.includes("nbhnwpelwgdwplwasphl")) {
    throw new Error("SAFETY ABORT: expected staging project ref nbhnwpelwgdwplwasphl");
  }
  const sep = val.includes("?") ? "&" : "?";
  const withTimeouts = val.includes("connect_timeout=") ? val : `${val}${sep}connect_timeout=15&pool_timeout=15`;
  return withTimeouts;
}

const STAGING_URL = loadStagingDatabaseUrl();
process.env.DATABASE_URL = STAGING_URL;

async function runChild(mode: string, args: Record<string, unknown>): Promise<string> {
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs"),
      path.join(process.cwd(), "scripts", "certify-staging-v2-1.ts"),
      `--child=${mode}`,
      JSON.stringify(args),
    ],
    {
      env: { ...process.env, DATABASE_URL: STAGING_URL },
      timeout: 30_000,
    },
  );
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const jsonLine = [...lines].reverse().find((l) => l.startsWith("{") && l.endsWith("}"));
  if (!jsonLine) {
    throw new Error(`Child ${mode} did not emit JSON. Output:\n${stdout.slice(0, 600)}`);
  }
  return jsonLine;
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { addToCart, viewCart, previewOrder, placeOrder, CommerceError } = await import("../src/lib/commerce");
  const { planOptimalMealCombo } = await import("../src/lib/agent/planner");
  const { sanitizeDescription, validateDishForUser } = await import("../src/lib/policy");
  const { estimateTravelMinutes } = await import("../src/lib/city-coords");
  const { clearInferredHistory, buildTasteDna } = await import("../src/lib/personalization");
  const { cleanupExpiredAgentSessionStates, SESSION_STATE_EVENT_TYPE } = await import("../src/lib/agent/state");

  const childArg = process.argv.find((a) => a.startsWith("--child="));
  if (childArg) {
    const mode = childArg.slice("--child=".length);
    const payload = JSON.parse(process.argv[process.argv.length - 1] ?? "{}");
    const {
      loadDistributedSessionState,
      persistDistributedSessionState,
      recordDisplayedResults,
      resolveConversationalReference,
      clearInMemorySessionCacheOnly,
    } = await import("../src/lib/agent/state");
    const { extractStructuredIntent } = await import("../src/lib/agent/intent");

    clearInMemorySessionCacheOnly();
    if (mode === "write") {
      const state = await loadDistributedSessionState(payload.userId, payload.convId);
      recordDisplayedResults(state, { dishes: payload.dishes });
      state.activeConstraints.budgetInr = 750;
      await persistDistributedSessionState(state);
      console.log(JSON.stringify({ ok: true, version: state.version, pid: process.pid }));
    } else if (mode === "read-and-add") {
      const state = await loadDistributedSessionState(payload.userId, payload.convId);
      const res = resolveConversationalReference(
        extractStructuredIntent("add the second one"),
        state,
        [],
      );
      if (!res.resolvedDish) throw new Error("Failed to resolve second dish across OS processes");
      const user = await prisma.user.findUniqueOrThrow({ where: { id: payload.userId } });
      const cart = await addToCart(user, { dishId: res.resolvedDish.dishId, quantity: 1 });
      console.log(
        JSON.stringify({
          ok: true,
          pid: process.pid,
          version: state.version,
          selectedDishId: res.resolvedDish.dishId,
          cartItems: cart.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity, totalAmount: cart.totalAmount })),
        }),
      );
    } else if (mode === "write-stale") {
      const state = await loadDistributedSessionState(payload.userId, payload.convId);
      state.version = 1; // intentionally stale
      state.activeConstraints.budgetInr = 99999;
      const { prismaSessionStateAdapter } = await import("../src/lib/agent/state");
      await prismaSessionStateAdapter.save(state);
      const after = await prismaSessionStateAdapter.load(payload.userId, payload.convId);
      console.log(JSON.stringify({ ok: true, persistedBudgetAfterStale: after?.activeConstraints.budgetInr, persistedVersion: after?.version }));
    } else if (mode === "isolate-check") {
      const state = await loadDistributedSessionState(payload.userId, payload.convId);
      console.log(JSON.stringify({ ok: true, displayedCount: state.displayedDishes.length }));
    }
    await prisma.$disconnect();
    return;
  }

  const stamp = `cert_v21_${Date.now()}`;
  const createdUserIds: string[] = [];
  const report: Record<string, unknown> = {
    stagingProjectRef: "nbhnwpelwgdwplwasphl",
    timestamp: new Date().toISOString(),
  };

  try {
    console.error("[step 0] cleaning any stale cert_v21_ fixtures...");
    const oldCertUsers = await prisma.user.findMany({
      where: { email: { startsWith: "cert_v21_" } },
      select: { id: true },
    });
    if (oldCertUsers.length > 0) {
      const ids = oldCertUsers.map((u) => u.id);
      await prisma.notification.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
      await prisma.order.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
    }

    // Seed 2 disposable test users
    console.error("[step 1] seeding disposable test users...");
    const userA = await prisma.user.create({
      data: {
        name: "Cert User A",
        email: `${stamp}_a@twiggy.test`,
        token: `tg_cert_${stamp}_a`,
        city: "Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        diet: "veg",
        allergens: ["peanut"],
        budget: 1200,
        isGuest: true,
        isDemo: true,
      },
    });
    createdUserIds.push(userA.id);

    const userB = await prisma.user.create({
      data: {
        name: "Cert User B",
        email: `${stamp}_b@twiggy.test`,
        token: `tg_cert_${stamp}_b`,
        city: "Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        diet: "jain",
        allergens: [],
        budget: 1000,
        isGuest: true,
        isDemo: true,
      },
    });
    createdUserIds.push(userB.id);

    // Fetch 2 real safe Bengaluru dishes from 2 different open non-suspended restaurants
    const candidateDishes = await prisma.dish.findMany({
      where: {
        isAvailable: true,
        vegType: "veg",
        restaurant: {
          city: { equals: "Bengaluru", mode: "insensitive" },
          isOpen: true,
          isSuspended: false,
          isDemo: false,
          isDemoTemplate: false,
        },
      },
      include: { restaurant: true },
      orderBy: [{ rating: "desc" }, { id: "asc" }],
      take: 60,
    });
    const safeForA = candidateDishes.filter((d) => validateDishForUser(d, userA).allowed);
    assert.ok(safeForA.length >= 2, "Need >=2 safe Bengaluru dishes");
    const dish1 = safeForA[0]!;
    const dish2 = safeForA.find((d) => d.restaurantId !== dish1.restaurantId) ?? safeForA[1]!;

    // 1. Physical Cross-Process Test (Process A -> terminate -> Process B reads & mutates DB cart)
    console.error("[step 2] spawning Process A (write)...");
    const convId = `conv_${stamp}`;
    const outA = JSON.parse(
      await runChild("write", {
        userId: userA.id,
        convId,
        dishes: [
          { dishId: dish1.id, restaurantId: dish1.restaurantId, restaurantName: dish1.restaurant.name, name: dish1.name, price: dish1.price },
          { dishId: dish2.id, restaurantId: dish2.restaurantId, restaurantName: dish2.restaurant.name, name: dish2.name, price: dish2.price },
        ],
      }),
    );
    console.error("[step 3] spawning Process B (read-and-add)...");
    const outB = JSON.parse(
      await runChild("read-and-add", { userId: userA.id, convId }),
    );
    assert.notEqual(outA.pid, outB.pid, "Process A and B must be distinct OS processes");
    assert.equal(outB.selectedDishId, dish2.id, "Process B must resolve 'second one' to dish2");

    // Verify actual CartItem in PostgreSQL
    const dbCart = await prisma.cart.findUniqueOrThrow({
      where: { userId: userA.id },
      include: { items: true },
    });
    assert.equal(dbCart.items.length, 1);
    assert.equal(dbCart.items[0]!.dishId, dish2.id);

    // 2. Monotonic version guard against stale overwrite from separate process
    console.error("[step 4] spawning stale-version overwrite check...");
    const staleRes = JSON.parse(
      await runChild("write-stale", { userId: userA.id, convId }),
    );
    assert.equal(staleRes.persistedBudgetAfterStale, 750, "Stale write must NOT overwrite newer snapshot!");
    assert.equal(staleRes.persistedVersion, outA.version);

    const rowCount = await prisma.userEvent.count({
      where: { userId: userA.id, eventType: SESSION_STATE_EVENT_TYPE, label: convId },
    });
    assert.equal(rowCount, 1, "Retention must keep strictly 1 row per conversation");

    // 3. Isolation: different conversation & different user
    const otherConv = JSON.parse(await runChild("isolate-check", { userId: userA.id, convId: `${convId}_other` }));
    const otherUser = JSON.parse(await runChild("isolate-check", { userId: userB.id, convId }));
    assert.equal(otherConv.displayedCount, 0);
    assert.equal(otherUser.displayedCount, 0);

    // 4. Taste DNA isolation (buildTasteDna excludes & clearInferredHistory preserves session state)
    await prisma.userEvent.create({
      data: { userId: userA.id, eventType: "search_dish", label: "paneer" },
    });
    await buildTasteDna(userA);
    const cleared = await clearInferredHistory(userA.id);
    assert.equal(cleared.deletedEvents, 1, "Only non-session Taste DNA event may be deleted");
    const stillThere = await prisma.userEvent.count({
      where: { userId: userA.id, eventType: SESSION_STATE_EVENT_TYPE },
    });
    assert.equal(stillThere, 1, "Agent session state must survive Taste DNA reset!");

    // 5. Expired state cleanup
    await prisma.userEvent.create({
      data: {
        userId: userA.id,
        eventType: SESSION_STATE_EVENT_TYPE,
        label: `${convId}_expired`,
        metadata: { userId: userA.id, conversationId: `${convId}_expired`, version: 1, expiresAt: Date.now() - 5000 },
      },
    });
    const cleaned = await cleanupExpiredAgentSessionStates(userA.id);
    assert.equal(cleaned, 1);

    report.crossProcessState = {
      status: "PASS",
      pidA: outA.pid,
      pidB: outB.pid,
      resolvedDishId: outB.selectedDishId,
      staleOverwriteBlocked: true,
      retainedRowsPerConv: rowCount,
      tasteDnaIsolated: true,
      expiredCleaned: cleaned,
    };

    // 6. Real Staging Catalog Meal Optimizer Verification + Separate Latency Measurements
    console.error("[step 5] running real staging catalog meal optimizer...");
    const dbStart = Date.now();
    const rawDishes = await prisma.dish.findMany({
      where: {
        isAvailable: true,
        restaurant: {
          city: { equals: "Bengaluru", mode: "insensitive" },
          isOpen: true,
          isSuspended: false,
          isDemo: false,
          isDemoTemplate: false,
        },
      },
      include: { restaurant: true },
      orderBy: [{ rating: "desc" }, { price: "asc" }],
      take: 120,
    });
    const candidateRetrievalMs = Date.now() - dbStart;
    const catalog = rawDishes.map((d) => ({
      id: d.id,
      restaurantId: d.restaurantId,
      restaurantName: sanitizeDescription(d.restaurant.name),
      name: sanitizeDescription(d.name),
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes: d.prepMinutes + estimateTravelMinutes({ lat: d.restaurant.lat, lng: d.restaurant.lng }, { lat: userA.lat, lng: userA.lng }),
      rating: d.rating,
      spiceLevel: d.spiceLevel,
      isAvailable: d.isAvailable,
      isOpen: d.restaurant.isOpen,
      fitnessTags: d.fitnessTags,
    }));

    const mixedPlan = planOptimalMealCombo({
      catalog,
      participants: [
        { name: "UserA", diet: userA.diet, allergens: userA.allergens },
        { name: "Friend", diet: "nonveg", allergens: ["shellfish"] },
      ],
      budgetInr: 1200,
      nutritionGoal: "high_protein",
      maxEtaMinutes: 60,
    });
    assert.equal(mixedPlan.feasible, true, `Expected feasible mixed plan, got ${mixedPlan.explanation}`);
    assert.ok(mixedPlan.payableTotalInr <= 1200);
    for (const sel of mixedPlan.selections) {
      const dbCheck = rawDishes.find((d) => d.id === sel.dish.id);
      assert.ok(dbCheck, `Dish ${sel.dish.id} must exist in staging DB`);
      assert.equal(dbCheck.isAvailable, true);
      assert.equal(dbCheck.restaurant.isOpen, true);
      assert.equal(dbCheck.restaurant.isSuspended, false);
    }

    report.stagingOptimizer = {
      status: "PASS",
      candidateCount: catalog.length,
      candidateRetrievalMs,
      optimizerMs: mixedPlan.optimizerMs,
      optimizerStatus: mixedPlan.status,
      nodesVisited: mixedPlan.nodesVisited,
      payableTotalInr: mixedPlan.payableTotalInr,
      uniqueKitchens: mixedPlan.uniqueRestaurants.length,
    };

    // 7. Real Financial Parity: Planner -> Cart -> Preview -> Persisted Order + Replay/Tamper Locks
    console.error("[step 6] running real financial parity & replay/tamper checks...");
    await prisma.cartItem.deleteMany({ where: { cart: { userId: userA.id } } });
    const planSingle = planOptimalMealCombo({
      catalog,
      participants: [{ name: "UserA", diet: userA.diet, allergens: userA.allergens }],
      budgetInr: 1200,
    });
    assert.equal(planSingle.feasible, true);
    const chosenDishId = planSingle.selections[0]!.dish.id;
    const cartAfter = await addToCart(userA, { dishId: chosenDishId, quantity: 1 });
    assert.equal(cartAfter.totalAmount, planSingle.payableTotalInr, "Planner total must match DB cart total!");

    // Multi-kitchen parity test
    const otherKitchenDish = safeForA.find((d) => d.restaurantId !== planSingle.selections[0]!.dish.restaurantId);
    if (otherKitchenDish) {
      await addToCart(userA, { dishId: otherKitchenDish.id, quantity: 1 });
    }
    const viewed = await viewCart(userA);
    const preview = await previewOrder(userA, { deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru" });
    assert.equal(preview.summary.totalAmount, viewed.totalAmount, "Preview must match viewCart");

    const placed = await placeOrder(userA, {
      confirmationId: preview.confirmation_id,
      deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru",
    });
    const persistedSum = (
      await prisma.order.findMany({ where: { userId: userA.id }, select: { totalAmount: true } })
    ).reduce((s, o) => s + o.totalAmount, 0);
    assert.equal(persistedSum, preview.summary.totalAmount, "Persisted DB order sum must equal preview total!");

    // Replay confirmation_id must be rejected
    let replayCode = "";
    try {
      await placeOrder(userA, {
        confirmationId: preview.confirmation_id,
        deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru",
      });
    } catch (e) {
      replayCode = e instanceof CommerceError ? e.code : "OTHER";
    }
    assert.equal(replayCode, "CONFIRMATION_REUSED");

    // Cart mutation after preview must invalidate confirmation_id
    await addToCart(userA, { dishId: chosenDishId, quantity: 1 });
    const preview2 = await previewOrder(userA, { deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru" });
    await addToCart(userA, { dishId: chosenDishId, quantity: 1 });
    let tamperCode = "";
    try {
      await placeOrder(userA, {
        confirmationId: preview2.confirmation_id,
        deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru",
      });
    } catch (e) {
      tamperCode = e instanceof CommerceError ? e.code : "OTHER";
    }
    assert.equal(tamperCode, "CART_HASH_MISMATCH");

    report.financialParity = {
      status: "PASS",
      plannerToCartSingleMatch: true,
      multiKitchenPreviewTotal: preview.summary.totalAmount,
      persistedOrderSum: persistedSum,
      placedOrdersCount: Array.isArray(placed.orders) ? placed.orders.length : 1,
      replayRejectedWith: replayCode,
      tamperRejectedWith: tamperCode,
    };

    console.log("STAGING_CERTIFICATION_RESULT=" + JSON.stringify(report, null, 2));
  } finally {
    // Complete cleanup of disposable test users (cascades carts, events, confirmations)
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.order.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("STAGING_CERTIFICATION_FAILED:", err);
  process.exit(1);
});
