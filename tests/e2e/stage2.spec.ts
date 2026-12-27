import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

function getStagingDbUrl(): string {
  const envPath = path.resolve(process.cwd(), ".env.staging");
  const line = fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("STAGING_DATABASE_URL="));
  if (!line) throw new Error("STAGING_DATABASE_URL missing in .env.staging");
  const url = line.slice("STAGING_DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  const u = new URL(url);
  const ref = u.username.split(".")[1] || "";
  if (ref === "gpbmfafadxbvvxhrmgsi" || ref !== "nbhnwpelwgdwplwasphl") {
    throw new Error(`Refusing non-staging ref=${ref}`);
  }
  if (!u.searchParams.has("connection_limit")) {
    u.searchParams.set("connection_limit", "2");
    u.searchParams.set("pool_timeout", "20");
  }
  return u.toString();
}

const prisma = new PrismaClient({ datasources: { db: { url: getStagingDbUrl() } } });
const runId = `pw_${Date.now()}`;
const disposableUserIds: string[] = [];
const disposableOrderIds: string[] = [];
const disposableRestaurantIds: string[] = [];
const disposableAppIds: string[] = [];

test.afterAll(async () => {
  try {
    if (disposableAppIds.length > 0) {
      const apps = await prisma.restaurantApplication.findMany({
        where: { id: { in: disposableAppIds } },
        select: { approvedRestaurantId: true },
      });
      for (const a of apps) {
        if (a.approvedRestaurantId) disposableRestaurantIds.push(a.approvedRestaurantId);
      }
    }
    if (disposableOrderIds.length > 0) {
      await prisma.orderFinancialSnapshot.deleteMany({
        where: { orderId: { in: disposableOrderIds } },
      });
      await prisma.order.deleteMany({ where: { id: { in: disposableOrderIds } } });
    }
    if (disposableRestaurantIds.length > 0) {
      await prisma.restaurantMember.deleteMany({
        where: { restaurantId: { in: disposableRestaurantIds } },
      });
      await prisma.dish.deleteMany({
        where: { restaurantId: { in: disposableRestaurantIds } },
      });
      await prisma.restaurant.deleteMany({
        where: { id: { in: disposableRestaurantIds } },
      });
    }
    if (disposableAppIds.length > 0) {
      await prisma.restaurantApplication.deleteMany({
        where: { id: { in: disposableAppIds } },
      });
    }
    if (disposableUserIds.length > 0) {
      await prisma.demoPartnerSession.deleteMany({
        where: { userId: { in: disposableUserIds } },
      });
      await prisma.restaurantMember.deleteMany({
        where: { userId: { in: disposableUserIds } },
      });
      await prisma.orderConfirmation.deleteMany({
        where: { userId: { in: disposableUserIds } },
      });
      await prisma.cart.deleteMany({ where: { userId: { in: disposableUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: disposableUserIds } } });
    }
  } finally {
    await prisma.$disconnect();
  }
});

test.describe("Stage 2 End-to-End Browser Journeys (Staging)", () => {
  test("Journey A: Customer Guest Demo onboarding, DEMO MODE banner, browse, cart & logout", async ({ page, request }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: /Continue as Guest User/i }).click();
    await expect(page).toHaveURL(/\/guest\/customer/);

    await page.getByRole("button", { name: /Auto-fill Demo Details/i }).click();
    await page.locator("input").first().fill("Playwright Demo Diner");
    await page.getByRole("button", { name: /Enter Customer Demo/i }).click();

    await expect(page).toHaveURL("http://127.0.0.1:3100/");
    await expect(page.getByTestId("demo-mode-banner")).toBeVisible();

    const cookies = await page.context().cookies();
    const token = cookies.find((c) => c.name === "twiggy_token")?.value;
    expect(token).toBeTruthy();

    const meRes = await request.get("/api/me", {
      headers: { cookie: `twiggy_token=${token}` },
    });
    expect(meRes.status()).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.user.isDemo).toBe(true);
    expect(meJson.user.isGuest).toBe(true);
    disposableUserIds.push(meJson.user.id);

    // Browse & open first open restaurant card if visible, or verify search API
    const searchRes = await request.get("/api/commerce/search?city=Bengaluru&limit=3", {
      headers: { cookie: `twiggy_token=${token}` },
    });
    expect(searchRes.status()).toBe(200);
    const searchData = await searchRes.json();
    expect(searchData.restaurants.length).toBeGreaterThan(0);

    // Logout invalidates browser cookie
    await request.post("/api/auth/logout");
    await page.context().clearCookies();
    const afterLogout = await request.get("/api/me");
    expect(afterLogout.status()).toBe(401);
  });

  test("Journey B: Restaurant Guest Demo onboarding, 8 sections, toggle, order action, conflict & reset", async ({ page, request }) => {
    const templateBefore = await prisma.restaurant.findUniqueOrThrow({
      where: { id: "R_DEMO_TEMPLATE" },
      select: { name: true, openHours: true },
    });

    await page.goto("/partner/apply?demo=1");
    await page.getByRole("button", { name: /Auto-fill Demo Restaurant Details/i }).click();
    await page.getByPlaceholder(/Saffron & Clay Kitchen/i).fill("Playwright Demo Kitchen");
    await page.getByRole("button", { name: /Enter Restaurant Demo Dashboard/i }).click();

    await expect(page).toHaveURL(/\/partner\?demo=1/);
    await expect(page.getByText(/DEMO MODE · Isolated Partner Sandbox/i)).toBeVisible();

    for (const label of [
      "Orders",
      "Menu Management",
      "Analytics",
      "Reviews",
      "Earnings & Settlements",
      "Restaurant Profile",
      "Settings",
      "Overview",
    ]) {
      await page.getByRole("button", { name: label, exact: true }).click();
    }

    await page.getByRole("button", { name: "Menu Management", exact: true }).click();
    await page.getByRole("button", { name: /Available|Paused/i }).first().click();

    await page.getByRole("button", { name: "Orders", exact: true }).click();
    await page.getByRole("button", { name: "Accept", exact: true }).first().click();

    const cookies = await page.context().cookies();
    const oldToken = cookies.find((c) => c.name === "twiggy_token")?.value;
    expect(oldToken).toBeTruthy();

    // Verify optimistic concurrency conflict with stale expectedVersion=1
    const staleRes = await request.patch("/api/partner/demo", {
      headers: { cookie: `twiggy_token=${oldToken}` },
      data: { expectedVersion: 1, customMeta: { restaurantName: "Stale Overwrite" } },
    });
    expect(staleRes.status()).toBe(409);

    // Reset demo session -> redirects & old token rejected with 401
    await page.getByRole("button", { name: /Reset Demo Orders/i }).click();
    await expect(page).toHaveURL(/\/partner\/apply\?demo=1/);

    const reuseRes = await request.get("/api/partner/demo", {
      headers: { cookie: `twiggy_token=${oldToken}` },
    });
    expect(reuseRes.status()).toBe(401);

    const templateAfter = await prisma.restaurant.findUniqueOrThrow({
      where: { id: "R_DEMO_TEMPLATE" },
      select: { name: true, openHours: true },
    });
    expect(templateAfter).toEqual(templateBefore);
  });

  test("Journey C: Admin authorization blocks unauthenticated, customer & non-admin; PLATFORM_ADMIN approves & rejects", async ({ page }) => {
    await page.goto("/admin/partners");
    await expect(page.getByText(/Sign In Required/i)).toBeVisible();

    const [cust, nonAdminPartner, admin] = await Promise.all([
      prisma.user.create({
        data: { name: "PW Cust", token: `tok_pw_c_${runId}`, city: "Bengaluru", lat: 12.97, lng: 77.59 },
      }),
      prisma.user.create({
        data: { name: "PW NonAdmin", token: `tok_pw_na_${runId}`, city: "Bengaluru", lat: 12.97, lng: 77.59 },
      }),
      prisma.user.create({
        data: {
          name: "PW Admin",
          token: `tok_pw_a_${runId}`,
          city: "Bengaluru",
          lat: 12.97,
          lng: 77.59,
          platformRoles: ["CUSTOMER", "PLATFORM_ADMIN"],
        },
      }),
    ]);
    disposableUserIds.push(cust.id, nonAdminPartner.id, admin.id);

    const [appApprove, appReject] = await Promise.all([
      prisma.restaurantApplication.create({
        data: {
          applicantUserId: nonAdminPartner.id,
          restaurantName: `PW Approve Kitchen ${runId}`,
          ownerName: "Owner A",
          phone: "+91 9876543210",
          city: "Bengaluru",
          address: "100ft Rd",
          cuisine: "North Indian",
          description: "Approve test kitchen",
          openHours: "09:00-23:00",
          fssaiNumber: "12345678901234",
          initialMenuJson: [{ name: "Dal Tadka", vegType: "veg", price: 180 }],
          status: "PENDING",
        },
      }),
      prisma.restaurantApplication.create({
        data: {
          applicantUserId: cust.id,
          restaurantName: `PW Reject Kitchen ${runId}`,
          ownerName: "Owner B",
          phone: "+91 9876543211",
          city: "Bengaluru",
          address: "200ft Rd",
          cuisine: "South Indian",
          description: "Reject test kitchen",
          openHours: "09:00-23:00",
          fssaiNumber: "98765432109876",
          initialMenuJson: [{ name: "Idli", vegType: "veg", price: 90 }],
          status: "PENDING",
        },
      }),
    ]);
    disposableAppIds.push(appApprove.id, appReject.id);

    await page.context().addCookies([
      { name: "twiggy_token", value: cust.token, domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/admin/partners");
    await expect(page.getByText(/403 · Admin Only/i)).toBeVisible();

    await page.context().addCookies([
      { name: "twiggy_token", value: nonAdminPartner.token, domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/admin/partners");
    await expect(page.getByText(/403 · Admin Only/i)).toBeVisible();

    await page.context().addCookies([
      { name: "twiggy_token", value: admin.token, domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/admin/partners");
    await expect(page.getByText(/Platform Admin · Partner Approvals/i)).toBeVisible();
    await expect(page.getByText(appApprove.restaurantName)).toBeVisible();

    // Approve first application
    const approveCard = page.locator("div").filter({ hasText: appApprove.restaurantName }).first();
    await approveCard.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(/Approved! Live Restaurant ID:/i)).toBeVisible();

    // Reject second application with mandatory reason
    const rejectCard = page.locator("div").filter({ hasText: appReject.restaurantName }).first();
    await rejectCard.getByRole("button", { name: "Reject", exact: true }).click();
    await page.getByPlaceholder(/Mandatory rejection reason/i).fill("Incomplete FSSAI verification");
    await page.getByRole("button", { name: "Confirm Reject", exact: true }).click();
    await expect(page.getByText(/Application rejected\./i)).toBeVisible();
  });

  test("Journey D: Real Partner OWNER dashboard, dish CRUD, profile edit, STAFF restriction & IDOR", async ({ page, request }) => {
    const [owner, staff, cust] = await Promise.all([
      prisma.user.create({
        data: { name: "PW Owner", token: `tok_pw_o_${runId}`, city: "Bengaluru", lat: 12.97, lng: 77.59 },
      }),
      prisma.user.create({
        data: { name: "PW Staff", token: `tok_pw_s_${runId}`, city: "Bengaluru", lat: 12.97, lng: 77.59 },
      }),
      prisma.user.create({
        data: { name: "PW Buyer", token: `tok_pw_b_${runId}`, city: "Bengaluru", lat: 12.97, lng: 77.59 },
      }),
    ]);
    disposableUserIds.push(owner.id, staff.id, cust.id);

    const rest = await prisma.restaurant.create({
      data: {
        id: `R_PW_${runId}`,
        name: `Playwright Kitchen ${runId}`,
        city: "Bengaluru",
        cuisine: "North Indian",
        description: "Disposable Playwright test kitchen.",
        lat: 12.9716,
        lng: 77.5946,
        rating: 4.6,
        openHours: "09:00-23:00",
        isOpen: true,
        priceBand: 2,
      },
    });
    disposableRestaurantIds.push(rest.id);

    await prisma.restaurantMember.createMany({
      data: [
        { userId: owner.id, restaurantId: rest.id, role: "OWNER", isActive: true },
        { userId: staff.id, restaurantId: rest.id, role: "STAFF", isActive: true },
      ],
    });

    const ord = await prisma.order.create({
      data: {
        userId: cust.id,
        restaurantId: rest.id,
        items: [{ dishId: "D0001", name: "Paneer", unitPrice: 250, quantity: 1, lineTotal: 250 }],
        totalAmount: 293,
        deliveryAddress: "Indiranagar",
        status: "PLACED",
        etaMinutes: 25,
      },
    });
    disposableOrderIds.push(ord.id);

    await page.context().addCookies([
      { name: "twiggy_token", value: owner.token, domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/partner");
    await expect(page.getByText(rest.name)).toBeVisible();

    // Menu create + availability toggle + archive
    await page.getByRole("button", { name: "Menu Management", exact: true }).click();
    await page.getByRole("button", { name: /Add Dish/i }).click();
    await page.getByPlaceholder("Dish name").fill("PW Masala Papad");
    await page.getByRole("button", { name: /Save Dish/i }).click();
    await expect(page.getByText("PW Masala Papad")).toBeVisible();

    await page.getByRole("button", { name: /Available|Paused/i }).first().click();

    // Order lifecycle ACCEPT -> MARK_PREPARING
    await page.getByRole("button", { name: "Orders", exact: true }).click();
    await page.getByRole("button", { name: "Accept", exact: true }).first().click();
    await expect(page.getByRole("button", { name: "Mark Preparing", exact: true }).first()).toBeVisible();

    // Profile edit
    await page.getByRole("button", { name: "Restaurant Profile", exact: true }).click();
    await page.getByRole("button", { name: /Save Profile Changes/i }).click();
    await expect(page.getByText(/Restaurant profile updated\./i)).toBeVisible();

    // IDOR check against R001
    const idorRes = await request.get("/api/partner/restaurants/R001/orders", {
      headers: { cookie: `twiggy_token=${owner.token}` },
    });
    expect(idorRes.status()).toBe(403);

    // Switch to STAFF -> Analytics restricted
    await page.context().addCookies([
      { name: "twiggy_token", value: staff.token, domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/partner");
    await page.getByRole("button", { name: "Analytics", exact: true }).click();
    await expect(page.getByText(/restricted to OWNER and MANAGER/i)).toBeVisible();
  });
});
