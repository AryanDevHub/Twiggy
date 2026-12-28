import crypto from "node:crypto";
import type { Diet, Prisma, User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  computeCartHash,
  sanitizeDescription,
  validateDishForUser,
  validateRestaurantOpen,
} from "@/lib/policy";
import { estimateTravelMinutes } from "@/lib/city-coords";
import { createNotificationIdempotent } from "@/lib/notifications";
import {
  computeSingleKitchenInrTotals,
  DELIVERY_FEE_PER_KITCHEN_INR,
} from "@/lib/pricing";
import {
  isPublicCatalogRestaurant,
  PUBLIC_CATALOG_RESTAURANT_WHERE,
} from "@/lib/catalog-visibility";

export class GroupOrderError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const GROUP_ORDER_TTL_MS = 2 * 60 * 60 * 1000;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
const TAX_RATE = 0.05;
const DELIVERY_FEE_PER_RESTAURANT = 30;

export function generateGroupCode(): string {
  return `GRP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function canonicalRestaurantHashKey(restaurantIds: string[]): string {
  const uniqueSorted = Array.from(new Set(restaurantIds)).sort();
  return uniqueSorted.length === 1 ? uniqueSorted[0]! : uniqueSorted.join(",");
}

const GROUP_INCLUDE = {
  restaurant: true,
  participants: { orderBy: { joinedAt: "asc" as const } },
  items: {
    include: {
      dish: { include: { restaurant: true } },
      participant: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.GroupOrderInclude;

type PopulatedGroupOrder = Prisma.GroupOrderGetPayload<{
  include: typeof GROUP_INCLUDE;
}>;

/**
 * Create an open, multi-restaurant group order room.
 * Keeps `GroupOrder.restaurantId` populated with an anchor open restaurant
 * (zero DB migration) while letting participants add dishes from ANY open kitchen.
 */
export async function createGroupOrder(hostUser: User, restaurantId?: string) {
  let anchorRestaurant = null;

  if (restaurantId) {
    anchorRestaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!anchorRestaurant || !isPublicCatalogRestaurant(anchorRestaurant)) {
      throw new GroupOrderError(
        "RESTAURANT_NOT_FOUND",
        `Restaurant ${restaurantId} not found`,
        404,
      );
    }
    const openCheck = validateRestaurantOpen(anchorRestaurant);
    if (!openCheck.allowed) {
      throw new GroupOrderError(
        "RESTAURANT_CLOSED",
        openCheck.reason ?? "Restaurant is closed",
        400,
      );
    }
  } else {
    anchorRestaurant =
      (await prisma.restaurant.findFirst({
        where: {
          city: { equals: hostUser.city, mode: "insensitive" },
          isOpen: true,
          ...PUBLIC_CATALOG_RESTAURANT_WHERE,
        },
        orderBy: [{ rating: "desc" }, { id: "asc" }],
      })) ??
      (await prisma.restaurant.findFirst({
        where: {
          isOpen: true,
          ...PUBLIC_CATALOG_RESTAURANT_WHERE,
        },
        orderBy: [{ rating: "desc" }, { id: "asc" }],
      }));

    if (!anchorRestaurant) {
      throw new GroupOrderError(
        "NO_OPEN_RESTAURANTS",
        "No open restaurants are currently available to start a group order.",
        400,
      );
    }
  }

  const code = generateGroupCode();
  const group = await prisma.groupOrder.create({
    data: {
      code,
      hostUserId: hostUser.id,
      restaurantId: anchorRestaurant.id,
      status: "OPEN",
      expiresAt: new Date(Date.now() + GROUP_ORDER_TTL_MS),
      participants: {
        create: {
          userId: hostUser.id,
          displayName: hostUser.name,
          diet: hostUser.diet,
          allergens: hostUser.allergens,
        },
      },
    },
    include: GROUP_INCLUDE,
  });

  return serializeGroupOrder(group, hostUser.id);
}

export async function getOrJoinGroupOrder(user: User, code: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: GROUP_INCLUDE,
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.expiresAt <= new Date() && group.status === "OPEN") {
    throw new GroupOrderError("GROUP_EXPIRED", "This group order link has expired.", 410);
  }

  const existingParticipant = group.participants.find((p) => p.userId === user.id);
  if (!existingParticipant && group.status === "OPEN") {
    await prisma.groupOrderParticipant.create({
      data: {
        groupOrderId: group.id,
        userId: user.id,
        displayName: user.name,
        diet: user.diet,
        allergens: user.allergens,
      },
    });
    const refreshed = await prisma.groupOrder.findUniqueOrThrow({
      where: { code },
      include: GROUP_INCLUDE,
    });
    return serializeGroupOrder(refreshed, user.id);
  }

  return serializeGroupOrder(group, user.id);
}

export async function addGroupOrderItem(
  user: User,
  code: string,
  input: { dishId: string; quantity?: number; specialInstructions?: string },
) {
  const quantity = Math.min(20, Math.max(1, Math.round(input.quantity ?? 1)));
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: { participants: true },
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.status !== "OPEN" || group.expiresAt <= new Date()) {
    throw new GroupOrderError(
      "GROUP_CLOSED",
      "This group order is no longer accepting items.",
      400,
    );
  }

  const dish = await prisma.dish.findUnique({
    where: { id: input.dishId },
    include: { restaurant: true },
  });
  if (
    !dish ||
    !dish.isAvailable ||
    dish.restaurant.isDemo ||
    dish.restaurant.isDemoTemplate
  ) {
    throw new GroupOrderError("DISH_UNAVAILABLE", "Dish is not available.", 404);
  }
  if (dish.restaurant.isSuspended) {
    throw new GroupOrderError(
      "RESTAURANT_CLOSED",
      `"${sanitizeDescription(dish.restaurant.name)}" is currently suspended.`,
      409,
    );
  }
  const openCheck = validateRestaurantOpen(dish.restaurant);
  if (!openCheck.allowed) {
    throw new GroupOrderError(
      "RESTAURANT_CLOSED",
      openCheck.reason ?? "Restaurant is closed",
      400,
    );
  }

  let participant = group.participants.find((p) => p.userId === user.id);
  if (!participant) {
    participant = await prisma.groupOrderParticipant.create({
      data: {
        groupOrderId: group.id,
        userId: user.id,
        displayName: user.name,
        diet: user.diet,
        allergens: user.allergens,
      },
    });
  }

  // Enforce the individual participant's own dietary & allergen restrictions
  const policy = validateDishForUser(dish, {
    diet: participant.diet as Diet,
    allergens: participant.allergens,
  });
  if (!policy.allowed) {
    throw new GroupOrderError(
      policy.code ?? "POLICY_BLOCKED",
      policy.reason ?? "Dish violates participant dietary or allergen profile.",
      400,
    );
  }

  // Merge quantity if this same participant already added the same dish
  const existingItem = await prisma.groupOrderItem.findFirst({
    where: {
      groupOrderId: group.id,
      userId: user.id,
      dishId: dish.id,
      specialInstructions: input.specialInstructions?.trim() || null,
    },
  });

  if (existingItem) {
    await prisma.groupOrderItem.update({
      where: { id: existingItem.id },
      data: { quantity: Math.min(20, existingItem.quantity + quantity) },
    });
  } else {
    await prisma.groupOrderItem.create({
      data: {
        groupOrderId: group.id,
        participantId: participant.id,
        userId: user.id,
        dishId: dish.id,
        quantity,
        specialInstructions: input.specialInstructions?.trim() || null,
      },
    });
  }

  return getOrJoinGroupOrder(user, code);
}

export async function updateGroupOrderItemQuantity(
  user: User,
  code: string,
  itemId: string,
  quantity: number,
) {
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: { items: true },
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.status !== "OPEN") {
    throw new GroupOrderError(
      "GROUP_CLOSED",
      "Group order is already locked or placed.",
      400,
    );
  }

  const item = group.items.find((i) => i.id === itemId);
  if (!item) {
    throw new GroupOrderError("ITEM_NOT_FOUND", "Group item not found.", 404);
  }

  // Only the item owner or the group host can modify/remove this item
  if (item.userId !== user.id && group.hostUserId !== user.id) {
    throw new GroupOrderError(
      "FORBIDDEN",
      "You can only modify or remove your own items in this group order.",
      403,
    );
  }

  if (quantity <= 0) {
    await prisma.groupOrderItem.delete({ where: { id: item.id } });
  } else {
    await prisma.groupOrderItem.update({
      where: { id: item.id },
      data: { quantity: Math.min(20, quantity) },
    });
  }

  return getOrJoinGroupOrder(user, code);
}

function groupItemsByRestaurant(items: PopulatedGroupOrder["items"]) {
  const map = new Map<
    string,
    {
      restaurant: PopulatedGroupOrder["items"][number]["dish"]["restaurant"];
      items: PopulatedGroupOrder["items"];
    }
  >();
  for (const item of items) {
    const rid = item.dish.restaurantId;
    const existing = map.get(rid);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(rid, { restaurant: item.dish.restaurant, items: [item] });
    }
  }
  return Array.from(map.values());
}

export async function previewGroupOrder(hostUser: User, code: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: GROUP_INCLUDE,
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.hostUserId !== hostUser.id) {
    throw new GroupOrderError(
      "FORBIDDEN",
      "Only the group host can preview and place this order.",
      403,
    );
  }
  if (group.status !== "OPEN" || group.expiresAt <= new Date()) {
    throw new GroupOrderError(
      "GROUP_CLOSED",
      "Group order cannot be checked out.",
      400,
    );
  }
  if (group.items.length === 0) {
    throw new GroupOrderError("CART_EMPTY", "Group cart is empty.", 400);
  }

  const kitchenGroups = groupItemsByRestaurant(group.items);
  for (const { restaurant, items } of kitchenGroups) {
    if (restaurant.isSuspended) {
      throw new GroupOrderError(
        "RESTAURANT_CLOSED",
        `"${sanitizeDescription(restaurant.name)}" is currently suspended.`,
        409,
      );
    }
    const openCheck = validateRestaurantOpen(restaurant);
    if (!openCheck.allowed) {
      throw new GroupOrderError(
        "RESTAURANT_CLOSED",
        openCheck.reason ?? "Restaurant is closed",
        400,
      );
    }
    for (const item of items) {
      if (!item.dish.isAvailable) {
        throw new GroupOrderError(
          "DISH_UNAVAILABLE",
          `${item.dish.name} is no longer available.`,
          400,
        );
      }
      const policy = validateDishForUser(item.dish, {
        diet: item.participant.diet as Diet,
        allergens: item.participant.allergens,
      });
      if (!policy.allowed) {
        throw new GroupOrderError(
          policy.code ?? "POLICY_BLOCKED",
          `${item.dish.name} violates ${item.participant.displayName}'s profile: ${policy.reason}`,
          400,
        );
      }
    }
  }

  const summary = serializeGroupOrder(group, hostUser.id);
  const cartHash = computeCartHash({
    userId: hostUser.id,
    restaurantId: canonicalRestaurantHashKey(
      kitchenGroups.map((g) => g.restaurant.id),
    ),
    totalAmount: summary.grandTotalInr,
    items: group.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions,
    })),
  });

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: hostUser.id,
      cartHash,
      totalAmount: summary.grandTotalInr,
      expiresAt: new Date(Date.now() + CONFIRMATION_TTL_MS),
    },
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt.toISOString(),
    cartHash,
    summary,
  };
}

export async function placeGroupOrder(
  hostUser: User,
  code: string,
  confirmationId: string,
) {
  if (!confirmationId) {
    throw new GroupOrderError(
      "CONFIRMATION_REQUIRED",
      "Confirmation ID is required.",
      400,
    );
  }

  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: GROUP_INCLUDE,
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.hostUserId !== hostUser.id) {
    throw new GroupOrderError(
      "FORBIDDEN",
      "Only the group host can place this order.",
      403,
    );
  }
  if (group.status !== "OPEN") {
    throw new GroupOrderError(
      "GROUP_CLOSED",
      "Group order has already been placed or closed.",
      400,
    );
  }
  if (group.items.length === 0) {
    throw new GroupOrderError("CART_EMPTY", "Group cart is empty.", 400);
  }

  const kitchenGroups = groupItemsByRestaurant(group.items);
  for (const { restaurant, items } of kitchenGroups) {
    if (restaurant.isSuspended) {
      throw new GroupOrderError(
        "RESTAURANT_CLOSED",
        `"${sanitizeDescription(restaurant.name)}" is currently suspended.`,
        409,
      );
    }
    const openCheck = validateRestaurantOpen(restaurant);
    if (!openCheck.allowed) {
      throw new GroupOrderError(
        "RESTAURANT_CLOSED",
        openCheck.reason ?? "Restaurant is closed",
        400,
      );
    }
    for (const item of items) {
      if (!item.dish.isAvailable) {
        throw new GroupOrderError(
          "DISH_UNAVAILABLE",
          `${item.dish.name} is no longer available.`,
          400,
        );
      }
      const policy = validateDishForUser(item.dish, {
        diet: item.participant.diet as Diet,
        allergens: item.participant.allergens,
      });
      if (!policy.allowed) {
        throw new GroupOrderError(
          policy.code ?? "POLICY_BLOCKED",
          `${item.dish.name} violates ${item.participant.displayName}'s profile.`,
          400,
        );
      }
    }
  }

  const summary = serializeGroupOrder(group, hostUser.id);
  const recomputedHash = computeCartHash({
    userId: hostUser.id,
    restaurantId: canonicalRestaurantHashKey(
      kitchenGroups.map((g) => g.restaurant.id),
    ),
    totalAmount: summary.grandTotalInr,
    items: group.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions,
    })),
  });

  const placedOrders = await prisma.$transaction(async (tx) => {
    const conf = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });
    if (!conf || conf.userId !== hostUser.id) {
      throw new GroupOrderError("CONFIRMATION_INVALID", "Invalid confirmation ID.", 400);
    }
    if (conf.used) {
      throw new GroupOrderError("CONFIRMATION_REUSED", "Confirmation ID already used.", 409);
    }
    if (conf.expiresAt <= new Date()) {
      throw new GroupOrderError(
        "CONFIRMATION_EXPIRED",
        "Confirmation ID expired. Preview again.",
        400,
      );
    }
    if (conf.cartHash !== recomputedHash) {
      throw new GroupOrderError(
        "CART_HASH_MISMATCH",
        "Group cart changed after preview. Please preview again.",
        409,
      );
    }

    const locked = await tx.orderConfirmation.updateMany({
      where: { id: confirmationId, used: false },
      data: { used: true },
    });
    if (locked.count !== 1) {
      throw new GroupOrderError(
        "CONFIRMATION_REUSED",
        "Confirmation ID already consumed.",
        409,
      );
    }

    const created = [];
    for (const { restaurant, items } of kitchenGroups) {
      const kSubtotal = items.reduce(
        (sum, i) => sum + i.dish.price * i.quantity,
        0,
      );
      const kTotals = computeSingleKitchenInrTotals(kSubtotal);
      const kTaxes = kTotals.taxAmount;
      const kTotal = kTotals.totalAmount;

      const travelMins = estimateTravelMinutes(
        { lat: hostUser.lat, lng: hostUser.lng },
        { lat: restaurant.lat, lng: restaurant.lng },
      );
      const maxPrep = Math.max(...items.map((i) => i.dish.prepMinutes));
      const etaMinutes = maxPrep + travelMins;

      const order = await tx.order.create({
        data: {
          userId: hostUser.id,
          restaurantId: restaurant.id,
          status: "PLACED",
          totalAmount: kTotal,
          deliveryAddress: `${restaurant.city} · Group Order (${group.code})`,
          etaMinutes,
          items: items.map((i) => ({
            dishId: i.dishId,
            name: sanitizeDescription(i.dish.name),
            unitPrice: i.dish.price,
            price: i.dish.price,
            quantity: i.quantity,
            lineTotal: i.dish.price * i.quantity,
            participantName: i.participant.displayName,
            specialInstructions: i.specialInstructions,
          })) as unknown as Prisma.InputJsonValue,
        },
      });

      await createNotificationIdempotent(
        {
          userId: hostUser.id,
          type: "ORDER_PLACED",
          title: `Group Order Placed at ${sanitizeDescription(restaurant.name)}`,
          message: `Group ${group.code} order of ₹${kTotal} placed. ETA ${etaMinutes} min.`,
          orderId: order.id,
          eventKey: `order:${order.id}:PLACED`,
        },
        tx,
      );

      created.push(order);
    }

    await tx.groupOrder.update({
      where: { id: group.id },
      data: {
        status: "PLACED",
        placedOrderId: created[0]!.id,
        restaurantId: created[0]!.restaurantId,
      },
    });

    return created;
  });

  return {
    order: placedOrders[0]!,
    orders: placedOrders,
    summary,
  };
}

function serializeGroupOrder(group: PopulatedGroupOrder, viewerUserId: string) {
  const kitchenGroups = groupItemsByRestaurant(group.items);

  // Per-restaurant delivery split tracking (equal split among participants who ordered from that kitchen)
  const participantDeliveryShare = new Map<string, number>();

  const restaurants = kitchenGroups.map(({ restaurant, items }) => {
    const rSubtotal = items.reduce((s, i) => s + i.dish.price * i.quantity, 0);
    const rTotals = computeSingleKitchenInrTotals(rSubtotal);
    const rTaxes = rTotals.taxAmount;
    const rDelivery = rTotals.deliveryFee || DELIVERY_FEE_PER_KITCHEN_INR;

    const uniqueUserIds = Array.from(new Set(items.map((i) => i.userId)));
    const splitEach = rDelivery / Math.max(1, uniqueUserIds.length);
    for (const uid of uniqueUserIds) {
      participantDeliveryShare.set(
        uid,
        (participantDeliveryShare.get(uid) ?? 0) + splitEach,
      );
    }

    const safeName = sanitizeDescription(restaurant.name);
    return {
      id: restaurant.id,
      name: safeName,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      subtotalInr: rSubtotal,
      taxesInr: rTaxes,
      deliveryFeeInr: rDelivery,
      totalInr: rSubtotal + rTaxes + rDelivery,
      itemCount: items.reduce((s, i) => s + i.quantity, 0),
      items: items.map((i) => ({
        id: i.id,
        userId: i.userId,
        canEdit: i.userId === viewerUserId || group.hostUserId === viewerUserId,
        participantName: i.participant.displayName,
        restaurantId: restaurant.id,
        restaurantName: safeName,
        dishId: i.dishId,
        dishName: sanitizeDescription(i.dish.name),
        price: i.dish.price,
        vegType: i.dish.vegType,
        quantity: i.quantity,
        lineTotalInr: i.dish.price * i.quantity,
        specialInstructions: i.specialInstructions,
      })),
    };
  });

  const subtotalInr = restaurants.reduce((s, r) => s + r.subtotalInr, 0);
  const taxesInr = restaurants.reduce((s, r) => s + r.taxesInr, 0);
  const deliveryFeeInr = restaurants.reduce((s, r) => s + r.deliveryFeeInr, 0);
  const grandTotalInr = subtotalInr + taxesInr + deliveryFeeInr;

  const participants = group.participants.map((p) => {
    const pItems = group.items.filter((i) => i.userId === p.userId);
    const pSubtotal = pItems.reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
    const pTaxes = Math.round(pSubtotal * TAX_RATE);
    const pDelivery = Math.round(participantDeliveryShare.get(p.userId) ?? 0);
    return {
      participantId: p.id,
      userId: p.userId,
      displayName: p.displayName,
      diet: p.diet,
      allergens: p.allergens,
      isHost: p.userId === group.hostUserId,
      subtotalInr: pSubtotal,
      taxesInr: pTaxes,
      deliveryShareInr: pDelivery,
      totalShareInr: pSubtotal + pTaxes + pDelivery,
      itemCount: pItems.reduce((s, i) => s + i.quantity, 0),
    };
  });

  const allItems = restaurants.flatMap((r) => r.items);

  return {
    id: group.id,
    code: group.code,
    sharePath: `/group/${group.code}`,
    hostUserId: group.hostUserId,
    isHost: group.hostUserId === viewerUserId,
    status: group.status,
    placedOrderId: group.placedOrderId,
    expiresAt: group.expiresAt.toISOString(),
    restaurant: group.restaurant
      ? {
          id: group.restaurant.id,
          name: sanitizeDescription(group.restaurant.name),
          city: group.restaurant.city,
          cuisine: group.restaurant.cuisine,
          isOpen: group.restaurant.isOpen,
        }
      : null,
    restaurants,
    isMultiRestaurant: restaurants.length > 1,
    participants,
    items: allItems,
    subtotalInr,
    taxesInr,
    deliveryFeeInr,
    grandTotalInr,
  };
}
