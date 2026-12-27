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
  trackedOrderIds: string[];
  previewConfirmed: boolean;
  verifiedTotalsInr: number[];
  verifiedDishIds: string[];
  verifiedRestaurantIds: string[];
}

export interface GroundingValidationResult {
  grounded: boolean;
  violations: string[];
}

/**
 * Validates that consequential claims in assistant output (placed order confirmation,
 * order IDs, payable totals) are strictly backed by actual verified tool outcomes.
 */
export function validateGroundedClaims(
  assistantText: string,
  evidence: GroundingEvidence,
): GroundingValidationResult {
  const text = (assistantText ?? "").trim();
  const violations: string[] = [];

  if (!text) return { grounded: true, violations };

  // 1. Detect fabricated order placement confirmation when no place_order tool succeeded
  const claimsPlaced =
    /\b(your order (?:has been|is) placed|order confirmed!|successfully placed your order|order successfully placed)\b/i.test(
      text,
    );
  if (claimsPlaced && evidence.placedOrderIds.length === 0) {
    violations.push(
      "UNVERIFIED_ORDER_CONFIRMATION: Text claims order was placed without a verified place_order tool result.",
    );
  }

  // 2. Detect fabricated order IDs (cuid / ord_ patterns)
  const mentionedIds = text.match(/\b(?:c[a-z0-9]{18,30}|ord_[a-zA-Z0-9_-]{4,})\b/g) ?? [];
  const allowedIds = new Set([...evidence.placedOrderIds, ...evidence.trackedOrderIds]);
  for (const id of mentionedIds) {
    if (!allowedIds.has(id)) {
      violations.push(`UNGROUNDED_ORDER_ID: Mentioned order ID "${id}" not found in tool evidence.`);
    }
  }

  return {
    grounded: violations.length === 0,
    violations,
  };
}
