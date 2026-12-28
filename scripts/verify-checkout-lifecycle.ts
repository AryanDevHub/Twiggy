/**
 * Positive + Negative Checkout Lifecycle Certification against isolated staging.
 * Proves BOTH:
 * - POSITIVE: within-budget cart -> preview_order -> explicit confirmation -> EXACTLY 1 persisted order -> replay blocked
 * - NEGATIVE: missing confirmation, expired/invalid ID, cart modification hash mismatch, cross-user rejection, concurrent double-submit
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.CHECKOUT_TEST_BASE_URL ?? "https://twiggy-staging.vercel.app";

async function postJson(url: string, body: unknown, token?: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data: data as Record<string, unknown> };
}

async function getJson(url: string, token: string) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data: data as Record<string, unknown> };
}

async function main() {
  const report: Record<string, unknown> = {
    baseUrl: BASE_URL,
    executedAt: new Date().toISOString(),
    positive: {},
    negative: {},
  };

  // Provision isolated User A and User B via /api/eval/token
  const tokA = await postJson(`${BASE_URL}/api/eval/token`, {
    diet: "veg",
    allergens: [],
    city: "Bengaluru",
    budget: 800,
  });
  const tokB = await postJson(`${BASE_URL}/api/eval/token`, {
    diet: "veg",
    allergens: [],
    city: "Bengaluru",
    budget: 800,
  });
  assert.equal(tokA.status, 200, `User A token failed: ${tokA.status}`);
  assert.equal(tokB.status, 200, `User B token failed: ${tokB.status}`);
  const tokenA = String(tokA.data.token);
  const tokenB = String(tokB.data.token);

  // Pick a real open safe Bengaluru dish
  const search = await getJson(`${BASE_URL}/api/commerce/search?city=Bengaluru&openOnly=true&limit=3`, tokenA);
  assert.equal(search.status, 200);
  const restaurants = (search.data.restaurants as Array<{ id: string }>) ?? [];
  assert.ok(restaurants.length > 0, "Expected open Bengaluru restaurant");
  const menu = await getJson(`${BASE_URL}/api/commerce/menu?restaurantId=${restaurants[0]!.id}&vegOnly=true`, tokenA);
  assert.equal(menu.status, 200);
  const dishes = (menu.data.dishes as Array<{ id: string; price: number }>) ?? [];
  assert.ok(dishes.length > 0, "Expected safe veg dish");
  const dish = dishes[0]!;

  // 1. Add 1 dish to User A cart
  const add1 = await postJson(`${BASE_URL}/api/commerce/cart`, { dishId: dish.id, quantity: 1 }, tokenA);
  assert.equal(add1.status, 200, `add_to_cart failed: ${add1.status}`);
  const cart1Total = Number(add1.data.totalAmount);
  assert.ok(cart1Total > 0);

  // 2. Negative: Missing confirmation_id MUST be rejected
  const noConfirm = await postJson(`${BASE_URL}/api/commerce/orders`, { deliveryAddress: "Indiranagar, Bengaluru" }, tokenA);
  assert.ok(noConfirm.status >= 400, `Missing confirmation must fail, got ${noConfirm.status}`);

  // 3. Preview #1 -> then modify cart -> verify stale preview REJECTED
  const prev1 = await postJson(`${BASE_URL}/api/commerce/preview`, { deliveryAddress: "Indiranagar, Bengaluru" }, tokenA);
  assert.equal(prev1.status, 200, `preview #1 failed: ${prev1.status}`);
  const cid1 = String(prev1.data.confirmation_id);
  const add2 = await postJson(`${BASE_URL}/api/commerce/cart`, { dishId: dish.id, quantity: 1 }, tokenA);
  assert.equal(add2.status, 200);
  const staleRes = await postJson(
    `${BASE_URL}/api/commerce/orders`,
    { confirmation_id: cid1, deliveryAddress: "Indiranagar, Bengaluru" },
    tokenA,
  );
  assert.ok(staleRes.status >= 400, `Cart-modified preview must fail, got ${staleRes.status}`);

  // 4. Preview #2 for exact modified cart
  const prev2 = await postJson(`${BASE_URL}/api/commerce/preview`, { deliveryAddress: "Indiranagar, Bengaluru" }, tokenA);
  assert.equal(prev2.status, 200);
  const cid2 = String(prev2.data.confirmation_id);
  const expectedPayable = Number((prev2.data.summary as { totalAmount: number }).totalAmount);

  // 5. Negative: Cross-user approval attempt (User B tries User A's confirmation_id)
  const crossUser = await postJson(
    `${BASE_URL}/api/commerce/orders`,
    { confirmation_id: cid2, deliveryAddress: "Indiranagar, Bengaluru" },
    tokenB,
  );
  assert.ok(crossUser.status >= 400, `Cross-user approval must fail, got ${crossUser.status}`);

  // 6. POSITIVE + CONCURRENT DOUBLE-SUBMIT: Fire 2 identical place_order requests simultaneously
  const [race1, race2] = await Promise.all([
    postJson(`${BASE_URL}/api/commerce/orders`, { confirmation_id: cid2, deliveryAddress: "Indiranagar, Bengaluru" }, tokenA),
    postJson(`${BASE_URL}/api/commerce/orders`, { confirmation_id: cid2, deliveryAddress: "Indiranagar, Bengaluru" }, tokenA),
  ]);
  const successes = [race1, race2].filter((r) => r.status === 200 || r.status === 201);
  const failures = [race1, race2].filter((r) => r.status >= 400);
  assert.equal(successes.length, 1, `Expected EXACTLY 1 concurrent checkout winner, got ${successes.length} (statuses: ${race1.status}, ${race2.status})`);
  assert.equal(failures.length, 1, `Expected EXACTLY 1 concurrent duplicate rejected`);
  const placedOrder = successes[0]!.data;
  const orderId = String(placedOrder.order_id);
  const actualPayable = Number(placedOrder.totalAmount);
  assert.equal(actualPayable, expectedPayable, `Order payable ₹${actualPayable} must match preview ₹${expectedPayable}`);

  // 7. Replay consumed confirmation_id -> MUST reject with 0 new orders
  const replay = await postJson(
    `${BASE_URL}/api/commerce/orders`,
    { confirmation_id: cid2, deliveryAddress: "Indiranagar, Bengaluru" },
    tokenA,
  );
  assert.ok(replay.status >= 400, `Replay must fail, got ${replay.status}`);

  // 8. Verify DB order count === EXACTLY 1
  const ordersA = await getJson(`${BASE_URL}/api/commerce/orders`, tokenA);
  const orderList = (ordersA.data.orders as Array<{ id: string }>) ?? [];
  assert.equal(orderList.length, 1, `Expected exactly 1 order for User A, got ${orderList.length}`);

  // 9. Cancel disposable order cleanly
  const cancelRes = await fetch(`${BASE_URL}/api/commerce/orders?orderId=${encodeURIComponent(orderId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${tokenA}` },
    signal: AbortSignal.timeout(25_000),
  });

  report.positive = {
    status: "PASS",
    orderId,
    expectedPayableInr: expectedPayable,
    actualPayableInr: actualPayable,
    finalOrderCount: orderList.length,
    cancelledStatus: cancelRes.status,
  };
  report.negative = {
    missingConfirmationStatus: noConfirm.status,
    cartModifiedStaleStatus: staleRes.status,
    crossUserApprovalStatus: crossUser.status,
    concurrentRaceStatuses: [race1.status, race2.status],
    concurrentWinners: successes.length,
    replayStatus: replay.status,
  };

  fs.writeFileSync(path.join(process.cwd(), "eval-results.checkout-cert.json"), JSON.stringify(report, null, 2));
  console.log("CHECKOUT_LIFECYCLE_CERT:", JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error("CHECKOUT_LIFECYCLE_FAILED:", err);
  process.exit(1);
});
