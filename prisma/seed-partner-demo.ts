import { PrismaClient } from "@prisma/client";
import { getCityCenter } from "../src/lib/city-coords";

const prisma = new PrismaClient();

export const DEMO_TEMPLATE_RESTAURANT_ID = "R_DEMO_TEMPLATE";

/**
 * Seeds the single immutable Restaurant Partner Demo Template (`R_DEMO_TEMPLATE`).
 * Concurrent judge sessions reference this read-only template and store mutations
 * exclusively inside session-scoped `DemoPartnerSession` rows (zero DB cloning bloat).
 */
async function main() {
  const center = getCityCenter("Bengaluru");

  await prisma.restaurant.upsert({
    where: { id: DEMO_TEMPLATE_RESTAURANT_ID },
    update: {
      name: "Saffron & Clay Kitchen (Demo Template)",
      city: "Bengaluru",
      cuisine: "North Indian, Tandoor",
      description:
        "Immutable partner demo template showcasing live menu, orders, reviews, and ledger.",
      isOpen: false, // Never appears in live customer search_restaurants
      isDemo: true,
      isDemoTemplate: true,
      commissionBps: 1800,
    },
    create: {
      id: DEMO_TEMPLATE_RESTAURANT_ID,
      name: "Saffron & Clay Kitchen (Demo Template)",
      city: "Bengaluru",
      cuisine: "North Indian, Tandoor",
      description:
        "Immutable partner demo template showcasing live menu, orders, reviews, and ledger.",
      lat: center.lat,
      lng: center.lng,
      rating: 4.7,
      openHours: "10:00-23:30",
      isOpen: false,
      priceBand: 2,
      phone: "+91 80 4000 1234",
      address: "100 Feet Road, Indiranagar, Bengaluru",
      commissionBps: 1800,
      isDemo: true,
      isDemoTemplate: true,
    },
  });

  const templateDishes = [
    {
      id: "D_DEMO_01",
      name: "Smoked Paneer Tikka Platter",
      category: "Starters",
      description: "Char-grilled cottage cheese marinated in spiced yogurt.",
      vegType: "veg" as const,
      jainFriendly: false,
      spiceLevel: 2,
      allergens: ["dairy"],
      price: 280,
      prepMinutes: 16,
      rating: 4.8,
      imageUrl:
        "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=600&q=80",
      fitnessTags: ["high_protein"],
      isAvailable: true,
    },
    {
      id: "D_DEMO_02",
      name: "Dal Makhani & Garlic Naan Bowl",
      category: "Mains",
      description: "Slow-simmered black lentils with butter garlic naan.",
      vegType: "veg" as const,
      jainFriendly: false,
      spiceLevel: 1,
      allergens: ["dairy", "gluten"],
      price: 240,
      prepMinutes: 18,
      rating: 4.7,
      imageUrl:
        "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80",
      fitnessTags: ["low_spice"],
      isAvailable: true,
    },
    {
      id: "D_DEMO_03",
      name: "Jain Sattvic Thali",
      category: "Thalis",
      description: "No onion, no garlic wholesome home-style thali.",
      vegType: "veg" as const,
      jainFriendly: true,
      spiceLevel: 1,
      allergens: ["dairy"],
      price: 260,
      prepMinutes: 20,
      rating: 4.9,
      imageUrl:
        "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=600&q=80",
      fitnessTags: ["low_spice", "jain_friendly"],
      isAvailable: true,
    },
  ];

  for (const dish of templateDishes) {
    await prisma.dish.upsert({
      where: { id: dish.id },
      update: { ...dish, restaurantId: DEMO_TEMPLATE_RESTAURANT_ID },
      create: { ...dish, restaurantId: DEMO_TEMPLATE_RESTAURANT_ID },
    });
  }

  console.log("Seeded immutable partner demo template:", DEMO_TEMPLATE_RESTAURANT_ID);
}

main()
  .catch((err) => {
    console.error("Partner demo template seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
