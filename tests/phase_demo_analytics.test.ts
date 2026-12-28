import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDemoCustomerOrders,
  DEMO_CUSTOMER_PROFILE,
} from "../src/lib/demo-fixtures";
import {
  buildAnalyticsCsv,
  computePartnerAnalytics,
} from "../src/lib/partner-analytics";
import {
  buildInitialDemoOrdersState,
  buildInitialDemoReviewsState,
  URBAN_TANDOOR_PRESET,
} from "../src/lib/partner-demo";
import { queryPartnerAnalyticsForDays } from "../src/lib/partner-assistant";

test("guest customer demo profile and orders are internally consistent and clearly marked simulated", () => {
  assert.equal(DEMO_CUSTOMER_PROFILE.name, "Aarav Sharma");
  assert.equal(DEMO_CUSTOMER_PROFILE.email, "guest.customer@twiggy.demo");
  assert.equal(DEMO_CUSTOMER_PROFILE.isSampleData, true);

  const orders = buildDemoCustomerOrders();
  assert.ok(orders.length >= 8);
  const statuses = new Set(orders.map((o) => o.status));
  for (const required of [
    "DELIVERED",
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "CANCELLED",
  ]) {
    assert.ok(statuses.has(required as never), `Missing status ${required}`);
  }
  assert.ok(orders.every((o) => o.isDemoSimulated === true));
});

test("Urban Tandoor partner demo seeds 15 menu items, 18 orders, and 8 reviews", () => {
  assert.equal(URBAN_TANDOOR_PRESET.restaurantName, "The Urban Tandoor");
  assert.equal(URBAN_TANDOOR_PRESET.initialMenu.length, 15);

  const ordersState = buildInitialDemoOrdersState("The Urban Tandoor");
  assert.equal(ordersState.orders.length, 18);
  assert.ok(ordersState.orders.every((o) => o.isDemoSimulated === true));

  const reviewsState = buildInitialDemoReviewsState();
  assert.equal(reviewsState.reviews.length, 8);
});

test("computePartnerAnalytics calculates exact revenue, orders, period filters, categories, and CSV export", () => {
  const now = new Date("2026-12-27T12:00:00.000Z");
  const fixtureOrders = [
    {
      id: "O1",
      status: "DELIVERED",
      customerId: "c1",
      items: [{ dishId: "d1", name: "Paneer Tikka", category: "Starters", unitPrice: 300, quantity: 2, lineTotal: 600 }],
      totalAmount: 600,
      discountInr: 50,
      refundInr: 0,
      prepMinutes: 16,
      timestamps: { createdAt: "2026-12-27T10:00:00.000Z" }, // today
    },
    {
      id: "O2",
      status: "DELIVERED",
      customerId: "c1",
      items: [{ dishId: "d2", name: "Dal Makhani", category: "Mains", unitPrice: 250, quantity: 1, lineTotal: 250 }],
      totalAmount: 250,
      discountInr: 0,
      refundInr: 0,
      prepMinutes: 20,
      timestamps: { createdAt: "2026-12-24T19:00:00.000Z" }, // within 7d
    },
    {
      id: "O3",
      status: "CANCELLED",
      customerId: "c2",
      items: [{ dishId: "d2", name: "Dal Makhani", category: "Mains", unitPrice: 250, quantity: 1, lineTotal: 250 }],
      totalAmount: 250,
      discountInr: 0,
      refundInr: 250,
      prepMinutes: 18,
      timestamps: { createdAt: "2026-12-10T20:00:00.000Z" }, // within 30d
    },
  ];
  const fixtureReviews = [
    {
      id: "R1",
      customerName: "Aarav",
      orderRef: "O1",
      rating: 5,
      comment: "Fresh and delicious paneer tikka!",
      createdAt: "2026-12-27T11:00:00.000Z",
    },
  ];

  const todayReport = computePartnerAnalytics({
    orders: fixtureOrders,
    reviews: fixtureReviews,
    commissionBps: 2000, // 20%
    period: "today",
    now,
  });
  assert.equal(todayReport.orders.total, 1);
  assert.equal(todayReport.revenue.grossSalesInr, 600);
  assert.equal(todayReport.revenue.commissionInr, 120);
  assert.equal(todayReport.revenue.discountsInr, 50);
  assert.equal(todayReport.revenue.netRevenueInr, 430);

  const report30d = computePartnerAnalytics({
    orders: fixtureOrders,
    reviews: fixtureReviews,
    commissionBps: 2000,
    period: "30d",
    now,
  });
  assert.equal(report30d.orders.total, 3);
  assert.equal(report30d.orders.delivered, 2);
  assert.equal(report30d.orders.cancelled, 1);
  assert.equal(report30d.revenue.grossSalesInr, 850); // O1 + O2 (excludes cancelled O3)
  assert.equal(report30d.revenue.refundsInr, 250);
  assert.equal(report30d.customers.repeatCustomers, 1); // c1 ordered twice
  assert.equal(report30d.reviews.averageRating, 5);

  const csv = buildAnalyticsCsv(report30d);
  assert.ok(csv.includes("Gross Sales (INR),850"));
  assert.ok(csv.includes("Paneer Tikka"));
});

test("queryPartnerAnalyticsForDays answers last 5 days peak time & revenue and hides financials from STAFF", () => {
  const ordersState = buildInitialDemoOrdersState("The Urban Tandoor");
  const reviewsState = buildInitialDemoReviewsState();
  const baseCtx = {
    isPartner: true as const,
    isDemo: true,
    role: "OWNER" as const,
    restaurantId: "R_DEMO_TEMPLATE",
    restaurantName: "The Urban Tandoor",
    city: "Bengaluru",
    cuisine: "North Indian",
    commissionBps: 1800,
    orders: ordersState.orders,
    dishes: URBAN_TANDOOR_PRESET.initialMenu.map((d, i) => ({
      id: `D_${i}`,
      name: d.name,
      category: d.category,
      rating: d.rating,
    })),
    menuItems: URBAN_TANDOOR_PRESET.initialMenu.map((d, i) => ({
      id: `D_${i}`,
      name: d.name,
      category: d.category,
      price: d.price,
      isAvailable: true,
      vegType: d.vegType,
    })),
    reviews: reviewsState.reviews,
  };

  const owner5d = queryPartnerAnalyticsForDays(baseCtx, 5);
  assert.equal(owner5d.windowLabel, "Last 5 days");
  assert.ok(owner5d.peakHoursTop5.length > 0);
  assert.ok("revenue" in owner5d && owner5d.revenue!.grossSalesInr > 0);

  const staff5d = queryPartnerAnalyticsForDays({ ...baseCtx, role: "STAFF" }, 5);
  assert.equal("revenue" in staff5d, false);
  assert.equal((staff5d as { financialAccessRestricted?: boolean }).financialAccessRestricted, true);
});
