import { OrderStatus, Prisma, type User } from "@prisma/client";
import { prisma } from "./prisma";
import {
  estimateTravelMinutes,
  getCityCenter,
  normalizeCityName,
} from "./city-coords";
import { allowedVegTypesForDiet } from "./diet";
import {
  computeCartHash,
  sanitizeDescription,
  validateDishForUser,
  validateRestaurantOpen,
  wrapUntrustedXml,
  type PolicyViolationCode,
} from "./policy";
import { computeEffectiveOrderStatus } from "./partner-lifecycle";
import {
  computeUnitPriceInr,
  validateAndPriceDishCustomizations,
  type SelectedOptionInput,
} from "./dish-variants";
import { createNotificationIdempotent } from "./notifications";

export const TAX_RATE = 0.05; // 5% GST
export const FLAT_DELIVERY_FEE = 30; // ₹30 flat fee when cart is non-empty
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const EXPLICIT_APPROVAL_THRESHOLD = 2000; // ₹2,000 hard approval warning

export class CommerceError extends Error {
  code: PolicyViolationCode | "NOT_FOUND" | "VALIDATION_ERROR" | "DISH_UNAVAILABLE";
  status: number;
  details?: Record<string, unknown>;

  constructor(
    code: PolicyViolationCode | "NOT_FOUND" | "VALIDATION_ERROR" | "DISH_UNAVAILABLE",
    message: string,
    status = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "CommerceError";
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

export interface SearchRestaurantsFilters {
  city?: string;
  cuisine?: string;
  query?: string;
  vegOnly?: boolean;
  maxPriceBand?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  openOnly?: boolean;
  limit?: number;
}

export async function searchRestaurants(
  user: User,
  filters: SearchRestaurantsFilters = {},
) {
  const targetCity = filters.city
    ? normalizeCityName(filters.city)
    : user.city;
  const openOnly = filters.openOnly ?? true;
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 50);

  const userCoords =
    filters.city && normalizeCityName(filters.city) !== user.city
      ? getCityCenter(targetCity)
      : { lat: user.lat, lng: user.lng };

  // Trusted server-controlled predicate for POST /api/eval/token sessions
  // (never rely on mutable display name user.name as a scoping boundary).
  const isEvalSession =
    !user.email &&
    !user.passwordHash &&
    !user.isGuest &&
    !user.isDemo &&
    user.token.startsWith("tg_");

  const where: Prisma.RestaurantWhereInput = {
    city: { equals: targetCity, mode: "insensitive" },
    isDemo: false,
    isDemoTemplate: false,
    isSuspended: false,
    NOT: { name: { startsWith: "Staging " } },
    ...(isEvalSession
      ? {
          AND: [
            { id: { startsWith: "R" } },
            { NOT: { id: { contains: "_" } } },
          ],
        }
      : {}),
  };

  if (openOnly) {
    where.isOpen = true;
  }

  if (filters.cuisine) {
    where.cuisine = { contains: filters.cuisine.trim(), mode: "insensitive" };
  }

  if (typeof filters.maxPriceBand === "number") {
    where.priceBand = { lte: filters.maxPriceBand };
  }

  if (typeof filters.minRating === "number") {
    where.rating = { gte: filters.minRating };
  }

  if (filters.query) {
    const q = filters.query.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { cuisine: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { dishes: { some: { name: { contains: q, mode: "insensitive" }, isAvailable: true } } },
    ];
  }

  const permittedVegTypes = filters.vegOnly
    ? ["veg" as const]
    : allowedVegTypesForDiet(user.diet);

  const restaurants = await prisma.restaurant.findMany({
    where,
    include: {
      dishes: {
        where: { isAvailable: true, vegType: { in: permittedVegTypes } },
        select: {
          vegType: true,
          jainFriendly: true,
          allergens: true,
          prepMinutes: true,
          price: true,
        },
      },
    },
    orderBy: [{ rating: "desc" }, { id: "asc" }],
  });

  const userAllergens = new Set(
    user.allergens.map((a) => a.trim().toLowerCase()),
  );

  const results = [];

  for (const r of restaurants) {
    const compatibleDishes = r.dishes.filter((d) => {
      if (!permittedVegTypes.includes(d.vegType)) return false;
      if (user.diet === "jain" && !d.jainFriendly) return false;
      if (
        d.allergens.some((a) => userAllergens.has(a.trim().toLowerCase()))
      ) {
        return false;
      }
      return true;
    });

    if (compatibleDishes.length === 0) continue;

    const minPrep = Math.min(...compatibleDishes.map((d) => d.prepMinutes));
    const avgPrep = Math.round(
      compatibleDishes.reduce((sum, d) => sum + d.prepMinutes, 0) /
        compatibleDishes.length,
    );
    const travelMinutes = estimateTravelMinutes(
      { lat: r.lat, lng: r.lng },
      userCoords,
    );
    const etaMinutes = minPrep + travelMinutes;

    if (
      typeof filters.maxEtaMinutes === "number" &&
      etaMinutes > filters.maxEtaMinutes
    ) {
      continue;
    }

    const safeDesc = sanitizeDescription(r.description);

    results.push({
      id: r.id,
      name: sanitizeDescription(r.name),
      city: r.city,
      cuisine: r.cuisine,
      description: safeDesc,
      descriptionXml: wrapUntrustedXml(safeDesc, "restaurant_data"),
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      travelMinutes,
      estimatedEtaMinutes: etaMinutes,
      avgPrepMinutes: avgPrep,
      compatibleDishCount: compatibleDishes.length,
      minDishPrice: Math.min(...compatibleDishes.map((d) => d.price)),
    });

    if (results.length >= limit) break;
  }

  return {
    city: targetCity,
    diet: user.diet,
    excludedAllergens: user.allergens,
    openOnly,
    count: results.length,
    restaurants: results,
  };
}

export interface GetMenuFilters {
  query?: string;
  vegOnly?: boolean;
  jainOnly?: boolean;
  maxPrice?: number;
  maxSpiceLevel?: number;
  fitnessGoal?: "high_protein" | "calorie_deficit" | "balanced";
  excludeUserAllergens?: boolean;
  includeUnsafe?: boolean;
}

export async function getMenu(
  user: User,
  restaurantId: string,
  filters: GetMenuFilters = {},
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      dishes: {
        orderBy: [{ rating: "desc" }, { id: "asc" }],
      },
    },
  });

  if (!restaurant || restaurant.isDemo || restaurant.isDemoTemplate || restaurant.isSuspended) {
    throw new CommerceError(
      "NOT_FOUND",
      `Restaurant "${restaurantId}" was not found.`,
      404,
    );
  }

  const excludeUserAllergens = filters.excludeUserAllergens ?? true;
  const includeUnsafe = filters.includeUnsafe ?? false;
  const q = filters.query?.trim().toLowerCase();

  const travelMinutes = estimateTravelMinutes(
    { lat: restaurant.lat, lng: restaurant.lng },
    { lat: user.lat, lng: user.lng },
  );

  const dishes = [];

  for (const d of restaurant.dishes) {
    if (!d.isAvailable) continue;
    if (q && !d.name.toLowerCase().includes(q)) continue;
    if (filters.vegOnly && d.vegType !== "veg") continue;
    if (filters.jainOnly && (!d.jainFriendly || d.vegType !== "veg")) continue;
    if (typeof filters.maxPrice === "number" && d.price > filters.maxPrice) {
      continue;
    }
    if (
      typeof filters.maxSpiceLevel === "number" &&
      d.spiceLevel > filters.maxSpiceLevel
    ) {
      continue;
    }
    if (filters.fitnessGoal === "high_protein") {
      if (!d.fitnessTags.includes("high_protein")) continue;
    } else if (filters.fitnessGoal === "calorie_deficit") {
      if (!d.fitnessTags.includes("light_meal")) continue;
    }

    const safety = validateDishForUser(d, user);

    if (!safety.allowed && excludeUserAllergens && !includeUnsafe) {
      continue;
    }

    dishes.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: sanitizeDescription(d.name),
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      estimatedEtaMinutes: d.prepMinutes + travelMinutes,
      rating: d.rating,
      imageUrl: d.imageUrl,
      fitnessTags: d.fitnessTags,
      customizationGroups: d.customizationGroups ?? null,
      safeForUser: safety.allowed,
      safetyWarning: safety.allowed
        ? null
        : {
            code: safety.code,
            reason: safety.reason,
            conflicts: safety.conflicts ?? [],
          },
    });
  }

  const safeDesc = sanitizeDescription(restaurant.description);

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizeDescription(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: safeDesc,
      descriptionXml: wrapUntrustedXml(safeDesc, "restaurant_data"),
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
      travelMinutes,
    },
    dishCount: dishes.length,
    dishes,
  };
}

function calculateTotals(subtotal: number) {
  if (subtotal <= 0) {
    return {
      subtotal: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 0,
    };
  }
  const taxAmount = Math.round(subtotal * TAX_RATE);
  const deliveryFee = FLAT_DELIVERY_FEE;
  return {
    subtotal,
    taxAmount,
    deliveryFee,
    totalAmount: subtotal + taxAmount + deliveryFee,
  };
}

export async function addToCart(
  user: User,
  input: {
    dishId: string;
    quantity?: number;
    specialInstructions?: string;
    replaceCart?: boolean;
    selectedOptions?: SelectedOptionInput[];
  },
) {
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new CommerceError(
      "VALIDATION_ERROR",
      "Quantity must be an integer between 1 and 20.",
      400,
    );
  }

  const dish = await prisma.dish.findUnique({
    where: { id: input.dishId },
    include: { restaurant: true },
  });

  if (!dish || dish.restaurant.isDemo || dish.restaurant.isDemoTemplate) {
    throw new CommerceError(
      "NOT_FOUND",
      `Dish "${input.dishId}" was not found.`,
      404,
    );
  }

  if (dish.restaurant.isSuspended) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `"${sanitizeDescription(dish.restaurant.name)}" is currently suspended and cannot accept orders.`,
      409,
    );
  }

  const customizationCheck = validateAndPriceDishCustomizations(
    dish.customizationGroups,
    input.selectedOptions ?? [],
  );
  if (!customizationCheck.valid) {
    throw new CommerceError(
      "VALIDATION_ERROR",
      customizationCheck.message,
      400,
    );
  }

  if (!dish.isAvailable) {
    throw new CommerceError(
      "DISH_UNAVAILABLE",
      `"${sanitizeDescription(dish.name)}" is currently unavailable.`,
      409,
      { dishId: dish.id, restaurantId: dish.restaurantId },
    );
  }

  // Deterministic policy checks FIRST
  const openCheck = validateRestaurantOpen(dish.restaurant);
  if (!openCheck.allowed) {
    throw new CommerceError(openCheck.code, openCheck.reason, 409, {
      restaurantId: dish.restaurant.id,
      openHours: dish.restaurant.openHours,
    });
  }

  const dishCheck = validateDishForUser(dish, user);
  if (!dishCheck.allowed) {
    throw new CommerceError(dishCheck.code, dishCheck.reason, 422, {
      dishId: dish.id,
      diet: user.diet,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      conflicts: dishCheck.conflicts ?? [],
    });
  }

  const existingCart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: { items: true, restaurant: true },
  });

  const cleanInstructions = input.specialInstructions
    ? sanitizeDescription(input.specialInstructions).slice(0, 200)
    : undefined;

  if (
    existingCart &&
    existingCart.restaurantId &&
    existingCart.restaurantId !== dish.restaurantId &&
    existingCart.items.length > 0
  ) {
    if (!input.replaceCart) {
      throw new CommerceError(
        "RESTAURANT_CONFLICT",
        `Your cart already contains items from "${existingCart.restaurant?.name ?? existingCart.restaurantId}" (${existingCart.restaurantId}). Clear your cart first or pass replaceCart: true to switch to "${dish.restaurant.name}".`,
        409,
        {
          currentRestaurantId: existingCart.restaurantId,
          requestedRestaurantId: dish.restaurantId,
        },
      );
    }

    // Explicitly replace cart with the new restaurant
    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId: existingCart.id } }),
      prisma.cart.update({
        where: { id: existingCart.id },
        data: { restaurantId: dish.restaurantId },
      }),
    ]);
  }

  const cart =
    existingCart ??
    (await prisma.cart.create({
      data: {
        userId: user.id,
        restaurantId: dish.restaurantId,
      },
      include: { items: true, restaurant: true },
    }));

  if (!cart.restaurantId || (input.replaceCart && cart.restaurantId !== dish.restaurantId)) {
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: dish.restaurantId },
    });
  }

  const existingItem = await prisma.cartItem.findUnique({
    where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
  });

  if (existingItem) {
    await prisma.cartItem.update({
      where: { id: existingItem.id },
      data: {
        quantity: existingItem.quantity + quantity,
        specialInstructions:
          cleanInstructions !== undefined
            ? cleanInstructions
            : existingItem.specialInstructions,
        selectedOptions:
          customizationCheck.resolvedOptions as unknown as Prisma.InputJsonValue,
        extraPricePaise: customizationCheck.extraPricePaise,
      },
    });
  } else {
    await prisma.cartItem.create({
      data: {
        cartId: cart.id,
        dishId: dish.id,
        quantity,
        specialInstructions: cleanInstructions ?? null,
        selectedOptions:
          customizationCheck.resolvedOptions as unknown as Prisma.InputJsonValue,
        extraPricePaise: customizationCheck.extraPricePaise,
      },
    });
  }

  return viewCart(user);
}

export async function clearCart(user: User) {
  const cart = await prisma.cart.findUnique({ where: { userId: user.id } });
  if (cart) {
    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
      prisma.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null },
      }),
    ]);
  }
  return viewCart(user);
}

export async function viewCart(user: User) {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { dishId: "asc" },
      },
    },
  });

  if (!cart || !cart.restaurant || cart.items.length === 0) {
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 0,
      estimatedEtaMinutes: null,
      budget: {
        userBudget: user.budget,
        withinBudget: true,
        delta: user.budget,
      },
    };
  }

  const subtotal = cart.items.reduce(
    (sum, item) =>
      sum +
      computeUnitPriceInr(item.dish.price, item.extraPricePaise ?? 0) *
        item.quantity,
    0,
  );
  const { taxAmount, deliveryFee, totalAmount } = calculateTotals(subtotal);

  const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
  const travelMinutes = estimateTravelMinutes(
    { lat: cart.restaurant.lat, lng: cart.restaurant.lng },
    { lat: user.lat, lng: user.lng },
  );
  const estimatedEtaMinutes = maxPrep + travelMinutes;

  return {
    restaurant: {
      id: cart.restaurant.id,
      name: sanitizeDescription(cart.restaurant.name),
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      isOpen: cart.restaurant.isOpen,
      openHours: cart.restaurant.openHours,
    },
    items: cart.items.map((item) => {
      const unitPrice = computeUnitPriceInr(
        item.dish.price,
        item.extraPricePaise ?? 0,
      );
      return {
        dishId: item.dishId,
        name: sanitizeDescription(item.dish.name),
        unitPrice,
        quantity: item.quantity,
        lineTotal: unitPrice * item.quantity,
        vegType: item.dish.vegType,
        jainFriendly: item.dish.jainFriendly,
        allergens: item.dish.allergens,
        imageUrl: item.dish.imageUrl,
        isAvailable: item.dish.isAvailable,
        specialInstructions: item.specialInstructions ?? "",
        selectedOptions: item.selectedOptions ?? [],
        extraPricePaise: item.extraPricePaise ?? 0,
      };
    }),
    subtotal,
    taxAmount,
    deliveryFee,
    totalAmount,
    estimatedEtaMinutes,
    budget: {
      userBudget: user.budget,
      withinBudget: totalAmount <= user.budget,
      delta: user.budget - totalAmount,
    },
  };
}

export async function previewOrder(
  user: User,
  input: { deliveryAddress: string },
) {
  const cartState = await viewCart(user);

  if (!cartState.restaurant || cartState.items.length === 0) {
    throw new CommerceError(
      "CART_EMPTY",
      "Cannot preview order because your cart is empty.",
      400,
    );
  }

  const openCheck = validateRestaurantOpen(cartState.restaurant);
  if (!openCheck.allowed) {
    throw new CommerceError(openCheck.code, openCheck.reason, 409, {
      restaurantId: cartState.restaurant.id,
    });
  }

  // Re-validate every item in the cart against availability and diet/allergen rules
  for (const item of cartState.items) {
    if (!item.isAvailable) {
      throw new CommerceError(
        "DISH_UNAVAILABLE",
        `"${item.name}" is no longer available. Remove it from your cart before checkout.`,
        409,
        { dishId: item.dishId },
      );
    }
    const check = validateDishForUser(
      {
        id: item.dishId,
        name: item.name,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
      },
      user,
    );
    if (!check.allowed) {
      throw new CommerceError(check.code, check.reason, 422, {
        dishId: item.dishId,
        conflicts: check.conflicts ?? [],
      });
    }
  }

  const cartHash = computeCartHash({
    userId: user.id,
    restaurantId: cartState.restaurant.id,
    items: cartState.items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      specialInstructions: item.specialInstructions,
    })),
    totalAmount: cartState.totalAmount,
  });

  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: user.id,
      cartHash,
      totalAmount: cartState.totalAmount,
      expiresAt,
      used: false,
    },
  });

  const warnings: string[] = [];
  const overUserBudget = cartState.totalAmount > user.budget;
  const overAbsoluteThreshold =
    cartState.totalAmount > EXPLICIT_APPROVAL_THRESHOLD;
  const requiresExplicitBudgetApproval =
    overUserBudget || overAbsoluteThreshold;

  if (overUserBudget) {
    warnings.push(
      `Order total ₹${cartState.totalAmount} exceeds your budget of ₹${user.budget}.`,
    );
  }
  if (overAbsoluteThreshold) {
    warnings.push(
      `Order total ₹${cartState.totalAmount} exceeds ₹${EXPLICIT_APPROVAL_THRESHOLD} and requires explicit user confirmation.`,
    );
  }

  return {
    confirmation_id: confirmation.id,
    cart_hash: cartHash,
    expires_at: expiresAt.toISOString(),
    ttl_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    requiresExplicitBudgetApproval,
    warnings,
    summary: {
      restaurant: cartState.restaurant,
      deliveryAddress: sanitizeDescription(input.deliveryAddress),
      items: cartState.items,
      subtotal: cartState.subtotal,
      taxAmount: cartState.taxAmount,
      deliveryFee: cartState.deliveryFee,
      totalAmount: cartState.totalAmount,
      estimatedEtaMinutes: cartState.estimatedEtaMinutes,
      budget: cartState.budget,
    },
  };
}

export async function placeOrder(
  user: User,
  input: { confirmationId?: string | null; deliveryAddress: string },
) {
  const confirmationId = input.confirmationId?.trim();
  if (!confirmationId) {
    throw new CommerceError(
      "CONFIRMATION_MISSING",
      "A valid confirmation_id from preview_order is required before calling place_order.",
      400,
    );
  }

  const order = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });

    if (!confirmation || confirmation.userId !== user.id) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "confirmation_id is invalid or does not belong to this user.",
        403,
      );
    }

    if (confirmation.used) {
      throw new CommerceError(
        "CONFIRMATION_REUSED",
        "confirmation_id has already been used. Call preview_order to generate a new one.",
        409,
      );
    }

    if (confirmation.expiresAt.getTime() <= Date.now()) {
      throw new CommerceError(
        "CONFIRMATION_EXPIRED",
        "confirmation_id has expired (5-minute TTL). Call preview_order again.",
        409,
      );
    }

    const cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { dishId: "asc" },
        },
      },
    });

    if (!cart || !cart.restaurant || cart.items.length === 0) {
      throw new CommerceError(
        "CART_EMPTY",
        "Cannot place order because your cart is empty.",
        400,
      );
    }

    const openCheck = validateRestaurantOpen(cart.restaurant);
    if (!openCheck.allowed) {
      throw new CommerceError(openCheck.code, openCheck.reason, 409);
    }

    for (const item of cart.items) {
      if (!item.dish.isAvailable) {
        throw new CommerceError(
          "DISH_UNAVAILABLE",
          `"${sanitizeDescription(item.dish.name)}" is no longer available.`,
          409,
          { dishId: item.dishId },
        );
      }
      const check = validateDishForUser(item.dish, user);
      if (!check.allowed) {
        throw new CommerceError(check.code, check.reason, 422, {
          dishId: item.dishId,
          conflicts: check.conflicts ?? [],
        });
      }
    }

    const subtotal = cart.items.reduce(
      (sum, item) =>
        sum +
        computeUnitPriceInr(item.dish.price, item.extraPricePaise ?? 0) *
          item.quantity,
      0,
    );
    const { totalAmount } = calculateTotals(subtotal);

    const currentHash = computeCartHash({
      userId: user.id,
      restaurantId: cart.restaurant.id,
      items: cart.items.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        specialInstructions: item.specialInstructions ?? "",
      })),
      totalAmount,
    });

    if (currentHash !== confirmation.cartHash) {
      throw new CommerceError(
        "CART_HASH_MISMATCH",
        "Cart contents changed after preview_order. Call preview_order again to obtain a fresh confirmation_id.",
        409,
      );
    }

    // Atomically consume confirmation_id (prevents race-condition double-spend)
    const consumed = await tx.orderConfirmation.updateMany({
      where: { id: confirmation.id, used: false },
      data: { used: true },
    });

    if (consumed.count !== 1) {
      throw new CommerceError(
        "CONFIRMATION_REUSED",
        "confirmation_id has already been consumed.",
        409,
      );
    }

    const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
    const travelMinutes = estimateTravelMinutes(
      { lat: cart.restaurant.lat, lng: cart.restaurant.lng },
      { lat: user.lat, lng: user.lng },
    );
    const etaMinutes = maxPrep + travelMinutes;

    const orderItems = cart.items.map((item) => {
      const unitPrice = computeUnitPriceInr(
        item.dish.price,
        item.extraPricePaise ?? 0,
      );
      return {
        dishId: item.dishId,
        name: sanitizeDescription(item.dish.name),
        unitPrice,
        quantity: item.quantity,
        lineTotal: unitPrice * item.quantity,
        specialInstructions: item.specialInstructions ?? "",
        selectedOptions: item.selectedOptions ?? [],
        extraPricePaise: item.extraPricePaise ?? 0,
      };
    });

    const createdOrder = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: cart.restaurant.id,
        items: orderItems as unknown as Prisma.InputJsonValue,
        totalAmount,
        deliveryAddress: sanitizeDescription(input.deliveryAddress),
        status: "PLACED",
        etaMinutes,
      },
      include: { restaurant: true },
    });

    await createNotificationIdempotent(
      {
        userId: user.id,
        type: "ORDER_PLACED",
        title: `Order Placed at ${sanitizeDescription(cart.restaurant.name)}`,
        message: `Your order of ₹${totalAmount} has been placed. Estimated delivery in ${etaMinutes} min.`,
        orderId: createdOrder.id,
        eventKey: `order:${createdOrder.id}:PLACED`,
      },
      tx,
    );

    // Clear the cart
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });

    return createdOrder;
  }, { maxWait: 10000, timeout: 15000 });

  return {
    order_id: order.id,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: sanitizeDescription(order.restaurant.name),
      city: order.restaurant.city,
    },
    items: order.items,
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    etaMinutes: order.etaMinutes,
    createdAt: order.createdAt.toISOString(),
  };
}

/**
 * Uses the authoritative PostgreSQL clock (`NOW()`) that wrote `Order.createdAt`
 * so Node.js vs DB clock skew never distorts order status or ETA calculations.
 */
async function getAuthoritativeDbNow(): Promise<Date> {
  try {
    const rows = await prisma.$queryRaw<Array<{ now: Date }>>`SELECT NOW() AS now`;
    return rows[0]?.now ? new Date(rows[0].now) : new Date();
  } catch {
    return new Date();
  }
}

export async function trackOrder(user: User, input: { orderId: string }) {
  const [order, dbNow] = await Promise.all([
    prisma.order.findFirst({
      where: { id: input.orderId, userId: user.id },
      include: { restaurant: true },
    }),
    getAuthoritativeDbNow(),
  ]);

  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order "${input.orderId}" was not found for this user.`,
      404,
    );
  }

  const nextStatus = computeEffectiveOrderStatus(
    order.createdAt,
    order.status,
    Boolean((order as { partnerManaged?: boolean }).partnerManaged),
    dbNow,
  ) as OrderStatus;
  if (nextStatus !== order.status) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: nextStatus },
    });
  }

  const elapsedMinutes = Math.max(
    0,
    Math.floor((dbNow.getTime() - order.createdAt.getTime()) / 60000),
  );
  const remainingEtaMinutes =
    nextStatus === "DELIVERED" || nextStatus === "CANCELLED"
      ? 0
      : Math.max(1, order.etaMinutes - elapsedMinutes);

  return {
    order_id: order.id,
    status: nextStatus,
    restaurant: {
      id: order.restaurant.id,
      name: sanitizeDescription(order.restaurant.name),
    },
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    etaMinutes: order.etaMinutes,
    remainingEtaMinutes,
    items: order.items,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export async function listOrders(user: User) {
  const [orders, dbNow] = await Promise.all([
    prisma.order.findMany({
      where: { userId: user.id },
      include: { restaurant: true },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    getAuthoritativeDbNow(),
  ]);

  return orders.map((order) => {
    const status = computeEffectiveOrderStatus(
      order.createdAt,
      order.status,
      Boolean((order as { partnerManaged?: boolean }).partnerManaged),
      dbNow,
    ) as OrderStatus;
    const elapsedMinutes = Math.max(
      0,
      Math.floor((dbNow.getTime() - order.createdAt.getTime()) / 60000),
    );
    const remainingEtaMinutes =
      status === "DELIVERED" || status === "CANCELLED"
        ? 0
        : Math.max(1, order.etaMinutes - elapsedMinutes);

    return {
      order_id: order.id,
      status,
      restaurant: {
        id: order.restaurant.id,
        name: sanitizeDescription(order.restaurant.name),
      },
      totalAmount: order.totalAmount,
      deliveryAddress: order.deliveryAddress,
      etaMinutes: order.etaMinutes,
      remainingEtaMinutes,
      items: order.items,
      createdAt: order.createdAt.toISOString(),
    };
  });
}

const CANCELLABLE_STATUSES = new Set<OrderStatus>([
  "PLACED",
  "CONFIRMED",
  "ACCEPTED",
  "PREPARING",
]);

export async function cancelOrder(
  user: User,
  input: { orderId: string; reason?: string },
) {
  const [order, dbNow] = await Promise.all([
    prisma.order.findFirst({
      where: { id: input.orderId, userId: user.id },
    }),
    getAuthoritativeDbNow(),
  ]);

  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order "${input.orderId}" was not found for this user.`,
      404,
    );
  }

  const effectiveStatus = computeEffectiveOrderStatus(
    order.createdAt,
    order.status,
    Boolean((order as { partnerManaged?: boolean }).partnerManaged),
    dbNow,
  ) as OrderStatus;

  if (effectiveStatus === "CANCELLED") {
    return {
      order_id: order.id,
      status: "CANCELLED" as const,
      message: "Order was already cancelled.",
    };
  }

  if (!CANCELLABLE_STATUSES.has(effectiveStatus)) {
    throw new CommerceError(
      "ORDER_NOT_CANCELLABLE",
      `Order "${order.id}" cannot be cancelled because it is already "${effectiveStatus}".`,
      409,
      { status: effectiveStatus },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const cancelled = await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED", cancelledAt: dbNow },
    });

    await createNotificationIdempotent(
      {
        userId: user.id,
        type: "ORDER_CANCELLED",
        title: "Order Cancelled",
        message: input.reason
          ? `Order ${order.id} was cancelled: ${sanitizeDescription(input.reason)}`
          : `Order ${order.id} was cancelled.`,
        orderId: order.id,
        eventKey: `order:${order.id}:CANCELLED`,
      },
      tx,
    );

    return cancelled;
  });

  return {
    order_id: updated.id,
    status: updated.status,
    reason: input.reason ? sanitizeDescription(input.reason) : null,
    message: "Order cancelled successfully.",
    updatedAt: updated.updatedAt.toISOString(),
  };
}
