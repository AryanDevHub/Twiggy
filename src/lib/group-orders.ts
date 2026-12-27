import crypto from "node:crypto";
import type { Diet, Prisma, User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  computeCartHash,
  validateDishForUser,
  validateRestaurantOpen,
} from "@/lib/policy";

export class GroupOrderError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
import { estimateTravelMinutes } from "@/lib/city-coords";

const GROUP_ORDER_TTL_MS = 2 * 60 * 60 * 1000;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export function generateGroupCode(): string {
  return `GRP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function createGroupOrder(hostUser: User, restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });
  if (!restaurant) {
    throw new GroupOrderError("RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found`, 404);
  }
  const openCheck = validateRestaurantOpen(restaurant);
  if (!openCheck.allowed) {
    throw new GroupOrderError("RESTAURANT_CLOSED", openCheck.reason ?? "Restaurant is closed", 400);
  }

  const code = generateGroupCode();
  const group = await prisma.groupOrder.create({
    data: {
      code,
      hostUserId: hostUser.id,
      restaurantId: restaurant.id,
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
    include: {
      restaurant: true,
      participants: true,
      items: { include: { dish: true, participant: true } },
    },
  });

  return serializeGroupOrder(group, hostUser.id);
}

export async function getOrJoinGroupOrder(user: User, code: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: {
      restaurant: true,
      participants: { orderBy: { joinedAt: "asc" } },
      items: { include: { dish: true, participant: true }, orderBy: { createdAt: "asc" } },
    },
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
      include: {
        restaurant: true,
        participants: { orderBy: { joinedAt: "asc" } },
        items: { include: { dish: true, participant: true }, orderBy: { createdAt: "asc" } },
      },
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
    include: { restaurant: true, participants: true },
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.status !== "OPEN" || group.expiresAt <= new Date()) {
    throw new GroupOrderError("GROUP_CLOSED", "This group order is no longer accepting items.", 400);
  }

  const openCheck = validateRestaurantOpen(group.restaurant);
  if (!openCheck.allowed) {
    throw new GroupOrderError("RESTAURANT_CLOSED", openCheck.reason ?? "Restaurant is closed", 400);
  }

  const dish = await prisma.dish.findUnique({ where: { id: input.dishId } });
  if (!dish || !dish.isAvailable) {
    throw new GroupOrderError("DISH_UNAVAILABLE", "Dish is not available.", 404);
  }
  if (dish.restaurantId !== group.restaurantId) {
    throw new GroupOrderError(
      "RESTAURANT_CONFLICT",
      `All items in this group order must be from ${group.restaurant.name}.`,
      409,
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
    throw new GroupOrderError("GROUP_CLOSED", "Group order is already locked or placed.", 400);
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

export async function previewGroupOrder(hostUser: User, code: string) {
  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: {
      restaurant: true,
      participants: true,
      items: { include: { dish: true, participant: true } },
    },
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.hostUserId !== hostUser.id) {
    throw new GroupOrderError("FORBIDDEN", "Only the group host can preview and place this order.", 403);
  }
  if (group.status !== "OPEN" || group.expiresAt <= new Date()) {
    throw new GroupOrderError("GROUP_CLOSED", "Group order cannot be checked out.", 400);
  }
  if (group.items.length === 0) {
    throw new GroupOrderError("CART_EMPTY", "Group cart is empty.", 400);
  }

  const openCheck = validateRestaurantOpen(group.restaurant);
  if (!openCheck.allowed) {
    throw new GroupOrderError("RESTAURANT_CLOSED", openCheck.reason ?? "Restaurant is closed", 400);
  }

  for (const item of group.items) {
    if (!item.dish.isAvailable) {
      throw new GroupOrderError("DISH_UNAVAILABLE", `${item.dish.name} is no longer available.`, 400);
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

  const summary = serializeGroupOrder(group, hostUser.id);
  const cartHash = computeCartHash({
    userId: hostUser.id,
    restaurantId: group.restaurantId,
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
    throw new GroupOrderError("CONFIRMATION_REQUIRED", "Confirmation ID is required.", 400);
  }

  const group = await prisma.groupOrder.findUnique({
    where: { code },
    include: {
      restaurant: true,
      participants: true,
      items: { include: { dish: true, participant: true } },
    },
  });
  if (!group) {
    throw new GroupOrderError("GROUP_NOT_FOUND", "Group order not found.", 404);
  }
  if (group.hostUserId !== hostUser.id) {
    throw new GroupOrderError("FORBIDDEN", "Only the group host can place this order.", 403);
  }
  if (group.status !== "OPEN") {
    throw new GroupOrderError("GROUP_CLOSED", "Group order has already been placed or closed.", 400);
  }
  if (group.items.length === 0) {
    throw new GroupOrderError("CART_EMPTY", "Group cart is empty.", 400);
  }

  const openCheck = validateRestaurantOpen(group.restaurant);
  if (!openCheck.allowed) {
    throw new GroupOrderError("RESTAURANT_CLOSED", openCheck.reason ?? "Restaurant is closed", 400);
  }

  for (const item of group.items) {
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

  const summary = serializeGroupOrder(group, hostUser.id);
  const recomputedHash = computeCartHash({
    userId: hostUser.id,
    restaurantId: group.restaurantId,
    totalAmount: summary.grandTotalInr,
    items: group.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions,
    })),
  });

  const travelMins = estimateTravelMinutes(
    { lat: hostUser.lat, lng: hostUser.lng },
    { lat: group.restaurant.lat, lng: group.restaurant.lng },
  );
  const maxPrep = Math.max(...group.items.map((i) => i.dish.prepMinutes));
  const etaMinutes = maxPrep + travelMins;

  const placedOrder = await prisma.$transaction(async (tx) => {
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
      throw new GroupOrderError("CONFIRMATION_EXPIRED", "Confirmation ID expired. Preview again.", 400);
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
      throw new GroupOrderError("CONFIRMATION_REUSED", "Confirmation ID already consumed.", 409);
    }

    const order = await tx.order.create({
      data: {
        userId: hostUser.id,
        restaurantId: group.restaurantId,
        status: "PLACED",
        totalAmount: summary.grandTotalInr,
        deliveryAddress: `${group.restaurant.city} · Group Order (${group.code})`,
        etaMinutes,
        items: group.items.map((i) => ({
          dishId: i.dishId,
          name: i.dish.name,
          price: i.dish.price,
          quantity: i.quantity,
          participantName: i.participant.displayName,
          specialInstructions: i.specialInstructions,
        })) as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.groupOrder.update({
      where: { id: group.id },
      data: { status: "PLACED", placedOrderId: order.id },
    });

    return order;
  });

  return { order: placedOrder, summary };
}

function serializeGroupOrder(
  group: {
    id: string;
    code: string;
    hostUserId: string;
    restaurantId: string;
    status: string;
    placedOrderId: string | null;
    expiresAt: Date;
    restaurant: { id: string; name: string; city: string; cuisine: string; isOpen: boolean };
    participants: Array<{
      id: string;
      userId: string;
      displayName: string;
      diet: string;
      allergens: string[];
    }>;
    items: Array<{
      id: string;
      userId: string;
      dishId: string;
      quantity: number;
      specialInstructions: string | null;
      dish: { id: string; name: string; price: number; vegType: string; jainFriendly: boolean };
      participant: { id: string; displayName: string; diet: string; allergens: string[] };
    }>;
  },
  viewerUserId: string,
) {
  const subtotalInr = group.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0,
  );
  const taxesInr = Math.round(subtotalInr * 0.05);
  const deliveryFeeInr = group.items.length > 0 ? 25 : 0;
  const grandTotalInr = subtotalInr + taxesInr + deliveryFeeInr;

  const breakdown = group.participants.map((p) => {
    const pItems = group.items.filter((i) => i.userId === p.userId);
    const pSubtotal = pItems.reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
    return {
      participantId: p.id,
      userId: p.userId,
      displayName: p.displayName,
      diet: p.diet,
      allergens: p.allergens,
      isHost: p.userId === group.hostUserId,
      subtotalInr: pSubtotal,
      itemCount: pItems.reduce((s, i) => s + i.quantity, 0),
    };
  });

  return {
    id: group.id,
    code: group.code,
    sharePath: `/group/${group.code}`,
    hostUserId: group.hostUserId,
    isHost: group.hostUserId === viewerUserId,
    status: group.status,
    placedOrderId: group.placedOrderId,
    expiresAt: group.expiresAt.toISOString(),
    restaurant: group.restaurant,
    participants: breakdown,
    items: group.items.map((i) => ({
      id: i.id,
      userId: i.userId,
      canEdit: i.userId === viewerUserId || group.hostUserId === viewerUserId,
      participantName: i.participant.displayName,
      dishId: i.dishId,
      dishName: i.dish.name,
      price: i.dish.price,
      vegType: i.dish.vegType,
      quantity: i.quantity,
      lineTotalInr: i.dish.price * i.quantity,
      specialInstructions: i.specialInstructions,
    })),
    subtotalInr,
    taxesInr,
    deliveryFeeInr,
    grandTotalInr,
  };
}
