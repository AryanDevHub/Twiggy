import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { getCityCenter } from "../src/lib/city-coords";

const prisma = new PrismaClient();

const DEMO_EMAIL = "judge@twiggygenie.demo";
const DEMO_PASSWORD = process.env.JUDGE_DEMO_PASSWORD?.trim() || "GenieDemo@2026";

async function main() {
  const center = getCityCenter("Bengaluru");
  const token = `tg_demo_${crypto.randomBytes(20).toString("base64url")}`;
  const passwordHash = hashPassword(DEMO_PASSWORD);
  const sessionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

  // Upsert resettable dedicated judge demo account (never touches real accounts)
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  const demoUser = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: "Competition Judge (Demo)",
          passwordHash,
          isDemo: true,
          isGuest: false,
          diet: "veg",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 600,
          fitnessGoal: "high_protein",
          personalizationEnabled: true,
          sessionExpiresAt,
        },
      })
    : await prisma.user.create({
        data: {
          email: DEMO_EMAIL,
          name: "Competition Judge (Demo)",
          token,
          passwordHash,
          isDemo: true,
          isGuest: false,
          diet: "veg",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 600,
          lat: center.lat,
          lng: center.lng,
          fitnessGoal: "high_protein",
          personalizationEnabled: true,
          sessionExpiresAt,
        },
      });

  // Ensure demo wallet exists with ₹1,500 demo funds
  await prisma.wallet.upsert({
    where: { userId: demoUser.id },
    update: {},
    create: {
      userId: demoUser.id,
      balancePaise: 150000,
      transactions: {
        create: {
          type: "CREDIT",
          amountPaise: 150000,
          description: "Welcome demo wallet balance (simulated funds)",
          referenceId: `welcome-${demoUser.id}`,
        },
      },
    },
  });

  // Seed clearly labeled demo Taste DNA preferences (idempotent)
  const demoPrefs = [
    { kind: "cuisine" as const, value: "south indian", source: "order_history" as const, isExplicit: false, count: 4, conf: 0.84 },
    { kind: "cuisine" as const, value: "north indian", source: "order_history" as const, isExplicit: false, count: 3, conf: 0.74 },
    { kind: "ingredient" as const, value: "paneer", source: "explicit" as const, isExplicit: true, count: 5, conf: 1.0 },
    { kind: "spice" as const, value: "medium", source: "explicit" as const, isExplicit: true, count: 3, conf: 1.0 },
    { kind: "nutrition_goal" as const, value: "high protein", source: "explicit" as const, isExplicit: true, count: 2, conf: 1.0 },
  ];

  for (const p of demoPrefs) {
    await prisma.userPreference.upsert({
      where: {
        userId_kind_value: { userId: demoUser.id, kind: p.kind, value: p.value },
      },
      update: {
        source: p.source,
        isExplicit: p.isExplicit,
        supportingCount: p.count,
        confidence: p.conf,
      },
      create: {
        userId: demoUser.id,
        kind: p.kind,
        value: p.value,
        source: p.source,
        isExplicit: p.isExplicit,
        supportingCount: p.count,
        confidence: p.conf,
      },
    });
  }

  // Seed 2 realistic demo food orders (idempotent by checking count)
  const existingOrders = await prisma.order.count({ where: { userId: demoUser.id } });
  if (existingOrders === 0) {
    const rest = await prisma.restaurant.findUnique({ where: { id: "R001" } });
    if (rest) {
      await prisma.order.createMany({
        data: [
          {
            userId: demoUser.id,
            restaurantId: "R001",
            items: [
              { dishId: "D0001", name: "Masala Dosa (Demo History)", unitPrice: 180, quantity: 1, lineTotal: 180 },
            ],
            totalAmount: 219,
            deliveryAddress: "Indiranagar, Bengaluru (Demo)",
            status: "DELIVERED",
            etaMinutes: 26,
            createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
          },
          {
            userId: demoUser.id,
            restaurantId: "R001",
            items: [
              { dishId: "D0002", name: "Paneer Tikka Bowl (Demo History)", unitPrice: 280, quantity: 1, lineTotal: 280 },
            ],
            totalAmount: 324,
            deliveryAddress: "Indiranagar, Bengaluru (Demo)",
            status: "DELIVERED",
            etaMinutes: 28,
            createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        ],
      });
    }
  }

  // Seed 2 non-sensitive demo interaction events
  const existingEvents = await prisma.userEvent.count({ where: { userId: demoUser.id } });
  if (existingEvents === 0) {
    await prisma.userEvent.createMany({
      data: [
        { userId: demoUser.id, eventType: "search_menu", label: "paneer tikka (demo)" },
        { userId: demoUser.id, eventType: "search_grocery", label: "all-purpose flour (demo)" },
      ],
    });
  }

  console.log(`Provisioned dedicated judge demo account: ${DEMO_EMAIL} (isDemo=true)`);
}

main()
  .catch((err) => {
    console.error("Demo seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
