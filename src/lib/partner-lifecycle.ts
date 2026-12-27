export type PartnerOrderStatus =
  | "PLACED"
  | "CONFIRMED"
  | "ACCEPTED"
  | "PREPARING"
  | "READY_FOR_PICKUP"
  | "OUT_FOR_DELIVERY"
  | "HANDED_TO_RIDER"
  | "DELIVERED"
  | "CANCELLED";

const ALLOWED_PARTNER_TRANSITIONS: Record<
  PartnerOrderStatus,
  PartnerOrderStatus[]
> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_PICKUP: ["HANDED_TO_RIDER"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  HANDED_TO_RIDER: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransitionPartnerOrder(
  from: PartnerOrderStatus,
  to: PartnerOrderStatus,
): boolean {
  return ALLOWED_PARTNER_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Normalizes legacy customer/MCP statuses (`CONFIRMED`, `OUT_FOR_DELIVERY`)
 * to canonical partner lifecycle labels for unified dashboard & analytics views.
 */
export function normalizeToPartnerLifecycleLabel(
  status: PartnerOrderStatus,
): Exclude<PartnerOrderStatus, "CONFIRMED" | "OUT_FOR_DELIVERY"> {
  if (status === "CONFIRMED") return "ACCEPTED";
  if (status === "OUT_FOR_DELIVERY") return "HANDED_TO_RIDER";
  return status;
}

/**
 * Ensures partner-managed orders are NEVER overwritten by the customer time-based simulator,
 * and uses a consistent authoritative clock with non-negative elapsed clamping.
 */
export function computeEffectiveOrderStatus(
  createdAt: Date,
  persistedStatus: PartnerOrderStatus,
  partnerManaged: boolean,
  authoritativeNow: Date = new Date(),
): PartnerOrderStatus {
  if (
    partnerManaged ||
    persistedStatus === "DELIVERED" ||
    persistedStatus === "CANCELLED" ||
    persistedStatus === "ACCEPTED" ||
    persistedStatus === "READY_FOR_PICKUP" ||
    persistedStatus === "HANDED_TO_RIDER"
  ) {
    return persistedStatus;
  }

  const elapsedMinutes = Math.max(
    0,
    (authoritativeNow.getTime() - createdAt.getTime()) / 60000,
  );
  if (elapsedMinutes < 1) return "PLACED";
  if (elapsedMinutes < 3) return "CONFIRMED";
  if (elapsedMinutes < 8) return "PREPARING";
  if (elapsedMinutes < 15) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}
