export type FinancialAdjustmentKind =
  | "REFUND"
  | "COMMISSION_REVERSAL"
  | "PLATFORM_ADJUSTMENT"
  | "PENALTY"
  | "GOODWILL_CREDIT";

export interface AdjustmentAccountingRule {
  description: string;
  /** Sign multiplier on restaurant net payable (+1 credits restaurant, -1 debits restaurant). */
  netPayableSign: 1 | -1;
  /** Sign multiplier on platform commission (+1 increases commission, -1 reverses commission). */
  commissionSign: 1 | -1 | 0;
  /** Sign multiplier on tax liability (-1 reverses pass-through tax on refund). */
  taxSign: -1 | 0;
}

/**
 * Explicit accounting rules for every append-only FinancialAdjustmentType.
 * Historical OrderFinancialSnapshot rows are NEVER mutated; adjustments append signed entries.
 */
export const ADJUSTMENT_ACCOUNTING_RULES: Record<
  FinancialAdjustmentKind,
  AdjustmentAccountingRule
> = {
  REFUND: {
    description: "Customer refund debited from restaurant net payable; reverses proportional tax.",
    netPayableSign: -1,
    commissionSign: 0,
    taxSign: -1,
  },
  COMMISSION_REVERSAL: {
    description: "Platform commission returned to restaurant on cancelled/refunded order.",
    netPayableSign: 1,
    commissionSign: -1,
    taxSign: 0,
  },
  PLATFORM_ADJUSTMENT: {
    description: "Platform-funded promotional credit or reconciliation adjustment.",
    netPayableSign: 1,
    commissionSign: 0,
    taxSign: 0,
  },
  PENALTY: {
    description: "SLA / rejection penalty debited from restaurant net payable.",
    netPayableSign: -1,
    commissionSign: 0,
    taxSign: 0,
  },
  GOODWILL_CREDIT: {
    description: "Goodwill credit issued to restaurant.",
    netPayableSign: 1,
    commissionSign: 0,
    taxSign: 0,
  },
};

export function toBigIntPaise(value: number | bigint | undefined): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value !== "number" || !Number.isFinite(value)) return 0n;
  return BigInt(Math.round(value));
}

export interface OrderFinancialInput {
  grossFoodPaise: number | bigint;
  restaurantDiscountPaise?: number | bigint;
  platformDiscountPaise?: number | bigint;
  taxPaise?: number | bigint;
  commissionBps: number;
}

export interface ComputedOrderFinancialSnapshot {
  grossFoodPaise: bigint;
  restaurantDiscountPaise: bigint;
  platformDiscountPaise: bigint;
  taxPaise: bigint;
  commissionBps: number;
  commissionPaise: bigint;
  netPayablePaise: bigint;
}

/**
 * Computes an immutable order-time financial snapshot in integer paise (BigInt).
 * Platform-funded discounts NEVER reduce restaurant net earnings.
 * Formula:
 *   commissionBase = max(0, grossFood - min(grossFood, restaurantDiscount))
 *   commission     = roundHalfUp(commissionBase * commissionBps / 10000)
 *   netPayable     = commissionBase - commission
 */
export function computeOrderFinancialSnapshot(
  input: OrderFinancialInput,
): ComputedOrderFinancialSnapshot {
  const rawGross = toBigIntPaise(input.grossFoodPaise);
  const grossFoodPaise = rawGross > 0n ? rawGross : 0n;

  const rawRestDisc = toBigIntPaise(input.restaurantDiscountPaise);
  const clampedRestDisc = rawRestDisc > 0n ? rawRestDisc : 0n;
  const restaurantDiscountPaise =
    clampedRestDisc > grossFoodPaise ? grossFoodPaise : clampedRestDisc;

  const rawPlatDisc = toBigIntPaise(input.platformDiscountPaise);
  const platformDiscountPaise = rawPlatDisc > 0n ? rawPlatDisc : 0n;

  const rawTax = toBigIntPaise(input.taxPaise);
  const taxPaise = rawTax > 0n ? rawTax : 0n;

  const commissionBps = Math.min(5000, Math.max(0, Math.round(input.commissionBps)));
  const commissionBasePaise = grossFoodPaise - restaurantDiscountPaise;
  const commissionPaise =
    (commissionBasePaise * BigInt(commissionBps) + 5000n) / 10000n;
  const netPayablePaise = commissionBasePaise - commissionPaise;

  return {
    grossFoodPaise,
    restaurantDiscountPaise,
    platformDiscountPaise,
    taxPaise,
    commissionBps,
    commissionPaise,
    netPayablePaise,
  };
}

export function buildFinancialAdjustmentEntry(input: {
  type: FinancialAdjustmentKind;
  magnitudePaise: number | bigint;
  commissionMagnitudePaise?: number | bigint;
  taxMagnitudePaise?: number | bigint;
}) {
  const rule = ADJUSTMENT_ACCOUNTING_RULES[input.type];
  const rawMag = toBigIntPaise(input.magnitudePaise);
  const mag = rawMag > 0n ? rawMag : 0n;
  const rawComm = toBigIntPaise(input.commissionMagnitudePaise);
  const commMag = rawComm > 0n ? rawComm : 0n;
  const rawTax = toBigIntPaise(input.taxMagnitudePaise);
  const taxMag = rawTax > 0n ? rawTax : 0n;

  return {
    amountPaise: BigInt(rule.netPayableSign) * mag,
    commissionDelta: BigInt(rule.commissionSign) * commMag,
    taxDelta: BigInt(rule.taxSign) * taxMag,
  };
}

export interface LedgerSnapshotRow {
  id?: string;
  settlementId?: string | null;
  grossFoodPaise: number | bigint;
  restaurantDiscountPaise: number | bigint;
  platformDiscountPaise: number | bigint;
  taxPaise: number | bigint;
  commissionPaise: number | bigint;
  netPayablePaise: number | bigint;
}

export interface LedgerAdjustmentRow {
  id?: string;
  settlementId?: string | null;
  type: FinancialAdjustmentKind;
  amountPaise: number | bigint;
  commissionDelta: number | bigint;
  taxDelta: number | bigint;
}

export interface LedgerSettlementRow {
  netPayoutPaise: number | bigint;
  status: "PENDING" | "PAID";
}

/**
 * Aggregates partner earnings truthfully from immutable snapshots + append-only adjustments + settlements.
 */
export function summarizePartnerLedger(
  snapshots: LedgerSnapshotRow[],
  adjustments: LedgerAdjustmentRow[],
  settlements: LedgerSettlementRow[],
) {
  let grossFoodSalesPaise = 0n;
  let restaurantDiscountsPaise = 0n;
  let platformDiscountsPaise = 0n;
  let taxLiabilityPaise = 0n;
  let baseCommissionPaise = 0n;
  let baseNetPayablePaise = 0n;

  for (const s of snapshots) {
    grossFoodSalesPaise += toBigIntPaise(s.grossFoodPaise);
    restaurantDiscountsPaise += toBigIntPaise(s.restaurantDiscountPaise);
    platformDiscountsPaise += toBigIntPaise(s.platformDiscountPaise);
    taxLiabilityPaise += toBigIntPaise(s.taxPaise);
    baseCommissionPaise += toBigIntPaise(s.commissionPaise);
    baseNetPayablePaise += toBigIntPaise(s.netPayablePaise);
  }

  let refundsPaise = 0n;
  let penaltiesPaise = 0n;
  let goodwillCreditsPaise = 0n;
  let adjustmentsNetPaise = 0n;
  let commissionDeltaPaise = 0n;
  let taxDeltaPaise = 0n;

  for (const a of adjustments) {
    const amt = toBigIntPaise(a.amountPaise);
    const absAmt = amt < 0n ? -amt : amt;
    if (a.type === "REFUND") {
      refundsPaise += absAmt;
    } else if (a.type === "PENALTY") {
      penaltiesPaise += absAmt;
    } else if (a.type === "GOODWILL_CREDIT") {
      goodwillCreditsPaise += absAmt;
    }
    adjustmentsNetPaise += amt;
    commissionDeltaPaise += toBigIntPaise(a.commissionDelta);
    taxDeltaPaise += toBigIntPaise(a.taxDelta);
  }

  const netRestaurantEarningsPaise = baseNetPayablePaise + adjustmentsNetPaise;
  const paidSettlementsPaise = settlements
    .filter((st) => st.status === "PAID")
    .reduce((sum, st) => sum + toBigIntPaise(st.netPayoutPaise), 0n);
  const pendingSettlementPaise =
    netRestaurantEarningsPaise - paidSettlementsPaise;

  const rawTaxTotal = taxLiabilityPaise + taxDeltaPaise;
  const rawCommTotal = baseCommissionPaise + commissionDeltaPaise;

  return {
    grossFoodSalesPaise,
    restaurantDiscountsPaise,
    platformDiscountsPaise,
    taxLiabilityPaise: rawTaxTotal > 0n ? rawTaxTotal : 0n,
    platformCommissionPaise: rawCommTotal > 0n ? rawCommTotal : 0n,
    refundsPaise,
    penaltiesPaise,
    goodwillCreditsPaise,
    adjustmentsNetPaise,
    baseNetPayablePaise,
    netRestaurantEarningsPaise,
    paidSettlementsPaise,
    pendingSettlementPaise,
  };
}

/**
 * Selects only unallocated (settlementId == null) snapshots and adjustments
 * so concurrent settlement runs cannot double-allocate the same ledger entries.
 */
export function buildSettlementAllocationPlan(
  snapshots: Array<LedgerSnapshotRow & { id: string }>,
  adjustments: Array<LedgerAdjustmentRow & { id: string }>,
) {
  const unallocatedSnapshots = snapshots.filter((s) => !s.settlementId);
  const unallocatedAdjustments = adjustments.filter((a) => !a.settlementId);

  const summary = summarizePartnerLedger(
    unallocatedSnapshots,
    unallocatedAdjustments,
    [],
  );

  return {
    snapshotIds: unallocatedSnapshots.map((s) => s.id),
    adjustmentIds: unallocatedAdjustments.map((a) => a.id),
    grossPaise: summary.grossFoodSalesPaise,
    commissionPaise: summary.platformCommissionPaise,
    refundsPaise: summary.refundsPaise,
    adjustmentsPaise: summary.adjustmentsNetPaise,
    netPayoutPaise: summary.netRestaurantEarningsPaise,
  };
}

/**
 * Computes remaining refundable food, tax, and commission bounds for an order
 * so partial/multiple refunds or commission reversals can never exceed original amounts.
 */
export function computeRefundableBounds(
  snapshot: LedgerSnapshotRow,
  priorAdjustments: LedgerAdjustmentRow[],
) {
  const maxFoodRefundable =
    toBigIntPaise(snapshot.grossFoodPaise) -
    toBigIntPaise(snapshot.restaurantDiscountPaise);
  const maxTax = toBigIntPaise(snapshot.taxPaise);
  const maxCommission = toBigIntPaise(snapshot.commissionPaise);

  let refundedSoFar = 0n;
  let taxReversedSoFar = 0n;
  let commissionReversedSoFar = 0n;

  for (const adj of priorAdjustments) {
    if (adj.type === "REFUND") {
      const amt = toBigIntPaise(adj.amountPaise);
      refundedSoFar += amt < 0n ? -amt : amt;
      const taxD = toBigIntPaise(adj.taxDelta);
      taxReversedSoFar += taxD < 0n ? -taxD : taxD;
    } else if (adj.type === "COMMISSION_REVERSAL") {
      const commD = toBigIntPaise(adj.commissionDelta);
      commissionReversedSoFar += commD < 0n ? -commD : commD;
    }
  }

  const remainingRefundablePaise = maxFoodRefundable - refundedSoFar;
  const remainingTaxPaise = maxTax - taxReversedSoFar;
  const remainingCommissionPaise = maxCommission - commissionReversedSoFar;

  return {
    remainingRefundablePaise: remainingRefundablePaise > 0n ? remainingRefundablePaise : 0n,
    remainingTaxPaise: remainingTaxPaise > 0n ? remainingTaxPaise : 0n,
    remainingCommissionPaise: remainingCommissionPaise > 0n ? remainingCommissionPaise : 0n,
  };
}

/**
 * Validates that a REFUND or COMMISSION_REVERSAL does not exceed remaining order bounds.
 */
export function validateAdjustmentWithinBounds(
  input: {
    type: FinancialAdjustmentKind;
    magnitudePaise: number | bigint;
    commissionMagnitudePaise?: number | bigint;
    taxMagnitudePaise?: number | bigint;
  },
  snapshot: LedgerSnapshotRow,
  priorAdjustments: LedgerAdjustmentRow[],
): { valid: true } | { valid: false; code: string; reason: string } {
  const bounds = computeRefundableBounds(snapshot, priorAdjustments);
  const mag = toBigIntPaise(input.magnitudePaise);
  const taxMag = toBigIntPaise(input.taxMagnitudePaise);
  const commMag = toBigIntPaise(input.commissionMagnitudePaise);

  if (mag < 0n || taxMag < 0n || commMag < 0n) {
    return {
      valid: false,
      code: "NEGATIVE_MAGNITUDE",
      reason: "Adjustment magnitudes must be non-negative.",
    };
  }

  if (input.type === "REFUND") {
    if (mag > bounds.remainingRefundablePaise) {
      return {
        valid: false,
        code: "REFUND_EXCEEDS_REFUNDABLE",
        reason: `Requested refund ${mag} exceeds remaining refundable ${bounds.remainingRefundablePaise} paise.`,
      };
    }
    if (taxMag > bounds.remainingTaxPaise) {
      return {
        valid: false,
        code: "TAX_REVERSAL_EXCEEDS_TAX",
        reason: `Requested tax reversal ${taxMag} exceeds remaining tax ${bounds.remainingTaxPaise} paise.`,
      };
    }
  }

  if (input.type === "COMMISSION_REVERSAL") {
    if (commMag > bounds.remainingCommissionPaise || mag > bounds.remainingCommissionPaise) {
      return {
        valid: false,
        code: "COMMISSION_REVERSAL_EXCEEDS_COMMISSION",
        reason: `Requested commission reversal exceeds remaining commission ${bounds.remainingCommissionPaise} paise.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Serializes BigInt ledger summary fields to JSON-safe strings so NextResponse.json()
 * never throws "Do not know how to serialize a BigInt".
 */
export function serializePartnerLedgerSummary(
  summary: ReturnType<typeof summarizePartnerLedger>,
) {
  return {
    grossFoodSalesPaise: summary.grossFoodSalesPaise.toString(),
    restaurantDiscountsPaise: summary.restaurantDiscountsPaise.toString(),
    platformDiscountsPaise: summary.platformDiscountsPaise.toString(),
    taxLiabilityPaise: summary.taxLiabilityPaise.toString(),
    platformCommissionPaise: summary.platformCommissionPaise.toString(),
    refundsPaise: summary.refundsPaise.toString(),
    penaltiesPaise: summary.penaltiesPaise.toString(),
    goodwillCreditsPaise: summary.goodwillCreditsPaise.toString(),
    adjustmentsNetPaise: summary.adjustmentsNetPaise.toString(),
    baseNetPayablePaise: summary.baseNetPayablePaise.toString(),
    netRestaurantEarningsPaise: summary.netRestaurantEarningsPaise.toString(),
    paidSettlementsPaise: summary.paidSettlementsPaise.toString(),
    pendingSettlementPaise: summary.pendingSettlementPaise.toString(),
  };
}
