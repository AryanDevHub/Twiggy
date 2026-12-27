import type { CartItemView, CartRestaurantGroup, CartState } from "@/types/twiggy";

const TAX_RATE = 0.05;
const FLAT_DELIVERY_FEE = 30;

/**
 * Pure client-side optimistic recalculation supporting single- and
 * multi-restaurant food carts identically to server `viewCart()`.
 */
export function recalculateCartOptimistic(
  prevCart: CartState,
  nextItems: CartItemView[],
): CartState {
  if (nextItems.length === 0) {
    return {
      ...prevCart,
      restaurant: null,
      restaurants: [],
      isMultiRestaurant: false,
      items: [],
      subtotal: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 0,
      estimatedEtaMinutes: null,
      budget: {
        userBudget: prevCart.budget.userBudget,
        withinBudget: true,
        delta: prevCart.budget.userBudget,
      },
    };
  }

  const prevGroups = new Map<string, CartRestaurantGroup>();
  for (const g of prevCart.restaurants ?? []) {
    prevGroups.set(g.id, g);
  }

  const grouped = new Map<string, CartItemView[]>();
  for (const item of nextItems) {
    const rid = item.restaurantId ?? prevCart.restaurant?.id ?? "unknown";
    const list = grouped.get(rid) ?? [];
    list.push(item);
    grouped.set(rid, list);
  }

  const restaurants: CartRestaurantGroup[] = [];
  for (const [rid, items] of grouped.entries()) {
    const prev = prevGroups.get(rid);
    const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
    const taxAmount = Math.round(subtotal * TAX_RATE);
    const deliveryFee = FLAT_DELIVERY_FEE;
    restaurants.push({
      id: rid,
      name:
        prev?.name ??
        items[0]?.restaurantName ??
        prevCart.restaurant?.name ??
        "Kitchen",
      city: prev?.city ?? prevCart.restaurant?.city ?? "",
      cuisine: prev?.cuisine ?? prevCart.restaurant?.cuisine ?? "",
      isOpen: prev?.isOpen ?? prevCart.restaurant?.isOpen ?? true,
      openHours: prev?.openHours ?? prevCart.restaurant?.openHours ?? "",
      subtotal,
      taxAmount,
      deliveryFee,
      totalAmount: subtotal + taxAmount + deliveryFee,
      estimatedEtaMinutes:
        prev?.estimatedEtaMinutes ?? prevCart.estimatedEtaMinutes ?? 28,
      items,
    });
  }

  const subtotal = restaurants.reduce((s, r) => s + r.subtotal, 0);
  const taxAmount = restaurants.reduce((s, r) => s + r.taxAmount, 0);
  const deliveryFee = restaurants.reduce((s, r) => s + r.deliveryFee, 0);
  const totalAmount = subtotal + taxAmount + deliveryFee;
  const primary = restaurants[0]!;

  return {
    ...prevCart,
    restaurant: {
      id: primary.id,
      name: primary.name,
      city: primary.city,
      cuisine: primary.cuisine,
      isOpen: primary.isOpen,
      openHours: primary.openHours,
    },
    restaurants,
    isMultiRestaurant: restaurants.length > 1,
    items: nextItems,
    subtotal,
    taxAmount,
    deliveryFee,
    totalAmount,
    estimatedEtaMinutes: Math.max(
      ...restaurants.map((r) => r.estimatedEtaMinutes),
    ),
    budget: {
      userBudget: prevCart.budget.userBudget,
      withinBudget: totalAmount <= prevCart.budget.userBudget,
      delta: prevCart.budget.userBudget - totalAmount,
    },
  };
}
