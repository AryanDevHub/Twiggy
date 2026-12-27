import crypto from "node:crypto";
import { z } from "zod";
import { generateBearerToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getCityCenter, normalizeCityName } from "@/lib/city-coords";
import {
  checkDemoRateLimitDb,
  DEMO_SESSION_TTL_MS,
  DEMO_TEMPLATE_RESTAURANT_ID,
  updateDemoSessionWithVersion,
} from "@/lib/partner-auth";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const URBAN_TANDOOR_INITIAL_MENU = [
  { name: "Smoked Paneer Tikka Platter", category: "Starters", price: 280, vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"], prepMinutes: 16, rating: 4.8 },
  { name: "Crispy Corn & Pepper", category: "Starters", price: 220, vegType: "veg" as const, jainFriendly: true, allergens: [], prepMinutes: 14, rating: 4.5 },
  { name: "Tandoori Malai Broccoli", category: "Starters", price: 260, vegType: "veg" as const, jainFriendly: true, allergens: ["dairy"], prepMinutes: 18, rating: 4.6 },
  { name: "Classic Paneer Butter Masala", category: "Mains", price: 295, vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"], prepMinutes: 20, rating: 4.8 },
  { name: "Dal Makhani Slow-Simmered", category: "Mains", price: 250, vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"], prepMinutes: 18, rating: 4.7 },
  { name: "Kadai Mushroom Masala", category: "Mains", price: 265, vegType: "veg" as const, jainFriendly: false, allergens: [], prepMinutes: 19, rating: 4.4 },
  { name: "Jain Sattvic Thali", category: "Mains", price: 310, vegType: "veg" as const, jainFriendly: true, allergens: ["dairy"], prepMinutes: 22, rating: 4.9 },
  { name: "Murgh Makhani (Butter Chicken)", category: "Mains", price: 360, vegType: "nonveg" as const, jainFriendly: false, allergens: ["dairy"], prepMinutes: 24, rating: 4.7 },
  { name: "Garlic Butter Naan", category: "Breads", price: 75, vegType: "veg" as const, jainFriendly: false, allergens: ["gluten", "dairy"], prepMinutes: 10, rating: 4.6 },
  { name: "Tandoori Roti (2 pcs)", category: "Breads", price: 60, vegType: "veg" as const, jainFriendly: true, allergens: ["gluten"], prepMinutes: 8, rating: 4.5 },
  { name: "Subz Dum Biryani", category: "Rice & Biryani", price: 290, vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"], prepMinutes: 25, rating: 4.6 },
  { name: "Jeera Basmati Pulao", category: "Rice & Biryani", price: 185, vegType: "veg" as const, jainFriendly: true, allergens: [], prepMinutes: 14, rating: 4.4 },
  { name: "Warm Gulab Jamun (2 pcs)", category: "Desserts", price: 110, vegType: "veg" as const, jainFriendly: true, allergens: ["dairy", "gluten"], prepMinutes: 8, rating: 4.8 },
  { name: "Saffron Mango Lassi", category: "Beverages", price: 120, vegType: "veg" as const, jainFriendly: true, allergens: ["dairy"], prepMinutes: 6, rating: 4.7 },
  { name: "Masala Chaas", category: "Beverages", price: 70, vegType: "veg" as const, jainFriendly: true, allergens: ["dairy"], prepMinutes: 5, rating: 4.5 },
];

export const URBAN_TANDOOR_PRESET = {
  restaurantName: "The Urban Tandoor",
  ownerName: "Vikramaditya Rao",
  phone: "+91 80 4000 1234",
  city: "Bengaluru",
  address: "100 Feet Road, Indiranagar, Bengaluru, Karnataka",
  cuisine: "North Indian",
  description:
    "Artisanal wood-fired tandoor, slow-simmered dals, and sattvic Jain thalis crafted fresh in Indiranagar.",
  openHours: "10:00-23:30",
  fssaiNumber: "11223344556677",
  initialMenu: URBAN_TANDOOR_INITIAL_MENU,
};

export const DemoPartnerInitSchema = z.object({
  quickDefault: z.boolean().optional(),
  restaurantName: z.string().trim().min(3).max(120).default("The Urban Tandoor"),
  ownerName: z.string().trim().min(2).max(100).default("Vikramaditya Rao"),
  phone: z.string().trim().min(8).max(20).default("+91 80 4000 1234"),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  address: z.string().trim().min(5).max(250).default("100 Feet Road, Indiranagar, Bengaluru"),
  cuisine: z.string().trim().min(2).max(100).default("North Indian"),
  description: z.string().trim().min(10).max(500).default(URBAN_TANDOOR_PRESET.description),
  openHours: z.string().trim().min(5).max(40).default("10:00-23:30"),
  fssaiNumber: z.string().trim().min(8).max(20).optional().default("11223344556677"),
  initialMenu: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        category: z.string().trim().min(2).max(60).default("Mains"),
        price: z.number().int().min(10).max(50000),
        vegType: z.enum(["veg", "egg", "nonveg"]).default("veg"),
        jainFriendly: z.boolean().default(false),
        allergens: z.array(z.string()).max(10).default([]),
        prepMinutes: z.number().int().min(5).max(180).default(18),
      }),
    )
    .min(1)
    .max(20)
    .default(URBAN_TANDOOR_INITIAL_MENU),
});

export const DemoSessionMutationSchema = z.object({
  expectedVersion: z.number().int().min(1),
  customMeta: z.record(z.unknown()).optional(),
  dishOverrides: z.record(z.unknown()).optional(),
  ordersState: z.record(z.unknown()).optional(),
  reviewsState: z.record(z.unknown()).optional(),
});

export class PartnerDemoError extends Error {
  readonly code: string;
  readonly status: number;
  readonly currentVersion?: number;

  constructor(code: string, message: string, status = 400, currentVersion?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.currentVersion = currentVersion;
  }
}

export function buildInitialDemoOrdersState(restaurantName: string) {
  const now = new Date();
  const atOffset = (daysAgo: number, hour: number, min = 15) => {
    const d = new Date(now.getTime() - daysAgo * 86_400_000);
    if (daysAgo === 0) {
      return new Date(now.getTime() - Math.max(2, hour) * 60_000).toISOString();
    }
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };

  const rawOrders = [
    // Today (6 orders across statuses)
    { id: "DEMO-ORD-101", status: "PLACED", partnerManaged: false, customerId: "cust_aarav", customerName: "Aarav Sharma", createdAt: atOffset(0, 4), prepMinutes: 18, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_01", name: "Smoked Paneer Tikka Platter", category: "Starters", unitPrice: 280, quantity: 2, lineTotal: 560 }, { dishId: "D_DEMO_09", name: "Garlic Butter Naan", category: "Breads", unitPrice: 75, quantity: 2, lineTotal: 150 }], totalAmount: 710, address: "12th Main, Indiranagar, Bengaluru" },
    { id: "DEMO-ORD-102", status: "PREPARING", partnerManaged: true, customerId: "cust_priya", customerName: "Priya Nair", createdAt: atOffset(0, 14), prepMinutes: 20, discountInr: 30, refundInr: 0, items: [{ dishId: "D_DEMO_07", name: "Jain Sattvic Thali", category: "Mains", unitPrice: 310, quantity: 1, lineTotal: 310 }, { dishId: "D_DEMO_14", name: "Saffron Mango Lassi", category: "Beverages", unitPrice: 120, quantity: 1, lineTotal: 120 }], totalAmount: 430, address: "Koramangala 4th Block, Bengaluru" },
    { id: "DEMO-ORD-103", status: "ACCEPTED", partnerManaged: true, customerId: "cust_rohan", customerName: "Rohan Verma", createdAt: atOffset(0, 9), prepMinutes: 22, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_04", name: "Classic Paneer Butter Masala", category: "Mains", unitPrice: 295, quantity: 1, lineTotal: 295 }, { dishId: "D_DEMO_09", name: "Garlic Butter Naan", category: "Breads", unitPrice: 75, quantity: 2, lineTotal: 150 }], totalAmount: 445, address: "Domlur Layout, Bengaluru" },
    { id: "DEMO-ORD-104", status: "READY_FOR_PICKUP", partnerManaged: true, customerId: "cust_meera", customerName: "Meera Iyer", createdAt: atOffset(0, 22), prepMinutes: 17, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_11", name: "Subz Dum Biryani", category: "Rice & Biryani", unitPrice: 290, quantity: 2, lineTotal: 580 }], totalAmount: 580, address: "Ulsoor Lake Road, Bengaluru" },
    { id: "DEMO-ORD-105", status: "HANDED_TO_RIDER", partnerManaged: true, customerId: "cust_aarav", customerName: "Aarav Sharma", createdAt: atOffset(0, 28), prepMinutes: 19, discountInr: 40, refundInr: 0, items: [{ dishId: "D_DEMO_05", name: "Dal Makhani Slow-Simmered", category: "Mains", unitPrice: 250, quantity: 1, lineTotal: 250 }, { dishId: "D_DEMO_10", name: "Tandoori Roti (2 pcs)", category: "Breads", unitPrice: 60, quantity: 2, lineTotal: 120 }], totalAmount: 370, address: "12th Main, Indiranagar, Bengaluru" },
    { id: "DEMO-ORD-106", status: "DELIVERED", partnerManaged: true, customerId: "cust_kabir", customerName: "Kabir Sen", createdAt: atOffset(0, 65), prepMinutes: 18, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_08", name: "Murgh Makhani (Butter Chicken)", category: "Mains", unitPrice: 360, quantity: 2, lineTotal: 720 }, { dishId: "D_DEMO_09", name: "Garlic Butter Naan", category: "Breads", unitPrice: 75, quantity: 4, lineTotal: 300 }], totalAmount: 1020, address: "HSR Layout Sector 2, Bengaluru" },
    // Last 7 days (5 orders)
    { id: "DEMO-ORD-107", status: "DELIVERED", partnerManaged: true, customerId: "cust_priya", customerName: "Priya Nair", createdAt: atOffset(1, 20, 10), prepMinutes: 20, discountInr: 50, refundInr: 0, items: [{ dishId: "D_DEMO_04", name: "Classic Paneer Butter Masala", category: "Mains", unitPrice: 295, quantity: 2, lineTotal: 590 }, { dishId: "D_DEMO_13", name: "Warm Gulab Jamun (2 pcs)", category: "Desserts", unitPrice: 110, quantity: 2, lineTotal: 220 }], totalAmount: 810, address: "Koramangala 4th Block, Bengaluru" },
    { id: "DEMO-ORD-108", status: "DELIVERED", partnerManaged: true, customerId: "cust_sneha", customerName: "Sneha Rao", createdAt: atOffset(2, 13, 30), prepMinutes: 16, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_02", name: "Crispy Corn & Pepper", category: "Starters", unitPrice: 220, quantity: 1, lineTotal: 220 }, { dishId: "D_DEMO_12", name: "Jeera Basmati Pulao", category: "Rice & Biryani", unitPrice: 185, quantity: 1, lineTotal: 185 }], totalAmount: 405, address: "JP Nagar 3rd Phase, Bengaluru" },
    { id: "DEMO-ORD-109", status: "CANCELLED", partnerManaged: true, customerId: "cust_vikas", customerName: "Vikas Gupta", createdAt: atOffset(3, 21, 5), prepMinutes: 15, discountInr: 0, refundInr: 290, items: [{ dishId: "D_DEMO_11", name: "Subz Dum Biryani", category: "Rice & Biryani", unitPrice: 290, quantity: 1, lineTotal: 290 }], totalAmount: 290, address: "BTM Layout, Bengaluru" },
    { id: "DEMO-ORD-110", status: "DELIVERED", partnerManaged: true, customerId: "cust_aarav", customerName: "Aarav Sharma", createdAt: atOffset(4, 19, 45), prepMinutes: 18, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_01", name: "Smoked Paneer Tikka Platter", category: "Starters", unitPrice: 280, quantity: 1, lineTotal: 280 }, { dishId: "D_DEMO_05", name: "Dal Makhani Slow-Simmered", category: "Mains", unitPrice: 250, quantity: 1, lineTotal: 250 }], totalAmount: 530, address: "12th Main, Indiranagar, Bengaluru" },
    { id: "DEMO-ORD-111", status: "DELIVERED", partnerManaged: true, customerId: "cust_ananya", customerName: "Ananya Das", createdAt: atOffset(6, 20, 40), prepMinutes: 21, discountInr: 30, refundInr: 0, items: [{ dishId: "D_DEMO_07", name: "Jain Sattvic Thali", category: "Mains", unitPrice: 310, quantity: 2, lineTotal: 620 }], totalAmount: 620, address: "Malleshwaram, Bengaluru" },
    // Last 30 days (4 orders)
    { id: "DEMO-ORD-112", status: "DELIVERED", partnerManaged: true, customerId: "cust_rohan", customerName: "Rohan Verma", createdAt: atOffset(10, 13, 15), prepMinutes: 19, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_04", name: "Classic Paneer Butter Masala", category: "Mains", unitPrice: 295, quantity: 1, lineTotal: 295 }, { dishId: "D_DEMO_14", name: "Saffron Mango Lassi", category: "Beverages", unitPrice: 120, quantity: 2, lineTotal: 240 }], totalAmount: 535, address: "Domlur, Bengaluru" },
    { id: "DEMO-ORD-113", status: "DELIVERED", partnerManaged: true, customerId: "cust_kabir", customerName: "Kabir Sen", createdAt: atOffset(15, 21, 20), prepMinutes: 22, discountInr: 50, refundInr: 0, items: [{ dishId: "D_DEMO_08", name: "Murgh Makhani (Butter Chicken)", category: "Mains", unitPrice: 360, quantity: 2, lineTotal: 720 }], totalAmount: 720, address: "HSR Layout, Bengaluru" },
    { id: "DEMO-ORD-114", status: "DELIVERED", partnerManaged: true, customerId: "cust_dev", customerName: "Dev Patel", createdAt: atOffset(21, 19, 10), prepMinutes: 17, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_03", name: "Tandoori Malai Broccoli", category: "Starters", unitPrice: 260, quantity: 2, lineTotal: 520 }, { dishId: "D_DEMO_15", name: "Masala Chaas", category: "Beverages", unitPrice: 70, quantity: 2, lineTotal: 140 }], totalAmount: 660, address: "Sadashivanagar, Bengaluru" },
    { id: "DEMO-ORD-115", status: "CANCELLED", partnerManaged: true, customerId: "cust_nisha", customerName: "Nisha Kulkarni", createdAt: atOffset(25, 22, 15), prepMinutes: 20, discountInr: 0, refundInr: 265, items: [{ dishId: "D_DEMO_06", name: "Kadai Mushroom Masala", category: "Mains", unitPrice: 265, quantity: 1, lineTotal: 265 }], totalAmount: 265, address: "Jayanagar, Bengaluru" },
    // Last 90 days (3 orders)
    { id: "DEMO-ORD-116", status: "DELIVERED", partnerManaged: true, customerId: "cust_priya", customerName: "Priya Nair", createdAt: atOffset(42, 20, 0), prepMinutes: 18, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_01", name: "Smoked Paneer Tikka Platter", category: "Starters", unitPrice: 280, quantity: 2, lineTotal: 560 }, { dishId: "D_DEMO_13", name: "Warm Gulab Jamun (2 pcs)", category: "Desserts", unitPrice: 110, quantity: 1, lineTotal: 110 }], totalAmount: 670, address: "Koramangala, Bengaluru" },
    { id: "DEMO-ORD-117", status: "DELIVERED", partnerManaged: true, customerId: "cust_aarav", customerName: "Aarav Sharma", createdAt: atOffset(58, 13, 45), prepMinutes: 19, discountInr: 0, refundInr: 0, items: [{ dishId: "D_DEMO_11", name: "Subz Dum Biryani", category: "Rice & Biryani", unitPrice: 290, quantity: 2, lineTotal: 580 }], totalAmount: 580, address: "Indiranagar, Bengaluru" },
    { id: "DEMO-ORD-118", status: "DELIVERED", partnerManaged: true, customerId: "cust_tara", customerName: "Tara Menon", createdAt: atOffset(74, 20, 30), prepMinutes: 20, discountInr: 40, refundInr: 0, items: [{ dishId: "D_DEMO_04", name: "Classic Paneer Butter Masala", category: "Mains", unitPrice: 295, quantity: 2, lineTotal: 590 }, { dishId: "D_DEMO_09", name: "Garlic Butter Naan", category: "Breads", unitPrice: 75, quantity: 3, lineTotal: 225 }], totalAmount: 815, address: "Whitefield, Bengaluru" },
  ];

  return {
    orders: rawOrders.map((o) => ({
      id: o.id,
      status: o.status,
      partnerManaged: o.partnerManaged,
      customerId: o.customerId,
      customerName: o.customerName,
      items: o.items,
      totalAmount: o.totalAmount,
      discountInr: o.discountInr,
      refundInr: o.refundInr,
      prepMinutes: o.prepMinutes,
      deliveryAddress: o.address,
      etaMinutes: o.prepMinutes + 8,
      rejectionReason: o.status === "CANCELLED" ? "Customer requested cancellation before prep" : null,
      restaurantName,
      timestamps: {
        createdAt: o.createdAt,
        acceptedAt: o.status !== "PLACED" ? o.createdAt : null,
        preparingAt: ["PREPARING", "READY_FOR_PICKUP", "HANDED_TO_RIDER", "DELIVERED"].includes(o.status) ? o.createdAt : null,
        readyAt: ["READY_FOR_PICKUP", "HANDED_TO_RIDER", "DELIVERED"].includes(o.status) ? o.createdAt : null,
        handedOverAt: ["HANDED_TO_RIDER", "DELIVERED"].includes(o.status) ? o.createdAt : null,
        deliveredAt: o.status === "DELIVERED" ? o.createdAt : null,
        cancelledAt: o.status === "CANCELLED" ? o.createdAt : null,
      },
      isDemoSimulated: true,
    })),
  };
}

export function buildInitialDemoReviewsState(now = new Date()) {
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  return {
    reviews: [
      { id: "DEMO-REV-1", customerName: "Priya Nair", orderRef: "DEMO-ORD-107", dishName: "Classic Paneer Butter Masala", rating: 5, comment: "Fresh, hot, and rich gravy. Best paneer butter masala in Indiranagar!", ownerReply: "Thank you Priya! Thrilled you enjoyed the gravy.", createdAt: daysAgo(1) },
      { id: "DEMO-REV-2", customerName: "Kabir Sen", orderRef: "DEMO-ORD-106", dishName: "Murgh Makhani (Butter Chicken)", rating: 5, comment: "Authentic tandoor aroma and fast delivery. Loved the garlic naan.", ownerReply: null, createdAt: daysAgo(0) },
      { id: "DEMO-REV-3", customerName: "Aarav Sharma", orderRef: "DEMO-ORD-110", dishName: "Smoked Paneer Tikka Platter", rating: 5, comment: "Amazing smoky flavor and crisp veggies. Great portion size.", ownerReply: "Appreciate the kind words Aarav!", createdAt: daysAgo(4) },
      { id: "DEMO-REV-4", customerName: "Sneha Rao", orderRef: "DEMO-ORD-108", dishName: "Crispy Corn & Pepper", rating: 4, comment: "Delicious and crispy corn, packaging kept everything warm.", ownerReply: null, createdAt: daysAgo(2) },
      { id: "DEMO-REV-5", customerName: "Ananya Das", orderRef: "DEMO-ORD-111", dishName: "Jain Sattvic Thali", rating: 5, comment: "Fresh sattvic Jain thali with balanced spices. Loved every item.", ownerReply: null, createdAt: daysAgo(6) },
      { id: "DEMO-REV-6", customerName: "Rohan Verma", orderRef: "DEMO-ORD-112", dishName: "Saffron Mango Lassi", rating: 4, comment: "Great mango lassi and fresh naan, arrived slightly late during rain.", ownerReply: "Thanks Rohan, glad the lassi hit the spot!", createdAt: daysAgo(10) },
      { id: "DEMO-REV-7", customerName: "Dev Patel", orderRef: "DEMO-ORD-114", dishName: "Tandoori Malai Broccoli", rating: 4, comment: "Creamy malai broccoli was amazing and fresh.", ownerReply: null, createdAt: daysAgo(21) },
      { id: "DEMO-REV-8", customerName: "Tara Menon", orderRef: "DEMO-ORD-118", dishName: "Classic Paneer Butter Masala", rating: 3, comment: "Food was good, though delivery took a little extra time.", ownerReply: null, createdAt: daysAgo(74) },
    ],
  };
}

/**
 * Creates a server-isolated Demo Partner user + DemoPartnerSession referencing R_DEMO_TEMPLATE.
 * Never creates a real RestaurantApplication or mutates production Restaurant rows.
 */
export async function createPartnerDemoSession(
  clientIpKey: string,
  rawInput: unknown,
) {
  const rl = await checkDemoRateLimitDb(`partner_demo:${clientIpKey}`, 12, 60_000);
  if (!rl.allowed) {
    throw new PartnerDemoError(
      "RATE_LIMITED",
      `Too many demo session requests. Retry in ${rl.retryAfterSec}s.`,
      429,
    );
  }

  const inputObj =
    rawInput && typeof rawInput === "object" && (rawInput as { quickDefault?: boolean }).quickDefault
      ? URBAN_TANDOOR_PRESET
      : rawInput;

  const parsed = DemoPartnerInitSchema.safeParse(inputObj);
  if (!parsed.success) {
    throw new PartnerDemoError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid demo restaurant configuration.",
      400,
    );
  }
  const data = parsed.data;

  const template = await prisma.restaurant.findUnique({
    where: { id: DEMO_TEMPLATE_RESTAURANT_ID },
    select: { id: true, isDemoTemplate: true },
  });
  if (!template || !template.isDemoTemplate) {
    throw new PartnerDemoError(
      "DEMO_TEMPLATE_MISSING",
      "Demo template restaurant is not seeded in this database.",
      503,
    );
  }

  const city = normalizeCityName(data.city);
  const center = getCityCenter(city);
  const token = generateBearerToken();
  const expiresAt = new Date(Date.now() + DEMO_SESSION_TTL_MS);
  const cleanRestaurantName = sanitizeDescription(data.restaurantName);

  const customMeta = {
    restaurantName: cleanRestaurantName,
    ownerName: sanitizeDescription(data.ownerName),
    phone: data.phone,
    city,
    address: sanitizeDescription(data.address),
    cuisine: sanitizeDescription(data.cuisine),
    description: sanitizeDescription(data.description),
    openHours: data.openHours,
    fssaiNumber: data.fssaiNumber,
    isOpen: true,
    priceBand: 2,
    rating: 4.5,
    commissionBps: 1800,
  };

  const customDishes = data.initialMenu.map((d, idx) => ({
    id: `D_DEMO_CUSTOM_${idx + 1}`,
    name: sanitizeDescription(d.name),
    category: sanitizeDescription(d.category),
    vegType: d.vegType,
    jainFriendly: d.vegType === "veg" ? d.jainFriendly : false,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prepMinutes,
    isAvailable: true,
  }));

  const ordersState = buildInitialDemoOrdersState(cleanRestaurantName);
  const reviewsState = buildInitialDemoReviewsState();

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: `${sanitizeDescription(data.ownerName)} (Demo Partner)`,
        token,
        city,
        lat: center.lat,
        lng: center.lng,
        diet: "veg",
        budget: 500,
        isGuest: true,
        isDemo: true,
        platformRoles: ["CUSTOMER"],
        sessionExpiresAt: expiresAt,
      },
    });

    const session = await tx.demoPartnerSession.create({
      data: {
        userId: user.id,
        templateRestaurantId: template.id,
        customMeta,
        dishOverrides: { dishes: customDishes },
        ordersState,
        reviewsState,
        version: 1,
        expiresAt,
      },
    });

    return { user, session, cookieValue: token, expiresAt };
  });

  return result;
}

export async function getActivePartnerDemoSession(userId: string) {
  const now = new Date();
  const session = await prisma.demoPartnerSession.findUnique({
    where: { userId },
    include: {
      templateRestaurant: {
        include: { dishes: { orderBy: { id: "asc" } } },
      },
    },
  });
  if (!session) {
    throw new PartnerDemoError("DEMO_SESSION_NOT_FOUND", "Demo partner session not found.", 404);
  }
  if (session.expiresAt.getTime() <= now.getTime()) {
    throw new PartnerDemoError("DEMO_SESSION_EXPIRED", "Demo partner session has expired.", 401);
  }
  return session;
}

export async function mutatePartnerDemoSession(
  userId: string,
  rawInput: unknown,
) {
  const parsed = DemoSessionMutationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerDemoError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid demo mutation payload.",
      400,
    );
  }

  const outcome = await updateDemoSessionWithVersion({
    userId,
    expectedVersion: parsed.data.expectedVersion,
    customMeta: parsed.data.customMeta as never,
    dishOverrides: parsed.data.dishOverrides as never,
    ordersState: parsed.data.ordersState as never,
    reviewsState: parsed.data.reviewsState as never,
  });

  if (!outcome.updated) {
    if (outcome.code === "DEMO_VERSION_CONFLICT") {
      throw new PartnerDemoError(
        "DEMO_VERSION_CONFLICT",
        "Demo state was updated concurrently. Refreshing latest state.",
        409,
        outcome.currentVersion,
      );
    }
    if (outcome.code === "DEMO_SESSION_EXPIRED") {
      throw new PartnerDemoError("DEMO_SESSION_EXPIRED", "Demo partner session has expired.", 401);
    }
    throw new PartnerDemoError("DEMO_SESSION_NOT_FOUND", "Demo partner session not found.", 404);
  }

  return prisma.demoPartnerSession.findUniqueOrThrow({
    where: { userId },
  });
}

export function attachDemoSessionCookie<T extends { cookies: { set: Function } }>(
  res: T,
  token: string,
  expiresAt: Date,
) {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}
