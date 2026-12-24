import {
  GroceryCategory,
  GroceryOrderStatus,
  PaymentMethod,
  Prisma,
  type Coupon,
  type GroceryProduct,
  type User,
} from "@prisma/client";
import { prisma } from "./prisma";
import { sanitizeDescription } from "./policy";

// All currency math uses INTEGER PAISE (1 INR = 100 paise) — zero floating-point errors.
export const GROCERY_DELIVERY_FEE_PAISE = 2500; // ₹25.00
export const GROCERY_HANDLING_FEE_PAISE = 500; // ₹5.00
export const GROCERY_TAX_RATE_BPS = 500; // 5% GST in basis points
export const INITIAL_DEMO_WALLET_PAISE = 150000; // ₹1,500.00 DEMO funds
export const DEMO_GROCERY_ETA_MIN = 10;
export const DEMO_GROCERY_ETA_MAX = 15;

export const FRESH_CATEGORIES = new Set<GroceryCategory>([
  "vegetables",
  "fruits",
  "dairy_paneer",
]);

export const GROCERY_CATEGORIES: Array<{
  id: GroceryCategory;
  label: string;
}> = [
  { id: "vegetables", label: "Vegetables" },
  { id: "fruits", label: "Fruits" },
  { id: "dairy_paneer", label: "Dairy & Paneer" },
  { id: "bakery", label: "Bakery" },
  { id: "grains_rice_flour", label: "Grains, Rice & Flour" },
  { id: "spices_masalas", label: "Spices & Masalas" },
  { id: "cooking_oils", label: "Cooking Oils" },
  { id: "pulses_legumes", label: "Pulses & Legumes" },
  { id: "snacks", label: "Snacks" },
  { id: "beverages", label: "Beverages" },
  { id: "eggs_protein", label: "Eggs & Protein" },
  { id: "ready_to_cook", label: "Ready to Cook" },
];

export class GroceryError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    status = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "GroceryError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  toJSON() {
    return {
      error: this.code,
      message: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function paiseToInr(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatPaise(paise: number): string {
  const inr = paise / 100;
  return Number.isInteger(inr) ? `₹${inr}` : `₹${inr.toFixed(2)}`;
}

export function serializeGroceryProduct(p: GroceryProduct) {
  const discountPct =
    p.originalPricePaise && p.originalPricePaise > p.pricePaise
      ? Math.round(((p.originalPricePaise - p.pricePaise) / p.originalPricePaise) * 100)
      : 0;

  return {
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    imageUrl: p.imageUrl,
    unit: p.unit,
    pricePaise: p.pricePaise,
    priceInr: paiseToInr(p.pricePaise),
    originalPricePaise: p.originalPricePaise,
    originalPriceInr: p.originalPricePaise ? paiseToInr(p.originalPricePaise) : null,
    discountPct,
    stockQty: p.stockQty,
    isAvailable: p.isAvailable && p.stockQty > 0,
    isFeatured: p.isFeatured,
    keywords: p.keywords,
  };
}

export async function searchGroceryProducts(params: {
  query?: string;
  category?: GroceryCategory;
  featuredOnly?: boolean;
  inStockOnly?: boolean;
  sort?: "featured" | "price_asc" | "price_desc" | "name";
  limit?: number;
}) {
  const where: Prisma.GroceryProductWhereInput = {};
  if (params.category) where.category = params.category;
  if (params.featuredOnly) where.isFeatured = true;
  if (params.inStockOnly) {
    where.isAvailable = true;
    where.stockQty = { gt: 0 };
  }
  if (params.query?.trim()) {
    const q = params.query.trim().toLowerCase();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { keywords: { has: q } },
    ];
  }

  let orderBy: Prisma.GroceryProductOrderByWithRelationInput[] = [
    { isFeatured: "desc" },
    { id: "asc" },
  ];
  if (params.sort === "price_asc") orderBy = [{ pricePaise: "asc" }];
  else if (params.sort === "price_desc") orderBy = [{ pricePaise: "desc" }];
  else if (params.sort === "name") orderBy = [{ name: "asc" }];

  const rows = await prisma.groceryProduct.findMany({
    where,
    orderBy,
    take: Math.min(Math.max(params.limit ?? 100, 1), 120),
  });

  return rows.map(serializeGroceryProduct);
}

export async function getOrCreateWallet(userId: string) {
  let wallet = await prisma.wallet.findUnique({
    where: { userId },
    include: {
      transactions: {
        orderBy: { createdAt: "desc" },
        take: 25,
      },
    },
  });

  if (!wallet) {
    wallet = await prisma.wallet.create({
      data: {
        userId,
        balancePaise: INITIAL_DEMO_WALLET_PAISE,
        transactions: {
          create: {
            type: "CREDIT",
            amountPaise: INITIAL_DEMO_WALLET_PAISE,
            description: "Welcome demo wallet balance (simulated funds — not real money)",
            referenceId: `welcome-${userId}`,
          },
        },
      },
      include: {
        transactions: {
          orderBy: { createdAt: "desc" },
          take: 25,
        },
      },
    });
  }

  return wallet;
}

export function serializeWallet(wallet: Awaited<ReturnType<typeof getOrCreateWallet>>) {
  return {
    id: wallet.id,
    balancePaise: wallet.balancePaise,
    balanceInr: paiseToInr(wallet.balancePaise),
    isDemoFunds: true,
    note: "Simulated demo wallet funds — not real money.",
    transactions: wallet.transactions.map((tx) => ({
      id: tx.id,
      type: tx.type,
      amountPaise: tx.amountPaise,
      amountInr: paiseToInr(tx.amountPaise),
      description: tx.description,
      createdAt: tx.createdAt.toISOString(),
    })),
  };
}

export async function topUpDemoWallet(userId: string, amountPaise: number) {
  if (!Number.isInteger(amountPaise) || amountPaise < 1000 || amountPaise > 500000) {
    throw new GroceryError(
      "INVALID_TOPUP",
      "Demo top-up must be between ₹10 and ₹5,000.",
      400,
    );
  }

  await getOrCreateWallet(userId);
  const updated = await prisma.$transaction(async (tx) => {
    const w = await tx.wallet.update({
      where: { userId },
      data: { balancePaise: { increment: amountPaise } },
    });
    await tx.walletTransaction.create({
      data: {
        walletId: w.id,
        type: "CREDIT",
        amountPaise,
        description: `Simulated demo top-up (${formatPaise(amountPaise)})`,
      },
    });
    return tx.wallet.findUniqueOrThrow({
      where: { id: w.id },
      include: { transactions: { orderBy: { createdAt: "desc" }, take: 25 } },
    });
  });

  return serializeWallet(updated);
}

export interface CouponEvalResult {
  code: string;
  title: string;
  description: string;
  eligible: boolean;
  discountPaise: number;
  discountInr: number;
  reason: string;
}

export function evaluateCouponSync(params: {
  coupon: Coupon;
  grocerySubtotalPaise: number;
  freshGrocerySubtotalPaise: number;
  foodSubtotalPaise: number;
  groceryDeliveryFeePaise: number;
  priorUserOrders: number;
  userRedemptions: number;
}): CouponEvalResult {
  const {
    coupon,
    grocerySubtotalPaise,
    freshGrocerySubtotalPaise,
    foodSubtotalPaise,
    groceryDeliveryFeePaise,
    priorUserOrders,
    userRedemptions,
  } = params;

  const combinedSubtotalPaise = grocerySubtotalPaise + foodSubtotalPaise;
  const reject = (reason: string): CouponEvalResult => ({
    code: coupon.code,
    title: coupon.title,
    description: coupon.description,
    eligible: false,
    discountPaise: 0,
    discountInr: 0,
    reason,
  });

  if (!coupon.isActive) return reject("Offer is currently inactive.");
  if (coupon.expiresAt.getTime() <= Date.now()) return reject("Offer has expired.");
  if (userRedemptions >= coupon.usageLimitPerUser) {
    return reject(`Usage limit reached (${coupon.usageLimitPerUser} per user).`);
  }
  if (coupon.firstOrderOnly && priorUserOrders > 0) {
    return reject("Valid only on your first demo order.");
  }

  let basePaise = combinedSubtotalPaise;
  if (coupon.applicableScope === "GROCERY") {
    if (grocerySubtotalPaise <= 0) return reject("Add grocery items to use this offer.");
    basePaise = grocerySubtotalPaise;
  } else if (coupon.applicableScope === "FRESH_GROCERY") {
    if (freshGrocerySubtotalPaise <= 0) {
      return reject("Add fresh vegetables, fruits, or dairy items to unlock this offer.");
    }
    basePaise = freshGrocerySubtotalPaise;
  } else if (coupon.applicableScope === "FOOD_COMBO") {
    if (grocerySubtotalPaise <= 0 || foodSubtotalPaise <= 0) {
      return reject("Combine restaurant food AND groceries to unlock this combo offer.");
    }
    basePaise = combinedSubtotalPaise;
  }

  if (basePaise < coupon.minOrderPaise) {
    const shortfall = coupon.minOrderPaise - basePaise;
    return reject(
      `Add ${formatPaise(shortfall)} more eligible items (min ${formatPaise(coupon.minOrderPaise)}).`,
    );
  }

  let discountPaise = 0;
  if (coupon.discountType === "FREE_DELIVERY") {
    discountPaise = groceryDeliveryFeePaise;
  } else if (coupon.discountType === "FLAT") {
    discountPaise = coupon.discountValue;
  } else if (coupon.discountType === "PERCENT") {
    discountPaise = Math.floor((basePaise * coupon.discountValue) / 100);
  }

  if (coupon.maxDiscountPaise !== null) {
    discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
  }
  discountPaise = Math.max(0, Math.min(discountPaise, basePaise + groceryDeliveryFeePaise));

  return {
    code: coupon.code,
    title: coupon.title,
    description: coupon.description,
    eligible: discountPaise > 0,
    discountPaise,
    discountInr: paiseToInr(discountPaise),
    reason: `Saves ${formatPaise(discountPaise)} on this order.`,
  };
}

export async function getGroceryCartState(
  userId: string,
  options?: { couponCode?: string | null; autoBestCoupon?: boolean },
) {
  const [groceryItems, foodCart, coupons, priorOrders, redemptions] =
    await Promise.all([
      prisma.groceryCartItem.findMany({
        where: { userId },
        include: { product: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.cart.findUnique({
        where: { userId },
        include: {
          restaurant: true,
          items: { include: { dish: true } },
        },
      }),
      prisma.coupon.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
      prisma.groceryOrder.count({
        where: { userId, status: { not: "CANCELLED" } },
      }),
      prisma.couponRedemption.findMany({ where: { userId } }),
    ]);

  const items = groceryItems.map((ci) => {
    const lineTotalPaise = ci.product.pricePaise * ci.quantity;
    return {
      id: ci.id,
      productId: ci.productId,
      name: ci.product.name,
      category: ci.product.category,
      unit: ci.product.unit,
      imageUrl: ci.product.imageUrl,
      unitPricePaise: ci.product.pricePaise,
      unitPriceInr: paiseToInr(ci.product.pricePaise),
      quantity: ci.quantity,
      stockQty: ci.product.stockQty,
      isAvailable: ci.product.isAvailable && ci.product.stockQty > 0,
      lineTotalPaise,
      lineTotalInr: paiseToInr(lineTotalPaise),
    };
  });

  const grocerySubtotalPaise = items.reduce((s, i) => s + i.lineTotalPaise, 0);
  const freshGrocerySubtotalPaise = items
    .filter((i) => FRESH_CATEGORIES.has(i.category))
    .reduce((s, i) => s + i.lineTotalPaise, 0);
  const foodSubtotalPaise =
    foodCart?.items.reduce((s, i) => s + i.dish.price * 100 * i.quantity, 0) ?? 0;

  const hasGrocery = items.length > 0;
  const deliveryFeePaise = hasGrocery ? GROCERY_DELIVERY_FEE_PAISE : 0;
  const handlingFeePaise = hasGrocery ? GROCERY_HANDLING_FEE_PAISE : 0;
  const taxPaise = hasGrocery
    ? Math.floor((grocerySubtotalPaise * GROCERY_TAX_RATE_BPS) / 10000)
    : 0;

  const redemptionsByCoupon = new Map<string, number>();
  for (const r of redemptions) {
    redemptionsByCoupon.set(r.couponId, (redemptionsByCoupon.get(r.couponId) ?? 0) + 1);
  }

  const couponEvaluations = coupons.map((coupon) =>
    evaluateCouponSync({
      coupon,
      grocerySubtotalPaise,
      freshGrocerySubtotalPaise,
      foodSubtotalPaise,
      groceryDeliveryFeePaise: deliveryFeePaise,
      priorUserOrders: priorOrders,
      userRedemptions: redemptionsByCoupon.get(coupon.id) ?? 0,
    }),
  );

  const bestCoupon =
    couponEvaluations
      .filter((c) => c.eligible)
      .sort((a, b) => b.discountPaise - a.discountPaise)[0] ?? null;

  let appliedCoupon: CouponEvalResult | null = null;
  let couponRejection: string | null = null;

  if (options?.couponCode?.trim()) {
    const code = options.couponCode.trim().toUpperCase();
    const match = couponEvaluations.find((c) => c.code === code);
    if (!match) {
      couponRejection = `Coupon "${code}" does not exist.`;
    } else if (!match.eligible) {
      couponRejection = match.reason;
    } else {
      appliedCoupon = match;
    }
  } else if (options?.autoBestCoupon && bestCoupon) {
    appliedCoupon = bestCoupon;
  }

  const discountPaise = appliedCoupon?.discountPaise ?? 0;
  const payablePaise = Math.max(
    0,
    grocerySubtotalPaise +
      deliveryFeePaise +
      handlingFeePaise +
      taxPaise -
      discountPaise,
  );

  return {
    items,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    grocerySubtotalPaise,
    grocerySubtotalInr: paiseToInr(grocerySubtotalPaise),
    freshGrocerySubtotalPaise,
    foodSubtotalPaise,
    foodSubtotalInr: paiseToInr(foodSubtotalPaise),
    foodRestaurantName: foodCart?.restaurant?.name ?? null,
    deliveryFeePaise,
    deliveryFeeInr: paiseToInr(deliveryFeePaise),
    handlingFeePaise,
    handlingFeeInr: paiseToInr(handlingFeePaise),
    taxPaise,
    taxInr: paiseToInr(taxPaise),
    discountPaise,
    discountInr: paiseToInr(discountPaise),
    payablePaise,
    payableInr: paiseToInr(payablePaise),
    appliedCoupon,
    bestCoupon,
    couponRejection,
    coupons: couponEvaluations,
    etaLabel: hasGrocery
      ? `${DEMO_GROCERY_ETA_MIN}–${DEMO_GROCERY_ETA_MAX} mins (demo simulation)`
      : null,
  };
}

export async function setGroceryCartQuantity(
  userId: string,
  productId: string,
  quantity: number,
) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new GroceryError(
      "INVALID_QUANTITY",
      "Quantity must be a whole number between 0 and 50.",
      400,
    );
  }

  if (quantity === 0) {
    await prisma.groceryCartItem.deleteMany({
      where: { userId, productId },
    });
    return getGroceryCartState(userId);
  }

  const product = await prisma.groceryProduct.findUnique({
    where: { id: productId },
  });
  if (!product) {
    throw new GroceryError("PRODUCT_NOT_FOUND", `Product "${productId}" not found.`, 404);
  }
  if (!product.isAvailable || product.stockQty <= 0) {
    throw new GroceryError(
      "OUT_OF_STOCK",
      `"${product.name}" is currently out of stock.`,
      409,
    );
  }
  if (quantity > product.stockQty) {
    throw new GroceryError(
      "INSUFFICIENT_STOCK",
      `Only ${product.stockQty} pack(s) of "${product.name}" available.`,
      409,
      { maxAvailable: product.stockQty },
    );
  }

  await prisma.groceryCartItem.upsert({
    where: { userId_productId: { userId, productId } },
    update: { quantity },
    create: { userId, productId, quantity },
  });

  return getGroceryCartState(userId);
}

export async function setGroceryCartBatch(
  userId: string,
  items: Array<{ productId: string; quantity: number }>,
) {
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 0 || item.quantity > 50) {
      throw new GroceryError(
        "INVALID_QUANTITY",
        "Quantity must be a whole number between 0 and 50.",
        400,
      );
    }
    if (item.quantity === 0) {
      await prisma.groceryCartItem.deleteMany({
        where: { userId, productId: item.productId },
      });
      continue;
    }
    const product = await prisma.groceryProduct.findUnique({
      where: { id: item.productId },
    });
    if (!product) {
      throw new GroceryError("PRODUCT_NOT_FOUND", `Product "${item.productId}" not found.`, 404);
    }
    if (!product.isAvailable || product.stockQty <= 0) {
      throw new GroceryError(
        "OUT_OF_STOCK",
        `"${product.name}" is currently out of stock.`,
        409,
      );
    }
    if (item.quantity > product.stockQty) {
      throw new GroceryError(
        "INSUFFICIENT_STOCK",
        `Only ${product.stockQty} pack(s) of "${product.name}" available.`,
        409,
        { maxAvailable: product.stockQty },
      );
    }
    await prisma.groceryCartItem.upsert({
      where: { userId_productId: { userId, productId: item.productId } },
      update: { quantity: item.quantity },
      create: { userId, productId: item.productId, quantity: item.quantity },
    });
  }

  return getGroceryCartState(userId);
}

export async function addGroceryItemDelta(
  userId: string,
  productId: string,
  delta: number,
) {
  const existing = await prisma.groceryCartItem.findUnique({
    where: { userId_productId: { userId, productId } },
  });
  const nextQty = Math.max(0, (existing?.quantity ?? 0) + delta);
  return setGroceryCartQuantity(userId, productId, nextQty);
}

export async function clearGroceryCart(userId: string) {
  await prisma.groceryCartItem.deleteMany({ where: { userId } });
  return getGroceryCartState(userId);
}

/**
 * Matches recipe ingredient names honestly against REAL seeded GroceryProduct records.
 * Never fabricates stock or pretends exact spoon quantities are sold individually.
 */
export async function matchRecipeIngredientsToCatalog(
  ingredients: Array<{ name: string; quantityLabel?: string; inPantry?: boolean }>,
) {
  const allProducts = await prisma.groceryProduct.findMany({
    orderBy: [{ isFeatured: "desc" }, { id: "asc" }],
  });

  return ingredients.map((ing) => {
    const raw = ing.name.trim().toLowerCase();
    const tokens = raw
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !["fresh", "whole", "fine", "medium", "large", "small"].includes(t));

    let best: GroceryProduct | null = null;
    let bestScore = 0;

    for (const p of allProducts) {
      let score = 0;
      const pName = p.name.toLowerCase();
      if (p.keywords.some((k) => raw.includes(k.toLowerCase()) || k.toLowerCase().includes(raw))) {
        score += 10;
      }
      if (pName.includes(raw)) score += 8;
      for (const t of tokens) {
        if (pName.includes(t)) score += 4;
        if (p.keywords.some((k) => k.toLowerCase().includes(t))) score += 3;
      }
      if (p.isAvailable && p.stockQty > 0) score += 1;

      if (score > bestScore && score >= 4) {
        bestScore = score;
        best = p;
      }
    }

    return {
      ingredientName: ing.name,
      requestedQty: ing.quantityLabel ?? "as needed",
      inPantry: Boolean(ing.inPantry),
      matched: best ? serializeGroceryProduct(best) : null,
      note: best
        ? `Sold as ${best.unit} pack (${formatPaise(best.pricePaise)})`
        : "Not available in demo grocery catalogue.",
    };
  });
}

export async function placeGroceryOrder(
  user: User,
  input: {
    idempotencyKey: string;
    deliveryAddress: string;
    instructions?: string;
    paymentMethod: PaymentMethod;
    couponCode?: string | null;
    useWallet?: boolean;
  },
) {
  const key = input.idempotencyKey.trim();
  if (!key || key.length < 6) {
    throw new GroceryError("INVALID_IDEMPOTENCY_KEY", "Valid idempotencyKey is required.", 400);
  }

  // Idempotent return if this exact submission already succeeded
  const existingOrder = await prisma.groceryOrder.findUnique({
    where: { idempotencyKey: key },
    include: { items: true },
  });
  if (existingOrder && existingOrder.userId === user.id) {
    return { duplicate: true, order: existingOrder };
  }

  const order = await prisma.$transaction(
    async (tx) => {
      const cartItems = await tx.groceryCartItem.findMany({
        where: { userId: user.id },
        include: { product: true },
      });
      if (cartItems.length === 0) {
        throw new GroceryError("GROCERY_CART_EMPTY", "Your grocery cart is empty.", 400);
      }

      // Re-validate availability and stock inside transaction
      for (const ci of cartItems) {
        if (!ci.product.isAvailable || ci.product.stockQty < ci.quantity) {
          throw new GroceryError(
            "INSUFFICIENT_STOCK",
            `Only ${ci.product.stockQty} pack(s) of "${ci.product.name}" available.`,
            409,
          );
        }
      }

      const grocerySubtotalPaise = cartItems.reduce(
        (s, ci) => s + ci.product.pricePaise * ci.quantity,
        0,
      );
      const freshGrocerySubtotalPaise = cartItems
        .filter((ci) => FRESH_CATEGORIES.has(ci.product.category))
        .reduce((s, ci) => s + ci.product.pricePaise * ci.quantity, 0);

      const foodCart = await tx.cart.findUnique({
        where: { userId: user.id },
        include: { items: { include: { dish: true } } },
      });
      const foodSubtotalPaise =
        foodCart?.items.reduce((s, i) => s + i.dish.price * 100 * i.quantity, 0) ?? 0;

      const deliveryFeePaise = GROCERY_DELIVERY_FEE_PAISE;
      const handlingFeePaise = GROCERY_HANDLING_FEE_PAISE;
      const taxPaise = Math.floor((grocerySubtotalPaise * GROCERY_TAX_RATE_BPS) / 10000);

      let discountPaise = 0;
      let appliedCouponId: string | null = null;
      let appliedCouponCode: string | null = null;

      if (input.couponCode?.trim()) {
        const coupon = await tx.coupon.findUnique({
          where: { code: input.couponCode.trim().toUpperCase() },
        });
        if (!coupon) {
          throw new GroceryError("INVALID_COUPON", `Coupon "${input.couponCode}" not found.`, 400);
        }
        const [priorOrders, userRedemptions] = await Promise.all([
          tx.groceryOrder.count({ where: { userId: user.id, status: { not: "CANCELLED" } } }),
          tx.couponRedemption.count({ where: { couponId: coupon.id, userId: user.id } }),
        ]);
        const ev = evaluateCouponSync({
          coupon,
          grocerySubtotalPaise,
          freshGrocerySubtotalPaise,
          foodSubtotalPaise,
          groceryDeliveryFeePaise: deliveryFeePaise,
          priorUserOrders: priorOrders,
          userRedemptions,
        });
        if (!ev.eligible) {
          throw new GroceryError("COUPON_INELIGIBLE", ev.reason, 400);
        }
        discountPaise = ev.discountPaise;
        appliedCouponId = coupon.id;
        appliedCouponCode = coupon.code;
      }

      const preWalletTotalPaise = Math.max(
        0,
        grocerySubtotalPaise + deliveryFeePaise + handlingFeePaise + taxPaise - discountPaise,
      );

      let walletUsedPaise = 0;
      const shouldUseWallet =
        input.paymentMethod === "WALLET" || Boolean(input.useWallet);

      let wallet = null;
      if (shouldUseWallet) {
        wallet = await tx.wallet.findUnique({ where: { userId: user.id } });
        if (!wallet) {
          wallet = await tx.wallet.create({
            data: { userId: user.id, balancePaise: INITIAL_DEMO_WALLET_PAISE },
          });
        }
        if (input.paymentMethod === "WALLET" && wallet.balancePaise < preWalletTotalPaise) {
          throw new GroceryError(
            "INSUFFICIENT_WALLET",
            `Wallet balance (${formatPaise(wallet.balancePaise)}) is less than ${formatPaise(preWalletTotalPaise)}. Top up demo funds or choose Cash on Delivery.`,
            409,
          );
        }
        walletUsedPaise = Math.min(wallet.balancePaise, preWalletTotalPaise);
      }

      const payablePaise = preWalletTotalPaise - walletUsedPaise;

      // Atomically decrement stock
      for (const ci of cartItems) {
        const res = await tx.groceryProduct.updateMany({
          where: { id: ci.productId, stockQty: { gte: ci.quantity } },
          data: { stockQty: { decrement: ci.quantity } },
        });
        if (res.count !== 1) {
          throw new GroceryError(
            "STOCK_CONFLICT",
            `Inventory changed for "${ci.product.name}". Please review your cart.`,
            409,
          );
        }
      }

      // Create persisted order
      const created = await tx.groceryOrder.create({
        data: {
          userId: user.id,
          idempotencyKey: key,
          deliveryAddress: sanitizeDescription(input.deliveryAddress),
          instructions: input.instructions
            ? sanitizeDescription(input.instructions).slice(0, 200)
            : null,
          contactName: user.name,
          paymentMethod: input.paymentMethod,
          status: "PLACED",
          etaMinutes: 12,
          subtotalPaise: grocerySubtotalPaise,
          foodSubtotalPaise,
          deliveryFeePaise,
          handlingFeePaise,
          taxPaise,
          discountPaise,
          walletUsedPaise,
          payablePaise,
          couponCode: appliedCouponCode,
          items: {
            create: cartItems.map((ci) => ({
              productId: ci.productId,
              productName: ci.product.name,
              unit: ci.product.unit,
              unitPricePaise: ci.product.pricePaise,
              quantity: ci.quantity,
              lineTotalPaise: ci.product.pricePaise * ci.quantity,
            })),
          },
        },
        include: { items: true },
      });

      // Deduct wallet after order creation succeeds
      if (wallet && walletUsedPaise > 0) {
        const wUpd = await tx.wallet.updateMany({
          where: { id: wallet.id, balancePaise: { gte: walletUsedPaise } },
          data: { balancePaise: { decrement: walletUsedPaise } },
        });
        if (wUpd.count !== 1) {
          throw new GroceryError("WALLET_CONFLICT", "Wallet balance changed. Please retry.", 409);
        }
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: "DEBIT",
            amountPaise: walletUsedPaise,
            description: `Grocery order ${created.id} (demo)`,
            referenceId: `debit-${created.id}`,
          },
        });
      }

      // Record coupon redemption
      if (appliedCouponId) {
        await tx.couponRedemption.create({
          data: {
            couponId: appliedCouponId,
            userId: user.id,
            orderRef: created.id,
            discountPaise,
          },
        });
      }

      // Clear purchased grocery cart items
      await tx.groceryCartItem.deleteMany({ where: { userId: user.id } });

      return created;
    },
    { maxWait: 10000, timeout: 20000 },
  );

  return { duplicate: false, order };
}

export async function cancelGroceryOrder(userId: string, orderId: string) {
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.groceryOrder.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order || order.userId !== userId) {
        throw new GroceryError("NOT_FOUND", "Grocery order not found.", 404);
      }
      if (order.status === "CANCELLED") {
        throw new GroceryError("ALREADY_CANCELLED", "Order is already cancelled.", 409);
      }
      if (order.status === "DELIVERED" || order.status === "OUT_FOR_DELIVERY") {
        throw new GroceryError(
          "CANCEL_NOT_ALLOWED",
          `Cannot cancel order in ${order.status} state.`,
          409,
        );
      }

      const updated = await tx.groceryOrder.update({
        where: { id: order.id },
        data: { status: GroceryOrderStatus.CANCELLED },
        include: { items: true },
      });

      // Restore inventory
      for (const item of order.items) {
        await tx.groceryProduct.update({
          where: { id: item.productId },
          data: { stockQty: { increment: item.quantity }, isAvailable: true },
        });
      }

      // Refund wallet once (idempotent via unique referenceId)
      if (order.walletUsedPaise > 0) {
        const wallet = await tx.wallet.findUnique({ where: { userId } });
        if (wallet) {
          const existingRefund = await tx.walletTransaction.findUnique({
            where: { referenceId: `refund-${order.id}` },
          });
          if (!existingRefund) {
            await tx.wallet.update({
              where: { id: wallet.id },
              data: { balancePaise: { increment: order.walletUsedPaise } },
            });
            await tx.walletTransaction.create({
              data: {
                walletId: wallet.id,
                type: "REFUND",
                amountPaise: order.walletUsedPaise,
                description: `Refund for cancelled grocery order ${order.id} (demo)`,
                referenceId: `refund-${order.id}`,
              },
            });
          }
        }
      }

      return updated;
    },
    { maxWait: 10000, timeout: 20000 },
  );
}
