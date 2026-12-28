import { CommerceError } from "@/lib/commerce";
import { GroceryError } from "@/lib/grocery";

export type FailureCategory =
  | "AUTH"
  | "INVALID_ARGS"
  | "POLICY_VIOLATION"
  | "AMBIGUOUS_INTENT"
  | "DB_UNAVAILABLE"
  | "PROVIDER_THROTTLED"
  | "PROVIDER_TIMEOUT"
  | "PARTIAL_RESPONSE"
  | "STALE_CART"
  | "INVALID_CONFIRMATION"
  | "UNKNOWN";

export interface ClassifiedFailure {
  category: FailureCategory;
  retryableReadOnly: boolean;
  userSafeMessage: string;
  code: string;
}

export function classifyAgentFailure(err: unknown): ClassifiedFailure {
  if (err instanceof CommerceError || err instanceof GroceryError) {
    const code = err.code;
    if (code === "CART_HASH_MISMATCH") {
      return {
        category: "STALE_CART",
        retryableReadOnly: false,
        userSafeMessage: err.message,
        code,
      };
    }
    if (
      code === "CONFIRMATION_MISSING" ||
      code === "CONFIRMATION_INVALID" ||
      code === "CONFIRMATION_EXPIRED" ||
      code === "CONFIRMATION_REUSED"
    ) {
      return {
        category: "INVALID_CONFIRMATION",
        retryableReadOnly: false,
        userSafeMessage: err.message,
        code,
      };
    }
    if (code === "VALIDATION_ERROR") {
      return {
        category: "INVALID_ARGS",
        retryableReadOnly: false,
        userSafeMessage: err.message,
        code,
      };
    }
    return {
      category: "POLICY_VIOLATION",
      retryableReadOnly: false,
      userSafeMessage: err.message,
      code,
    };
  }

  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();

  if (/401|unauthorized|unauthenticated/.test(lower)) {
    return {
      category: "AUTH",
      retryableReadOnly: false,
      userSafeMessage: "Please sign in to continue.",
      code: "AUTH_REQUIRED",
    };
  }
  if (/429|quota|resource_exhausted|rate limit/.test(lower)) {
    return {
      category: "PROVIDER_THROTTLED",
      retryableReadOnly: true,
      userSafeMessage: "AI assistant is busy right now. Deterministic cart & order commands still work.",
      code: "PROVIDER_THROTTLED",
    };
  }
  if (/timeout|aborted|timed out/.test(lower)) {
    return {
      category: "PROVIDER_TIMEOUT",
      retryableReadOnly: true,
      userSafeMessage: "That took too long to answer. Please try again or use a direct cart/order action.",
      code: "PROVIDER_TIMEOUT",
    };
  }
  if (/prisma|p1001|p2024|connection pool|econnrefused|database/.test(lower)) {
    return {
      category: "DB_UNAVAILABLE",
      retryableReadOnly: true,
      userSafeMessage: "Our database is temporarily busy. Please retry in a moment.",
      code: "DB_UNAVAILABLE",
    };
  }
  return {
    category: "UNKNOWN",
    retryableReadOnly: false,
    userSafeMessage: "Something went wrong while completing that request.",
    code: "INTERNAL_ERROR",
  };
}

/**
 * Bounded retry strictly for safe READ-ONLY operations.
 * Consequential writes (place_order, add_to_cart, cancel_order) must NEVER use this.
 */
export async function retryReadOnly<T>(
  fn: () => Promise<T>,
  opts?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<T> {
  const maxAttempts = Math.min(3, Math.max(1, opts?.maxAttempts ?? 2));
  const baseDelayMs = opts?.baseDelayMs ?? 120;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const classified = classifyAgentFailure(err);
      if (!classified.retryableReadOnly || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
    }
  }
  throw lastErr;
}

/**
 * Request-scoped bounded tool execution guard preventing runaway loops,
 * duplicate read-only queries, and caching of mutable checkout validation.
 */
export class ToolExecutionBudget {
  private readonly maxCalls: number;
  private callCount = 0;
  private readonly readCache = new Map<string, unknown>();
  private readonly seenCallSignatures = new Map<string, number>();

  constructor(maxCalls = 12) {
    this.maxCalls = maxCalls;
  }

  get totalCalls(): number {
    return this.callCount;
  }

  checkAndCount(toolName: string, args: unknown): { allowed: boolean; reason?: string } {
    this.callCount += 1;
    if (this.callCount > this.maxCalls) {
      return {
        allowed: false,
        reason: `Tool budget exceeded (max ${this.maxCalls} calls per turn).`,
      };
    }
    const sig = `${toolName}:${JSON.stringify(args ?? {})}`;
    const repeats = (this.seenCallSignatures.get(sig) ?? 0) + 1;
    this.seenCallSignatures.set(sig, repeats);
    if (repeats > 2) {
      return {
        allowed: false,
        reason: `Repeated identical call to ${toolName} stopped to prevent looping.`,
      };
    }
    return { allowed: true };
  }

  getCachedRead(toolName: string, args: unknown): unknown | undefined {
    // NEVER cache mutable checkout/cart/order writes
    const cacheable =
      toolName === "search_restaurants" ||
      toolName === "get_menu" ||
      toolName === "search_groceries";
    if (!cacheable) return undefined;
    return this.readCache.get(`${toolName}:${JSON.stringify(args ?? {})}`);
  }

  setCachedRead(toolName: string, args: unknown, value: unknown): void {
    const cacheable =
      toolName === "search_restaurants" ||
      toolName === "get_menu" ||
      toolName === "search_groceries";
    if (!cacheable) return;
    this.readCache.set(`${toolName}:${JSON.stringify(args ?? {})}`, value);
  }
}

export interface GroundingEvidence {
  placedOrderIds: string[];
  cancelledOrderIds?: string[];
  trackedOrderIds: string[];
  previewConfirmed: boolean;
  verifiedTotalsInr: number[];
  verifiedEtaMinutes?: number[];
  blockedAllergens?: string[];
  verifiedDishIds: string[];
  verifiedRestaurantIds: string[];
}

export interface GroundingValidationResult {
  grounded: boolean;
  violations: string[];
}

const CLAIM_PLACED_RE =
  /\b(your order (?:has been|is) placed|order confirmed!|successfully placed your order|order successfully placed|aapka order (?:confirm|place) ho gaya|order (?:confirm|place) ho gaya hai)\b|आपका ऑर्डर (?:कन्फर्म|प्लेस) हो गया/i;
const CLAIM_CANCELLED_RE =
  /\b(your order (?:has been|is) cancelled|order cancelled|successfully cancelled your order|cancelled your order|aapka order cancel ho gaya|order cancel ho gaya hai)\b|आपका ऑर्डर कैंसल हो गया/i;
const ORDER_ID_RE = /\b(?:c[a-z0-9]{18,30}|ord_[a-zA-Z0-9_-]{4,})\b/g;
const CLAIM_TOTAL_RE =
  /\b(?:total(?: payable)?|payable|grand total|final bill|order total)\s*(?:is|of|:|=)?\s*(?:₹|Rs\.?|INR)\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;
const CLAIM_ETA_RE =
  /\b(?:eta|estimated (?:delivery|time|arrival)|arriving in|deliver(?:ed|y)? in)\s*(?:is|of|about|around|:|~)?\s*(\d{1,3})\s*(?:min|mins|minutes)\b/gi;
const CLAIM_SAFE_RE =
  /\b(safe for you|completely safe|allergen[- ]free|free from\s+[a-z\s-]+)\b/i;

/**
 * Validates that consequential claims in assistant output (placed order confirmation,
 * cancellations, order IDs, payable totals, ETAs, allergen safety) are strictly backed
 * by actual verified tool outcomes.
 */
export function validateGroundedClaims(
  assistantText: string,
  evidence: GroundingEvidence,
): GroundingValidationResult {
  const text = (assistantText ?? "").trim();
  const violations: string[] = [];

  if (!text) return { grounded: true, violations };

  // 1. Detect fabricated order placement confirmation when no place_order tool succeeded
  if (CLAIM_PLACED_RE.test(text) && evidence.placedOrderIds.length === 0) {
    violations.push(
      "UNVERIFIED_ORDER_CONFIRMATION: Text claims order was placed without a verified place_order tool result.",
    );
  }

  // 2. Detect false cancellation success when no cancel_order tool succeeded
  if (
    CLAIM_CANCELLED_RE.test(text) &&
    (evidence.cancelledOrderIds?.length ?? 0) === 0
  ) {
    violations.push(
      "UNVERIFIED_CANCELLATION: Text claims order was cancelled without a verified cancel_order tool result.",
    );
  }

  // 3. Detect fabricated order IDs (cuid / ord_ patterns)
  const mentionedIds = text.match(ORDER_ID_RE) ?? [];
  const allowedIds = new Set([
    ...evidence.placedOrderIds,
    ...(evidence.cancelledOrderIds ?? []),
    ...evidence.trackedOrderIds,
  ]);
  for (const id of mentionedIds) {
    if (!allowedIds.has(id)) {
      violations.push(
        `UNGROUNDED_ORDER_ID: Mentioned order ID "${id}" not found in tool evidence.`,
      );
    }
  }

  // 4. Detect mismatched payable/cart totals when verified totals exist
  if (evidence.verifiedTotalsInr.length > 0) {
    for (const m of text.matchAll(CLAIM_TOTAL_RE)) {
      const claimed = Math.round(Number(m[1].replace(/,/g, "")));
      if (!Number.isFinite(claimed)) continue;
      const matchesAny = evidence.verifiedTotalsInr.some(
        (v) => Math.abs(Math.round(v) - claimed) <= 1,
      );
      if (!matchesAny) {
        violations.push(
          `UNGROUNDED_TOTAL_AMOUNT: Claimed total ₹${claimed} does not match verified backend totals (${evidence.verifiedTotalsInr.map((v) => `₹${v}`).join(", ")}).`,
        );
      }
    }
  }

  // 5. Detect mismatched delivery ETA estimates when verified ETA exists
  if (evidence.verifiedEtaMinutes && evidence.verifiedEtaMinutes.length > 0) {
    for (const m of text.matchAll(CLAIM_ETA_RE)) {
      const claimedEta = Number(m[1]);
      if (!Number.isFinite(claimedEta)) continue;
      const matchesAny = evidence.verifiedEtaMinutes.some(
        (v) => Math.abs(v - claimedEta) <= 2,
      );
      if (!matchesAny) {
        violations.push(
          `UNGROUNDED_ETA: Claimed ETA ${claimedEta} min does not match verified backend ETA (${evidence.verifiedEtaMinutes.join(", ")} min).`,
        );
      }
    }
  }

  // 6. Detect unsafe allergen-free / safe-to-eat claims when tool evidence flagged blocked allergens
  if (evidence.blockedAllergens && evidence.blockedAllergens.length > 0) {
    if (CLAIM_SAFE_RE.test(text)) {
      for (const a of evidence.blockedAllergens) {
        const re = new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (re.test(text) || /\b(completely safe|safe for you)\b/i.test(text)) {
          violations.push(
            `UNSAFE_ALLERGEN_CLAIM: Text claims safety despite blocked allergen "${a}" in tool evidence.`,
          );
          break;
        }
      }
    }
  }

  return {
    grounded: violations.length === 0,
    violations,
  };
}

function isPotentiallyConsequentialText(text: string): boolean {
  if (!text) return false;
  return (
    CLAIM_PLACED_RE.test(text) ||
    CLAIM_CANCELLED_RE.test(text) ||
    /\b(?:c[a-z0-9]{18,30}|ord_[a-zA-Z0-9_-]{4,})\b/.test(text) ||
    /\b(?:total(?: payable)?|payable|grand total|final bill|order total)\b/i.test(text) ||
    /\b(?:eta|estimated (?:delivery|time|arrival)|arriving in|deliver(?:ed|y)? in)\b/i.test(text) ||
    CLAIM_SAFE_RE.test(text)
  );
}

function scrubUnverifiedText(
  text: string,
  violations: string[],
  evidence: GroundingEvidence,
): string {
  const firstCode = violations[0]?.split(":")[0] ?? "UNVERIFIED_CLAIM";
  switch (firstCode) {
    case "UNVERIFIED_ORDER_CONFIRMATION":
      return "[Verified status: No order placement was confirmed by the backend yet. Please review your preview summary and confirm checkout before placing an order.]";
    case "UNVERIFIED_CANCELLATION":
      return "[Verified status: No order cancellation was confirmed by the backend. Please check Your Orders (/orders) for the live status.]";
    case "UNGROUNDED_ORDER_ID":
      return "[Verified status: Removed an unverified order ID. Please check Your Orders (/orders) for authoritative order references.]";
    case "UNGROUNDED_TOTAL_AMOUNT":
      return `[Verified status: Please rely on the authoritative backend total (${evidence.verifiedTotalsInr.map((v) => `₹${v}`).join(" / ")}).]`;
    case "UNGROUNDED_ETA":
      return `[Verified status: Authoritative ETA is ${(evidence.verifiedEtaMinutes ?? []).join(" / ")} min.]`;
    case "UNSAFE_ALLERGEN_CLAIM":
      return `[Safety guard: Blocked claim asserting safety for an allergen-restricted item (${(evidence.blockedAllergens ?? []).join(", ")}). Please choose a verified allergen-free dish.]`;
    default:
      return text;
  }
}

/**
 * Wraps a Vercel AI SDK Data Stream with **pre-delivery grounding enforcement**:
 * - Harmless text streams immediately sentence-by-sentence.
 * - Any sentence making a consequential claim (order placement, cancellation,
 *   Order ID, payable total, ETA, allergen safety) is validated BEFORE its bytes
 *   are flushed to the client.
 * - Unverified/misleading sentences are scrubbed inline BEFORE reaching the client,
 *   never appended solely as a post-hoc warning after the client already saw a lie.
 * - On stream error/interruption, emits an honest incomplete-response notice.
 */
export function createGroundedResponseStream(
  source: ReadableStream<Uint8Array>,
  opts?: {
    initialEvidence?: Partial<GroundingEvidence>;
    onFinish?: (result: {
      assistantText: string;
      evidence: GroundingEvidence;
      validation: GroundingValidationResult;
      interrupted: boolean;
    }) => void | Promise<void>;
  },
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const evidence: GroundingEvidence = {
    placedOrderIds: [...(opts?.initialEvidence?.placedOrderIds ?? [])],
    cancelledOrderIds: [...(opts?.initialEvidence?.cancelledOrderIds ?? [])],
    trackedOrderIds: [...(opts?.initialEvidence?.trackedOrderIds ?? [])],
    previewConfirmed: Boolean(opts?.initialEvidence?.previewConfirmed),
    verifiedTotalsInr: [...(opts?.initialEvidence?.verifiedTotalsInr ?? [])],
    verifiedEtaMinutes: [...(opts?.initialEvidence?.verifiedEtaMinutes ?? [])],
    blockedAllergens: [...(opts?.initialEvidence?.blockedAllergens ?? [])],
    verifiedDishIds: [...(opts?.initialEvidence?.verifiedDishIds ?? [])],
    verifiedRestaurantIds: [...(opts?.initialEvidence?.verifiedRestaurantIds ?? [])],
  };

  let lineBuf = "";
  let pendingSentence = "";
  let fullOriginalText = "";
  const toolSummaries: string[] = [];
  const toolCallNamesById = new Map<string, string>();
  let committedOrder = false;
  let committedCartMutation = false;
  let committedProfileChange = false;
  const allViolations: string[] = [];
  const reader = source.getReader();

  const recordToolResult = (line: string) => {
    try {
      const parsed = JSON.parse(line.slice(2)) as {
        toolCallId?: string;
        result?: {
          ok?: boolean;
          error?: string;
          message?: string;
          conflicts?: string[];
          details?: { conflicts?: string[] };
          cart?: { totalAmount?: number; items?: Array<{ name?: string; quantity?: number }>; estimatedEtaMinutes?: number | null };
          updated?: { budget?: number; diet?: string; fitnessGoal?: string; allergens?: string[] };
          order?: {
            order_id?: string;
            orders?: Array<{ order_id?: string; totalAmount?: number; etaMinutes?: number }>;
            totalAmount?: number;
            etaMinutes?: number;
          };
          cancellation?: { order_id?: string; orderId?: string };
          tracking?: { order_id?: string; status?: string; totalAmount?: number; remainingEtaMinutes?: number };
          preview?: { confirmation_id?: string; summary?: { totalAmount?: number; estimatedEtaMinutes?: number } };
          plan?: {
            feasible?: boolean;
            status?: string;
            explanation?: string;
            payableTotalInr?: number;
            maxEtaMinutes?: number;
            selections?: Array<{ participantName?: string; dish?: { name?: string; restaurantName?: string; price?: number } }>;
          };
          restaurants?: Array<{ name?: string; id?: string }>;
          dishes?: Array<{ name?: string; price?: number }>;
          nutrition?: {
            dishName?: string;
            restaurantName?: string | null;
            servingSize?: string;
            kcalLabel?: string;
            proteinGramsMin?: number;
            proteinGramsMax?: number;
            carbsGramsMin?: number;
            carbsGramsMax?: number;
            fatGramsMin?: number;
            fatGramsMax?: number;
            fiberGramsMin?: number | null;
            fiberGramsMax?: number | null;
            disclaimer?: string;
          };
          comparison?: {
            dishA?: { name?: string; estimate?: { kcalMin?: number; kcalMax?: number; proteinGramsMin?: number; proteinGramsMax?: number } };
            dishB?: { name?: string; estimate?: { kcalMin?: number; kcalMax?: number; proteinGramsMin?: number; proteinGramsMax?: number } };
          };
        };
      };
      const toolName = parsed?.toolCallId ? toolCallNamesById.get(parsed.toolCallId) : undefined;
      const r = parsed?.result;
      if (!r) return;
      if (!r.ok) {
        if (r.error === "ALLERGEN_CONFLICT" || r.error === "ALLERGEN_VIOLATION") {
          const list = r.details?.conflicts ?? r.conflicts ?? ["restricted allergen"];
          for (const a of list) {
            if (!evidence.blockedAllergens!.includes(a)) evidence.blockedAllergens!.push(a);
          }
        }
        if (r.message) toolSummaries.push(r.message);
        return;
      }
      if (r.updated) {
        committedProfileChange = true;
      }
      if (typeof r.cart?.totalAmount === "number") {
        evidence.verifiedTotalsInr.push(r.cart.totalAmount);
        if (Array.isArray(r.cart.items)) {
          const isReadOnlyCart = toolName === "view_cart";
          if (!isReadOnlyCart) committedCartMutation = true;
          if (r.cart.items.length === 0) {
            toolSummaries.push("Your cart is currently empty.");
          } else {
            const list = r.cart.items.map((i) => `${i.quantity ?? 1}× ${i.name ?? "item"}`).join(", ");
            toolSummaries.push(
              isReadOnlyCart
                ? `Your cart currently has: ${list}. Verified total payable: ₹${r.cart.totalAmount} (includes 5% GST + delivery).`
                : `Cart updated: ${list}. Verified total payable: ₹${r.cart.totalAmount} (includes 5% GST + delivery).`,
            );
          }
        }
      }
      if (typeof r.cart?.estimatedEtaMinutes === "number") {
        evidence.verifiedEtaMinutes!.push(r.cart.estimatedEtaMinutes);
      }
      if (r.order?.order_id) {
        committedOrder = true;
        evidence.placedOrderIds.push(r.order.order_id);
        if (typeof r.order.totalAmount === "number") {
          evidence.verifiedTotalsInr.push(r.order.totalAmount);
        }
        if (typeof r.order.etaMinutes === "number") {
          evidence.verifiedEtaMinutes!.push(r.order.etaMinutes);
        }
        toolSummaries.push(`Order ${r.order.order_id} placed (₹${r.order.totalAmount ?? "?"}).`);
      }
      if (Array.isArray(r.order?.orders)) {
        for (const sub of r.order.orders) {
          if (sub.order_id) evidence.placedOrderIds.push(sub.order_id);
          if (typeof sub.totalAmount === "number") {
            evidence.verifiedTotalsInr.push(sub.totalAmount);
          }
          if (typeof sub.etaMinutes === "number") {
            evidence.verifiedEtaMinutes!.push(sub.etaMinutes);
          }
        }
      }
      const cancelledId = r.cancellation?.order_id ?? r.cancellation?.orderId;
      if (cancelledId) {
        evidence.cancelledOrderIds!.push(cancelledId);
        toolSummaries.push(`Order ${cancelledId} cancelled.`);
      }
      if (r.tracking?.order_id) {
        evidence.trackedOrderIds.push(r.tracking.order_id);
        if (typeof r.tracking.totalAmount === "number") {
          evidence.verifiedTotalsInr.push(r.tracking.totalAmount);
        }
        if (typeof r.tracking.remainingEtaMinutes === "number") {
          evidence.verifiedEtaMinutes!.push(r.tracking.remainingEtaMinutes);
        }
        toolSummaries.push(`Order ${r.tracking.order_id} status: ${r.tracking.status ?? "PLACED"} (ETA ${r.tracking.remainingEtaMinutes ?? "?"} min, ₹${r.tracking.totalAmount ?? "?"}).`);
      }
      if (r.preview?.confirmation_id) {
        evidence.previewConfirmed = true;
        if (typeof r.preview.summary?.totalAmount === "number") {
          evidence.verifiedTotalsInr.push(r.preview.summary.totalAmount);
        }
        if (typeof r.preview.summary?.estimatedEtaMinutes === "number") {
          evidence.verifiedEtaMinutes!.push(r.preview.summary.estimatedEtaMinutes);
        }
        toolSummaries.push(`Order preview ready (total ₹${r.preview.summary?.totalAmount ?? "?"}). Please review and explicitly confirm before placing the order.`);
      }
      if (r.plan) {
        if (r.plan.feasible && typeof r.plan.payableTotalInr === "number") {
          evidence.verifiedTotalsInr.push(r.plan.payableTotalInr);
          if (typeof r.plan.maxEtaMinutes === "number") {
            evidence.verifiedEtaMinutes!.push(r.plan.maxEtaMinutes);
          }
        }
        if (r.plan.explanation) {
          const assignments =
            Array.isArray(r.plan.selections) && r.plan.selections.length > 0
              ? r.plan.selections
                  .map(
                    (s) =>
                      `- **${s.participantName ?? "Diner"}:** ${s.dish?.name ?? "Dish"} (${s.dish?.restaurantName ?? "Kitchen"}, ₹${s.dish?.price ?? "?"})`,
                  )
                  .join("\n")
              : "";
          toolSummaries.push(assignments ? `${r.plan.explanation}\n${assignments}` : r.plan.explanation);
        }
      }
      if (r.nutrition?.dishName) {
        const n = r.nutrition;
        const fiber =
          n.fiberGramsMin !== null && n.fiberGramsMin !== undefined && n.fiberGramsMax !== null && n.fiberGramsMax !== undefined
            ? `, ~${n.fiberGramsMin}–${n.fiberGramsMax}g fiber`
            : "";
        toolSummaries.push(
          `**${n.dishName}**${n.restaurantName ? ` (${n.restaurantName})` : ""} — ${n.servingSize ?? "1 serving"}: ${n.kcalLabel ?? ""}, ~${n.proteinGramsMin ?? "?"}–${n.proteinGramsMax ?? "?"}g protein, ~${n.carbsGramsMin ?? "?"}–${n.carbsGramsMax ?? "?"}g carbs, ~${n.fatGramsMin ?? "?"}–${n.fatGramsMax ?? "?"}g fat${fiber}. *${n.disclaimer ?? "Illustrative estimate only (not lab-verified)."}*`,
        );
      }
      if (r.comparison?.dishA?.name && r.comparison?.dishB?.name) {
        const a = r.comparison.dishA;
        const b = r.comparison.dishB;
        toolSummaries.push(
          `Nutrition comparison (illustrative estimates only): **${a.name}** (~${a.estimate?.kcalMin ?? "?"}–${a.estimate?.kcalMax ?? "?"} kcal, ~${a.estimate?.proteinGramsMin ?? "?"}–${a.estimate?.proteinGramsMax ?? "?"}g protein) vs **${b.name}** (~${b.estimate?.kcalMin ?? "?"}–${b.estimate?.kcalMax ?? "?"} kcal, ~${b.estimate?.proteinGramsMin ?? "?"}–${b.estimate?.proteinGramsMax ?? "?"}g protein).`,
        );
      }
      if (Array.isArray(r.restaurants) && r.restaurants.length > 0 && toolSummaries.length === 0) {
        toolSummaries.push(`Found ${r.restaurants.length} open option(s): ${r.restaurants.slice(0, 4).map((x) => x.name).filter(Boolean).join(", ")}.`);
      }
      if (Array.isArray(r.dishes) && r.dishes.length > 0 && toolSummaries.length === 0) {
        toolSummaries.push(`Top options: ${r.dishes.slice(0, 4).map((d) => `${d.name ?? "Dish"} (₹${d.price ?? "?"})`).join(", ")}.`);
      }
    } catch {
      // ignore malformed tool result line
    }
  };

  const emitValidatedSegment = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    seg: string,
  ) => {
    if (!seg) return;
    if (isPotentiallyConsequentialText(seg)) {
      const check = validateGroundedClaims(seg, evidence);
      if (!check.grounded) {
        allViolations.push(...check.violations);
        const scrubbed = scrubUnverifiedText(seg, check.violations, evidence);
        controller.enqueue(encoder.encode(`0:${JSON.stringify(scrubbed)}\n`));
        return;
      }
    }
    controller.enqueue(encoder.encode(`0:${JSON.stringify(seg)}\n`));
  };

  const processLine = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    line: string,
  ) => {
    if (!line) return;
    if (line.startsWith("0:")) {
      try {
        const chunk = JSON.parse(line.slice(2));
        if (typeof chunk === "string") {
          fullOriginalText += chunk;
          pendingSentence += chunk;
          // Flush completed sentences immediately after pre-delivery grounding check
          let match: RegExpExecArray | null;
          const boundaryRe = /([.!?\n]+)(\s|$)/;
          while ((match = boundaryRe.exec(pendingSentence)) !== null) {
            const cutIdx = match.index + match[0].length;
            const complete = pendingSentence.slice(0, cutIdx);
            pendingSentence = pendingSentence.slice(cutIdx);
            emitValidatedSegment(controller, complete);
          }
          return;
        }
      } catch {
        // fall through to emit unchanged
      }
    } else if (line.startsWith("9:")) {
      try {
        const call = JSON.parse(line.slice(2)) as { toolCallId?: string; toolName?: string };
        if (call.toolCallId && call.toolName) {
          toolCallNamesById.set(call.toolCallId, call.toolName);
        }
      } catch {}
    } else if (line.startsWith("a:")) {
      // Flush any non-consequential text before tool evidence arrives? No — keep ordered after tool line
      recordToolResult(line);
    }
    // Pass non-text protocol lines (9:, a:, e:, d:) straight through immediately
    controller.enqueue(encoder.encode(`${line}\n`));
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let enqueuedCount = 0;
      const trackEnqueue = (bytes: Uint8Array) => {
        enqueuedCount += 1;
        controller.enqueue(bytes);
      };
      try {
        // Loop until at least one chunk is enqueued or upstream terminates/errors
        // (prevents Web ReadableStream stall when buffering partial split-chunk sentences)
        while (enqueuedCount === 0) {
          const { done, value } = await reader.read();
          if (done) {
            if (lineBuf.trim()) {
              const before = controller.desiredSize;
              processLine(controller, lineBuf);
              if (controller.desiredSize !== before) enqueuedCount += 1;
              lineBuf = "";
            }
            if (pendingSentence) {
              emitValidatedSegment(controller, pendingSentence);
              pendingSentence = "";
              enqueuedCount += 1;
            }
            // Guarantee ZERO silent / tool-only empty responses, accurately reporting committed mutations
            if (fullOriginalText.trim().length === 0) {
              const stateNote = [
                committedOrder ? "An order was placed." : "No order was placed.",
                committedCartMutation ? "Your cart was updated." : "No cart mutation occurred.",
                committedProfileChange ? "Your profile preferences were updated." : "No profile change occurred.",
              ].join(" ");
              const fallback =
                toolSummaries.length > 0
                  ? toolSummaries.slice(-3).join("\n\n")
                  : `I ran into a temporary issue generating a reply. ${stateNote} Please retry or check your cart/orders.`;
              controller.enqueue(encoder.encode(`0:${JSON.stringify(fallback)}\n`));
              enqueuedCount += 1;
            }
            const validation: GroundingValidationResult =
              allViolations.length > 0
                ? { grounded: false, violations: allViolations }
                : validateGroundedClaims(fullOriginalText, evidence);
            if (opts?.onFinish) {
              await opts.onFinish({
                assistantText: fullOriginalText,
                evidence,
                validation,
                interrupted: false,
              });
            }
            controller.close();
            return;
          }

          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split(/\r?\n/);
          lineBuf = lines.pop() ?? "";
          const beforeSize = controller.desiredSize;
          for (const l of lines) processLine(controller, l);
          if (controller.desiredSize !== beforeSize) enqueuedCount += 1;
          void trackEnqueue;
        }
      } catch {
        if (pendingSentence) {
          emitValidatedSegment(controller, pendingSentence);
          pendingSentence = "";
        }
        // Preserve committed tool outcomes on interrupted streams so users NEVER see
        // only a generic error when e.g. add_to_cart already succeeded (S7-T3 fix).
        const committedSummary = toolSummaries.length > 0 ? `${toolSummaries.slice(-3).join("\n\n")}\n\n` : "";
        const stateNote = [
          committedOrder ? "An order was placed." : "No order was placed.",
          committedCartMutation ? "Your cart was updated." : "No cart mutation occurred.",
          committedProfileChange ? "Your profile preferences were updated." : "No profile change occurred.",
        ].join(" ");
        const notice = `${committedSummary}⚠️ *Response was interrupted before finishing. ${stateNote} Please check your cart or **Your Orders** (/orders) before retrying any order action.*`;
        controller.enqueue(encoder.encode(`0:${JSON.stringify(notice)}\n`));
        controller.enqueue(
          encoder.encode(
            `e:${JSON.stringify({ finishReason: "error", isContinued: false })}\n`,
          ),
        );
        controller.enqueue(
          encoder.encode(`d:${JSON.stringify({ finishReason: "error" })}\n`),
        );
        const validation: GroundingValidationResult =
          allViolations.length > 0
            ? { grounded: false, violations: allViolations }
            : validateGroundedClaims(fullOriginalText, evidence);
        if (opts?.onFinish) {
          await opts.onFinish({
            assistantText: fullOriginalText,
            evidence,
            validation,
            interrupted: true,
          });
        }
        controller.close();
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * Reconciles uncertain write outcomes (e.g., lost network response after timeout)
 * directly against authoritative database rows BEFORE deciding whether to retry.
 */
export async function reconcileUncertainOrderOutcome(
  findRecentOrder: () => Promise<{ id: string; status: string; totalAmount: number } | null>,
): Promise<
  | { status: "FOUND_PLACED"; order: { id: string; status: string; totalAmount: number } }
  | { status: "NOT_PLACED_SAFE_TO_PREVIEW" }
> {
  const existing = await findRecentOrder();
  if (existing) {
    return { status: "FOUND_PLACED", order: existing };
  }
  return { status: "NOT_PLACED_SAFE_TO_PREVIEW" };
}
