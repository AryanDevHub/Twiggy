/**
 * Single authoritative integer-paise pricing engine shared across:
 * - Individual & Multi-Restaurant Carts (`src/lib/commerce.ts`)
 * - Open Multi-Restaurant Group Orders (`src/lib/group-orders.ts`)
 * - Bounded Meal-Combination Optimizer (`src/lib/agent/planner.ts`)
 * - Preview & Checkout Reconciliation
 */

export const GST_RATE_BPS = 500; // 5.00% GST
export const DELIVERY_FEE_PER_KITCHEN_INR = 30;
export const DELIVERY_FEE_PER_KITCHEN_PAISE = DELIVERY_FEE_PER_KITCHEN_INR * 100;

export function inrToPaise(inr: number): number {
  return Math.round(inr * 100);
}

export function paiseToInrRounded(paise: number): number {
  return Math.round(paise / 100);
}

export function paiseToInrExact(paise: number): number {
  return Math.round(paise) / 100;
}

export interface PricedLineItem {
  restaurantId: string;
  basePriceInr: number;
  extraPricePaise?: number;
  quantity: number;
}

export interface KitchenPriceBreakdown {
  restaurantId: string;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  // Whole-INR projections matching legacy `Order.totalAmount` column
  subtotalInr: number;
  taxInr: number;
  deliveryFeeInr: number;
  totalInr: number;
}

export interface UnifiedPriceBreakdown {
  kitchens: KitchenPriceBreakdown[];
  uniqueRestaurantCount: number;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  cutleryFeePaise: number;
  discountPaise: number;
  totalPayablePaise: number;
  walletAppliedPaise: number;
  netDueAfterWalletPaise: number;
  // INR convenience fields
  subtotalInr: number;
  taxInr: number;
  deliveryFeeInr: number;
  platformFeeInr: number;
  cutleryFeeInr: number;
  discountInr: number;
  totalPayableInr: number;
  walletAppliedInr: number;
  netDueAfterWalletInr: number;
}

/**
 * Computes exact 5% GST in integer paise using basis-point math.
 */
export function computeGstPaise(subtotalPaise: number): number {
  if (subtotalPaise <= 0) return 0;
  return Math.round((subtotalPaise * GST_RATE_BPS) / 10000);
}

/**
 * Computes authoritative totals across 0, 1, or N restaurant kitchens using integer paise.
 * Keeps `walletAppliedPaise` strictly separate from `totalPayablePaise`.
 */
export function computeUnifiedTotals(
  items: PricedLineItem[],
  opts?: {
    discountPaise?: number;
    platformFeePaise?: number;
    cutleryFeePaise?: number;
    walletBalancePaise?: number;
    applyWallet?: boolean;
  },
): UnifiedPriceBreakdown {
  if (items.length === 0) {
    return {
      kitchens: [],
      uniqueRestaurantCount: 0,
      subtotalPaise: 0,
      taxPaise: 0,
      deliveryFeePaise: 0,
      platformFeePaise: 0,
      cutleryFeePaise: 0,
      discountPaise: 0,
      totalPayablePaise: 0,
      walletAppliedPaise: 0,
      netDueAfterWalletPaise: 0,
      subtotalInr: 0,
      taxInr: 0,
      deliveryFeeInr: 0,
      platformFeeInr: 0,
      cutleryFeeInr: 0,
      discountInr: 0,
      totalPayableInr: 0,
      walletAppliedInr: 0,
      netDueAfterWalletInr: 0,
    };
  }

  const byKitchen = new Map<string, number>();
  for (const item of items) {
    const qty = Math.max(0, Math.round(item.quantity));
    if (qty === 0) continue;
    const unitPaise = Math.max(0, inrToPaise(item.basePriceInr) + Math.round(item.extraPricePaise ?? 0));
    byKitchen.set(item.restaurantId, (byKitchen.get(item.restaurantId) ?? 0) + unitPaise * qty);
  }

  const kitchens: KitchenPriceBreakdown[] = [];
  for (const [restaurantId, subtotalPaise] of byKitchen.entries()) {
    const taxPaise = computeGstPaise(subtotalPaise);
    const deliveryFeePaise = DELIVERY_FEE_PER_KITCHEN_PAISE;
    const totalPaise = subtotalPaise + taxPaise + deliveryFeePaise;
    const subtotalInr = paiseToInrRounded(subtotalPaise);
    const taxInr = paiseToInrRounded(taxPaise);
    const deliveryFeeInr = paiseToInrRounded(deliveryFeePaise);
    kitchens.push({
      restaurantId,
      subtotalPaise,
      taxPaise,
      deliveryFeePaise,
      totalPaise,
      subtotalInr,
      taxInr,
      deliveryFeeInr,
      totalInr: subtotalInr + taxInr + deliveryFeeInr,
    });
  }

  const subtotalPaise = kitchens.reduce((s, k) => s + k.subtotalPaise, 0);
  const taxPaise = kitchens.reduce((s, k) => s + k.taxPaise, 0);
  const deliveryFeePaise = kitchens.reduce((s, k) => s + k.deliveryFeePaise, 0);
  const platformFeePaise = Math.max(0, Math.round(opts?.platformFeePaise ?? 0));
  const cutleryFeePaise = Math.max(0, Math.round(opts?.cutleryFeePaise ?? 0));
  const rawDiscountPaise = Math.max(0, Math.round(opts?.discountPaise ?? 0));
  const discountPaise = Math.min(rawDiscountPaise, subtotalPaise);

  const totalPayablePaise = Math.max(
    0,
    subtotalPaise + taxPaise + deliveryFeePaise + platformFeePaise + cutleryFeePaise - discountPaise,
  );

  const walletAvail = Math.max(0, Math.round(opts?.walletBalancePaise ?? 0));
  const walletAppliedPaise = opts?.applyWallet
    ? Math.min(walletAvail, totalPayablePaise)
    : 0;
  const netDueAfterWalletPaise = Math.max(0, totalPayablePaise - walletAppliedPaise);

  return {
    kitchens,
    uniqueRestaurantCount: kitchens.length,
    subtotalPaise,
    taxPaise,
    deliveryFeePaise,
    platformFeePaise,
    cutleryFeePaise,
    discountPaise,
    totalPayablePaise,
    walletAppliedPaise,
    netDueAfterWalletPaise,
    subtotalInr: kitchens.reduce((s, k) => s + k.subtotalInr, 0),
    taxInr: kitchens.reduce((s, k) => s + k.taxInr, 0),
    deliveryFeeInr: kitchens.reduce((s, k) => s + k.deliveryFeeInr, 0),
    platformFeeInr: paiseToInrRounded(platformFeePaise),
    cutleryFeeInr: paiseToInrRounded(cutleryFeePaise),
    discountInr: paiseToInrRounded(discountPaise),
    totalPayableInr: kitchens.reduce((s, k) => s + k.totalInr, 0) +
      paiseToInrRounded(platformFeePaise) +
      paiseToInrRounded(cutleryFeePaise) -
      paiseToInrRounded(discountPaise),
    walletAppliedInr: paiseToInrExact(walletAppliedPaise),
    netDueAfterWalletInr: paiseToInrExact(netDueAfterWalletPaise),
  };
}

/**
 * Computes unit price in INR rounded consistently for single-dish display.
 */
export function computeSingleKitchenInrTotals(subtotalInr: number) {
  if (subtotalInr <= 0) {
    return {
      subtotal: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 0,
    };
  }
  const unified = computeUnifiedTotals([
    { restaurantId: "single", basePriceInr: subtotalInr, quantity: 1 },
  ]);
  return {
    subtotal: unified.subtotalInr,
    taxAmount: unified.taxInr,
    deliveryFee: unified.deliveryFeeInr,
    totalAmount: unified.totalPayableInr,
  };
}
