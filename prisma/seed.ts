import fs from "node:fs";
import path from "node:path";
import { PrismaClient, VegType } from "@prisma/client";

const prisma = new PrismaClient();

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

// Deterministic Unsplash food photography mapped by dish/cuisine keywords.
// Every URL uses Unsplash's stable CDN image format with fixed crop dimensions.
const CATEGORY_IMAGES = {
  biryani:
    "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
  dosa:
    "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80",
  idli:
    "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80",
  vada:
    "https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=800&q=80",
  paneer:
    "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
  curry:
    "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80",
  dal:
    "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80",
  chicken:
    "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80",
  seafood:
    "https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=800&q=80",
  noodles:
    "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80",
  friedRice:
    "https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80",
  chaat:
    "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80",
  burgerOrPav:
    "https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=800&q=80",
  paratha:
    "https://images.unsplash.com/photo-1626074353765-517a681e40be?auto=format&fit=crop&w=800&q=80",
  roll:
    "https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=800&q=80",
  thali:
    "https://images.unsplash.com/photo-1546833998-877b37c2e5c6?auto=format&fit=crop&w=800&q=80",
  salad:
    "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80",
  dessert:
    "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80",
  brownie:
    "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80",
  rice:
    "https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=800&q=80",
  defaultIndian:
    "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80",
} as const;

function resolveImageUrl(dishName: string, cuisine: string): string {
  const n = dishName.toLowerCase();
  const c = cuisine.toLowerCase();

  if (n.includes("biryani")) return CATEGORY_IMAGES.biryani;
  if (n.includes("dosa")) return CATEGORY_IMAGES.dosa;
  if (n.includes("idli") || n.includes("upma")) return CATEGORY_IMAGES.idli;
  if (n.includes("medu vada")) return CATEGORY_IMAGES.vada;
  if (n.includes("brownie") || n.includes("chocolate")) return CATEGORY_IMAGES.brownie;
  if (
    n.includes("gulab") ||
    n.includes("rasmalai") ||
    n.includes("custard") ||
    n.includes("chikki") ||
    c.includes("dessert")
  ) {
    return CATEGORY_IMAGES.dessert;
  }
  if (n.includes("salad") || n.includes("quinoa") || n.includes("sprouts")) {
    return CATEGORY_IMAGES.salad;
  }
  if (n.includes("noodle")) return CATEGORY_IMAGES.noodles;
  if (n.includes("fried rice") || n.includes("manchurian")) return CATEGORY_IMAGES.friedRice;
  if (n.includes("prawn") || n.includes("fish") || n.includes("crab") || c.includes("seafood")) {
    return CATEGORY_IMAGES.seafood;
  }
  if (n.includes("kathi roll") || n.includes("roll")) return CATEGORY_IMAGES.roll;
  if (n.includes("vada pav") || n.includes("pav bhaji") || n.includes("dabeli") || n.includes("burger")) {
    return CATEGORY_IMAGES.burgerOrPav;
  }
  if (n.includes("puri") || n.includes("chaat")) return CATEGORY_IMAGES.chaat;
  if (n.includes("paratha") || n.includes("bhature")) return CATEGORY_IMAGES.paratha;
  if (n.includes("thali")) return CATEGORY_IMAGES.thali;
  if (n.includes("dal") || n.includes("khichdi")) return CATEGORY_IMAGES.dal;
  if (n.includes("paneer")) return CATEGORY_IMAGES.paneer;
  if (n.includes("chicken") || n.includes("rogan josh") || n.includes("mutton")) {
    return CATEGORY_IMAGES.chicken;
  }
  if (n.includes("rice") || n.includes("jeera")) return CATEGORY_IMAGES.rice;
  if (n.includes("pizza") || c.includes("street")) return CATEGORY_IMAGES.chaat;
  if (c.includes("chinese")) return CATEGORY_IMAGES.noodles;
  if (c.includes("healthy")) return CATEGORY_IMAGES.salad;
  if (c.includes("south")) return CATEGORY_IMAGES.dosa;
  if (c.includes("north")) return CATEGORY_IMAGES.curry;

  return CATEGORY_IMAGES.defaultIndian;
}

const HIGH_PROTEIN_KEYWORDS = [
  "paneer",
  "chicken",
  "egg",
  "tikka",
  "tandoori",
  "dal",
  "sprouts",
  "mutton",
  "fish",
  "prawn",
  "crab",
  "rogan josh",
  "quinoa",
];

const LIGHT_MEAL_KEYWORDS = [
  "salad",
  "soup",
  "idli",
  "poha",
  "upma",
  "sprouts",
  "khichdi",
  "quinoa",
  "custard",
];

function deriveFitnessTags(dish: RawDish): string[] {
  const n = dish.name.toLowerCase();
  const tags = new Set<string>();

  if (
    dish.veg_type === "egg" ||
    HIGH_PROTEIN_KEYWORDS.some((kw) => n.includes(kw))
  ) {
    tags.add("high_protein");
  }

  if (dish.spice_level <= 1) {
    tags.add("low_spice");
  }

  if (LIGHT_MEAL_KEYWORDS.some((kw) => n.includes(kw))) {
    tags.add("light_meal");
  }

  if (dish.jain_friendly) {
    tags.add("jain_friendly");
  }

  return Array.from(tags);
}

async function main() {
  const dataDir = path.join(process.cwd(), "data");
  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8"),
  ) as RawRestaurant[];
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8"),
  ) as RawDish[];

  console.log(
    `Loaded ${restaurantsRaw.length} restaurants and ${dishesRaw.length} dishes from /data`,
  );

  const cuisineByRestaurantId = new Map<string, string>();
  for (const r of restaurantsRaw) {
    cuisineByRestaurantId.set(r.id, r.cuisine);
  }

  // Upsert restaurants preserving exact IDs (R001–R120)
  for (const r of restaurantsRaw) {
    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
    });
  }

  console.log(`Seeded ${restaurantsRaw.length} restaurants.`);

  // Batch upsert dishes preserving exact IDs (D0001–D3000)
  const BATCH_SIZE = 200;
  for (let i = 0; i < dishesRaw.length; i += BATCH_SIZE) {
    const chunk = dishesRaw.slice(i, i + BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((d) => {
        const cuisine = cuisineByRestaurantId.get(d.restaurant_id) ?? "";
        const imageUrl = resolveImageUrl(d.name, cuisine);
        const fitnessTags = deriveFitnessTags(d);
        const vegType = d.veg_type as VegType;

        return prisma.dish.upsert({
          where: { id: d.id },
          update: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            imageUrl,
            fitnessTags,
          },
          create: {
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            imageUrl,
            fitnessTags,
          },
        });
      }),
    );
  }

  const [restaurantCount, dishCount] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
  ]);

  console.log(
    `Verification -> restaurants: ${restaurantCount}, dishes: ${dishCount}`,
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
