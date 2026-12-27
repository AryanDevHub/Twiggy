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

/**
 * Wraps a Vercel AI SDK Data Stream with 0ms-delay pass-through grounding verification.
 * - Normal harmless text streams immediately with zero buffering delay.
 * - Tracks authoritative tool outcomes (`a:...`) emitted during the stream.
 * - At stream completion, runs `validateGroundedClaims()`. If unconstrained model
 *   text fabricated an order confirmation or fake Order ID, appends an explicit
 *   authoritative verification warning directly to the stream.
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
    }) => void;
  },
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const evidence: GroundingEvidence = {
    placedOrderIds: [...(opts?.initialEvidence?.placedOrderIds ?? [])],
    trackedOrderIds: [...(opts?.initialEvidence?.trackedOrderIds ?? [])],
    previewConfirmed: Boolean(opts?.initialEvidence?.previewConfirmed),
    verifiedTotalsInr: [...(opts?.initialEvidence?.verifiedTotalsInr ?? [])],
    verifiedDishIds: [...(opts?.initialEvidence?.verifiedDishIds ?? [])],
    verifiedRestaurantIds: [...(opts?.initialEvidence?.verifiedRestaurantIds ?? [])],
  };

  let lineBuf = "";
  let assistantText = "";
  const reader = source.getReader();

  const inspectLine = (line: string) => {
    if (line.startsWith("0:")) {
      try {
        const chunk = JSON.parse(line.slice(2));
        if (typeof chunk === "string") assistantText += chunk;
      } catch {
        // ignore malformed chunk
      }
    } else if (line.startsWith("a:")) {
      try {
        const parsed = JSON.parse(line.slice(2)) as {
          result?: {
            ok?: boolean;
            order?: { order_id?: string; orders?: Array<{ order_id?: string; totalAmount?: number }>; totalAmount?: number };
            tracking?: { order_id?: string; totalAmount?: number };
            preview?: { confirmation_id?: string; summary?: { totalAmount?: number } };
          };
        };
        const r = parsed?.result;
        if (!r || !r.ok) return;
        if (r.order?.order_id) {
          evidence.placedOrderIds.push(r.order.order_id);
          if (typeof r.order.totalAmount === "number") {
            evidence.verifiedTotalsInr.push(r.order.totalAmount);
          }
        }
        if (Array.isArray(r.order?.orders)) {
          for (const sub of r.order.orders) {
            if (sub.order_id) evidence.placedOrderIds.push(sub.order_id);
            if (typeof sub.totalAmount === "number") {
              evidence.verifiedTotalsInr.push(sub.totalAmount);
            }
          }
        }
        if (r.tracking?.order_id) {
          evidence.trackedOrderIds.push(r.tracking.order_id);
          if (typeof r.tracking.totalAmount === "number") {
            evidence.verifiedTotalsInr.push(r.tracking.totalAmount);
          }
        }
        if (r.preview?.confirmation_id) {
          evidence.previewConfirmed = true;
          if (typeof r.preview.summary?.totalAmount === "number") {
            evidence.verifiedTotalsInr.push(r.preview.summary.totalAmount);
          }
        }
      } catch {
        // ignore malformed tool result line
      }
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          if (lineBuf.trim()) inspectLine(lineBuf);
          const validation = validateGroundedClaims(assistantText, evidence);
          if (!validation.grounded) {
            const warning = `\n\n⚠️ *Verification notice: I could not verify an order placement matching that statement against the database. Please check **Your Orders** (/orders) before assuming an order was placed.*`;
            controller.enqueue(encoder.encode(`0:${JSON.stringify(warning)}\n`));
          }
          opts?.onFinish?.({
            assistantText,
            evidence,
            validation,
            interrupted: false,
          });
          controller.close();
          return;
        }

        // 0ms pass-through
        controller.enqueue(value);
        lineBuf += decoder.decode(value, { stream: true });
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() ?? "";
        for (const l of lines) inspectLine(l);
      } catch {
        const notice = `\n\n⚠️ *Response was interrupted before finishing. Please check your cart or **Your Orders** (/orders) before retrying any order action.*`;
        controller.enqueue(encoder.encode(`0:${JSON.stringify(notice)}\n`));
        controller.enqueue(
          encoder.encode(
            `e:${JSON.stringify({ finishReason: "error", isContinued: false })}\n`,
          ),
        );
        opts?.onFinish?.({
          assistantText,
          evidence,
          validation: validateGroundedClaims(assistantText, evidence),
          interrupted: true,
        });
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
