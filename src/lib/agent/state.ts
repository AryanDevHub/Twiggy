import type { Prisma } from "@prisma/client";
import type { DetectedLanguage } from "@/lib/intelligence";
import { prisma } from "@/lib/prisma";
import type { StructuredIntent } from "./intent";

export interface DisplayedDishRef {
  dishId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number;
  spiceLevel?: number;
  vegType?: string;
}

export interface DisplayedRestaurantRef {
  restaurantId: string;
  name: string;
  cuisine: string;
  city: string;
  isOpen: boolean;
}

export interface PreviewSnapshot {
  confirmationId: string;
  cartHash: string;
  cartRevision: number;
  totalAmountInr: number;
  deliveryAddress: string;
  expiresAtIso: string;
}

export type ConfirmationLifecycleState =
  | "NONE"
  | "PREVIEWED"
  | "AWAITING_APPROVAL"
  | "CONFIRMED"
  | "INVALIDATED";

export interface LastActionRecord {
  actionType:
    | "SUGGESTED"
    | "ADD_QUANTITY"
    | "SET_QUANTITY"
    | "REMOVE_QUANTITY"
    | "REMOVE_LINE_ITEM"
    | "REPLACE_LINE_ITEM"
    | "REPLACE_CART";
  dishId: string;
  dishName: string;
  restaurantId?: string;
  quantity?: number;
  isAccompaniment?: boolean;
  operationId: string;
  cartRevision: number;
  executed: boolean;
  timestamp: number;
}

export interface AgentSessionState {
  key: string; // `${userId}::${conversationId}`
  userId: string;
  conversationId: string;
  shoppingGoal: string | null;
  activeConstraints: {
    city?: string;
    cuisine?: string;
    budgetInr?: number;
    strictBudget?: boolean;
    budgetScope?: "saved_default" | "meal" | "cart" | "daily" | "group";
    tempDiet?: "veg" | "jain" | "eggetarian" | "nonveg";
    tempAllergens?: string[];
    maxEtaMinutes?: number;
    nutritionGoal?: "high_protein" | "calorie_deficit" | "balanced";
  };
  displayedDishes: DisplayedDishRef[];
  displayedRestaurants: DisplayedRestaurantRef[];
  selectedDishIds: string[];
  activeOrderIds: string[];
  lastAction?: LastActionRecord | null;
  lastAddedExtraDishId?: string | null;
  cartRevision: number;
  pendingAction: string | null;
  latestValidPreview: PreviewSnapshot | null;
  confirmationState: ConfirmationLifecycleState;
  language: DetectedLanguage;
  tempPreferences: {
    maxSpiceLevel?: number;
    preferCheaper?: boolean;
    avoidOily?: boolean;
  };
  version: number;
  expiresAt: number;
  updatedAt: number;
}

export interface SessionStatePersistenceAdapter {
  load(userId: string, conversationId: string): Promise<AgentSessionState | null>;
  save(state: AgentSessionState): Promise<void>;
}

export const SESSION_STATE_EVENT_TYPE = "agent_session_state";

const MAX_RETAINED_SESSION_ROWS_PER_CONV = 1;

/**
 * Authoritative PostgreSQL-backed adapter using existing indexed `UserEvent`
 * table (`@@index([userId, eventType])`, `@@index([userId, createdAt])`) —
 * zero schema migration required, survives Vercel cold starts & multi-instance
 * routing, enforces monotonic version checks so stale snapshots never overwrite
 * newer state, prunes duplicates/expired rows, and isolates cleanly from Taste DNA.
 */
export const prismaSessionStateAdapter: SessionStatePersistenceAdapter = {
  async load(userId: string, conversationId: string) {
    try {
      const rows = await prisma.userEvent.findMany({
        where: {
          userId,
          eventType: SESSION_STATE_EVENT_TYPE,
          label: conversationId,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, metadata: true },
      });
      if (rows.length === 0) return null;

      let best: AgentSessionState | null = null;
      const expiredIds: string[] = [];
      const now = Date.now();

      for (const row of rows) {
        if (!row?.metadata || typeof row.metadata !== "object") continue;
        const meta = row.metadata as unknown as AgentSessionState;
        // Enforce strict user & conversation ownership match
        if (meta.userId !== userId || meta.conversationId !== conversationId) {
          continue;
        }
        if (typeof meta.expiresAt === "number" && meta.expiresAt <= now) {
          expiredIds.push(row.id);
          continue;
        }
        if (!best || (meta.version ?? 0) > (best.version ?? 0)) {
          best = meta;
        }
      }

      // Opportunistically clean up expired rows without blocking load
      if (expiredIds.length > 0) {
        void prisma.userEvent
          .deleteMany({ where: { id: { in: expiredIds }, userId, eventType: SESSION_STATE_EVENT_TYPE } })
          .catch(() => {});
      }

      return best;
    } catch {
      return null;
    }
  },
  async save(state: AgentSessionState) {
    try {
      // Strictly store non-sensitive references & constraints (never tokens/secrets)
      const safeSnapshot: AgentSessionState = {
        ...state,
        displayedDishes: state.displayedDishes.slice(0, 20),
        displayedRestaurants: state.displayedRestaurants.slice(0, 15),
        selectedDishIds: state.selectedDishIds.slice(0, 10),
        activeOrderIds: state.activeOrderIds.slice(0, 10),
      };

      await prisma.$transaction(async (tx) => {
        // Transaction-scoped advisory lock per (userId, conversationId) serializes
        // concurrent writers across serverless instances with zero duplicate rows
        // and mathematically prevents stale overwrites under READ COMMITTED.
        const lockKey = `${state.userId}::${state.conversationId}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

        const rows = await tx.userEvent.findMany({
          where: {
            userId: state.userId,
            eventType: SESSION_STATE_EVENT_TYPE,
            label: state.conversationId,
          },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { id: true, metadata: true },
        });

        let canonicalId: string | null = null;
        let maxVersion = 0;
        const staleDuplicateIds: string[] = [];

        for (const r of rows) {
          const meta = r.metadata as unknown as Partial<AgentSessionState> | null;
          const v = typeof meta?.version === "number" ? meta.version : 0;
          if (!canonicalId) {
            canonicalId = r.id;
            maxVersion = v;
          } else {
            if (v > maxVersion) {
              staleDuplicateIds.push(canonicalId);
              canonicalId = r.id;
              maxVersion = v;
            } else {
              staleDuplicateIds.push(r.id);
            }
          }
        }

        // Atomic monotonic version guard: stale snapshots can never overwrite newer ones
        if (canonicalId && (safeSnapshot.version ?? 0) <= maxVersion) {
          return;
        }

        if (canonicalId) {
          await tx.userEvent.update({
            where: { id: canonicalId },
            data: {
              metadata: safeSnapshot as unknown as Prisma.InputJsonValue,
              createdAt: new Date(),
            },
          });
        } else {
          await tx.userEvent.create({
            data: {
              userId: state.userId,
              eventType: SESSION_STATE_EVENT_TYPE,
              label: state.conversationId,
              metadata: safeSnapshot as unknown as Prisma.InputJsonValue,
            },
          });
        }

        // Keep strictly MAX_RETAINED_SESSION_ROWS_PER_CONV row(s) per conversation
        if (staleDuplicateIds.length > 0 && MAX_RETAINED_SESSION_ROWS_PER_CONV === 1) {
          await tx.userEvent.deleteMany({
            where: {
              id: { in: staleDuplicateIds },
              userId: state.userId,
              eventType: SESSION_STATE_EVENT_TYPE,
            },
          });
        }
      }, { maxWait: 10000, timeout: 20000 });
    } catch (err) {
      console.warn("[agent-state] save skipped:", err instanceof Error ? err.message.slice(0, 140) : "UNKNOWN");
      // Non-blocking fallback: DB commerce tables remain authoritative
    }
  },
};

/**
 * Cleans up expired `agent_session_state` rows for retention hygiene.
 */
export async function cleanupExpiredAgentSessionStates(userId?: string): Promise<number> {
  const rows = await prisma.userEvent.findMany({
    where: {
      eventType: SESSION_STATE_EVENT_TYPE,
      ...(userId ? { userId } : {}),
    },
    select: { id: true, metadata: true },
    take: 500,
  });
  const now = Date.now();
  const expiredIds = rows
    .filter((r) => {
      const meta = r.metadata as unknown as Partial<AgentSessionState> | null;
      return typeof meta?.expiresAt === "number" && meta.expiresAt <= now;
    })
    .map((r) => r.id);
  if (expiredIds.length === 0) return 0;
  const deleted = await prisma.userEvent.deleteMany({
    where: { id: { in: expiredIds }, eventType: SESSION_STATE_EVENT_TYPE },
  });
  return deleted.count;
}

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_SESSIONS = 500;

const globalStore = globalThis as unknown as {
  __twiggyAgentSessions?: Map<string, AgentSessionState>;
};

function getStore(): Map<string, AgentSessionState> {
  if (!globalStore.__twiggyAgentSessions) {
    globalStore.__twiggyAgentSessions = new Map();
  }
  return globalStore.__twiggyAgentSessions;
}

export function buildSessionKey(userId: string, conversationId = "default"): string {
  const safeConv = conversationId.trim().slice(0, 64) || "default";
  return `${userId}::${safeConv}`;
}

function pruneExpired(store: Map<string, AgentSessionState>) {
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (now - v.updatedAt > SESSION_TTL_MS) {
      store.delete(k);
    }
  }
  if (store.size > MAX_SESSIONS) {
    const oldest = Array.from(store.entries())
      .sort((a, b) => a[1].updatedAt - b[1].updatedAt)
      .slice(0, store.size - MAX_SESSIONS);
    for (const [k] of oldest) store.delete(k);
  }
}

export function getOrCreateSessionState(
  userId: string,
  conversationId = "default",
): AgentSessionState {
  const store = getStore();
  pruneExpired(store);
  const key = buildSessionKey(userId, conversationId);
  const existing = store.get(key);
  if (existing && existing.userId === userId) {
    existing.updatedAt = Date.now();
    return existing;
  }
  const now = Date.now();
  const fresh: AgentSessionState = {
    key,
    userId,
    conversationId: conversationId.trim().slice(0, 64) || "default",
    shoppingGoal: null,
    activeConstraints: {},
    displayedDishes: [],
    displayedRestaurants: [],
    selectedDishIds: [],
    activeOrderIds: [],
    cartRevision: 0,
    pendingAction: null,
    latestValidPreview: null,
    confirmationState: "NONE",
    language: "en",
    tempPreferences: {},
    version: 1,
    expiresAt: now + SESSION_TTL_MS,
    updatedAt: now,
  };
  store.set(key, fresh);
  return fresh;
}

/**
 * Loads authoritative conversation state across serverless cold starts and
 * multiple instances. Uses PostgreSQL (`UserEvent`) as source of truth and
 * populates the in-process LRU cache strictly as a performance hint.
 */
export async function loadDistributedSessionState(
  userId: string,
  conversationId = "default",
  adapter: SessionStatePersistenceAdapter = prismaSessionStateAdapter,
): Promise<AgentSessionState> {
  const safeConv = conversationId.trim().slice(0, 64) || "default";
  const persisted = await adapter.load(userId, safeConv);
  const store = getStore();
  pruneExpired(store);
  const key = buildSessionKey(userId, safeConv);

  if (persisted) {
    const cached = store.get(key);
    // Keep the strictly newer version if this instance just wrote ahead
    const chosen =
      cached && cached.userId === userId && cached.version > (persisted.version ?? 0)
        ? cached
        : persisted;
    chosen.updatedAt = Date.now();
    chosen.expiresAt = Date.now() + SESSION_TTL_MS;
    store.set(key, chosen);
    return chosen;
  }

  return getOrCreateSessionState(userId, safeConv);
}

/**
 * Persists session state with incremented version so other instances
 * reconstruct the exact latest state.
 */
export async function persistDistributedSessionState(
  state: AgentSessionState,
  adapter: SessionStatePersistenceAdapter = prismaSessionStateAdapter,
): Promise<void> {
  state.version = (state.version ?? 0) + 1;
  state.updatedAt = Date.now();
  state.expiresAt = state.updatedAt + SESSION_TTL_MS;
  getStore().set(state.key, state);
  await adapter.save(state);
}

export function clearInMemorySessionCacheOnly(userId?: string): void {
  const store = getStore();
  if (!userId) {
    store.clear();
    return;
  }
  for (const [k, v] of store.entries()) {
    if (v.userId === userId) store.delete(k);
  }
}

export function recordDisplayedResults(
  state: AgentSessionState,
  update: {
    dishes?: DisplayedDishRef[];
    restaurants?: DisplayedRestaurantRef[];
    orderIds?: string[];
  },
): void {
  if (update.dishes && update.dishes.length > 0) {
    state.displayedDishes = update.dishes.slice(0, 20);
  }
  if (update.restaurants && update.restaurants.length > 0) {
    state.displayedRestaurants = update.restaurants.slice(0, 15);
  }
  if (update.orderIds && update.orderIds.length > 0) {
    state.activeOrderIds = Array.from(
      new Set([...update.orderIds, ...state.activeOrderIds]),
    ).slice(0, 10);
  }
  state.updatedAt = Date.now();
}

/**
 * Computes a lightweight cart revision check. Whenever cart contents, total,
 * relevant preferences, or delivery address diverge, stale previews & approvals
 * are invalidated immediately.
 */
export function invalidatePreviewIfChanged(
  state: AgentSessionState,
  current: {
    cartHash?: string;
    totalAmountInr?: number;
    deliveryAddress?: string;
    forceInvalidate?: boolean;
  },
): boolean {
  const preview = state.latestValidPreview;
  if (!preview) return false;

  const expired = new Date(preview.expiresAtIso).getTime() <= Date.now();
  const hashChanged =
    current.cartHash !== undefined && current.cartHash !== preview.cartHash;
  const totalChanged =
    current.totalAmountInr !== undefined &&
    current.totalAmountInr !== preview.totalAmountInr;
  const addressChanged =
    current.deliveryAddress !== undefined &&
    current.deliveryAddress.trim().toLowerCase() !==
      preview.deliveryAddress.trim().toLowerCase();

  if (current.forceInvalidate || expired || hashChanged || totalChanged || addressChanged) {
    state.latestValidPreview = null;
    state.confirmationState = "INVALIDATED";
    state.pendingAction = null;
    state.updatedAt = Date.now();
    return true;
  }
  return false;
}

export function clearSessionStateForTests(userId?: string): void {
  const store = getStore();
  if (!userId) {
    store.clear();
    return;
  }
  for (const [k, v] of store.entries()) {
    if (v.userId === userId) store.delete(k);
  }
}

export interface ReferenceResolution {
  resolvedDish?: DisplayedDishRef;
  resolvedRestaurant?: DisplayedRestaurantRef;
  resolvedOrderId?: string;
  adjustment?: {
    cheaperThanInr?: number;
    maxSpiceLevel?: number;
    switchRestaurantFromId?: string;
  };
  ambiguous: boolean;
  reason?: string;
}

/**
 * Resolves conversational references ("the first one", "the second dish",
 * "make it two", "remove that", "something cheaper", "make it less spicy",
 * "switch the restaurant") using ONLY stable backend IDs stored in session state
 * or live DB cart rows — never hallucinated names.
 */
export function recordLastAction(
  state: AgentSessionState,
  rec: Omit<LastActionRecord, "operationId" | "cartRevision" | "timestamp">,
): void {
  state.lastAction = {
    ...rec,
    operationId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    cartRevision: state.cartRevision,
    timestamp: Date.now(),
  };
  if (rec.isAccompaniment && rec.executed && (rec.actionType === "ADD_QUANTITY" || rec.actionType === "SET_QUANTITY")) {
    state.lastAddedExtraDishId = rec.dishId;
  }
  if (rec.actionType === "REMOVE_LINE_ITEM" && rec.dishId === state.lastAddedExtraDishId) {
    state.lastAddedExtraDishId = null;
  }
  state.updatedAt = Date.now();
}

export function resolveConversationalReference(
  intent: StructuredIntent,
  state: AgentSessionState,
  liveCartItems: Array<{ dishId: string; name: string; unitPrice: number; quantity: number; restaurantId?: string }>,
): ReferenceResolution {
  // 1. Explicit ID always wins
  if (intent.dishReferences.length > 0) {
    const id = intent.dishReferences[0]!;
    const fromDisplayed = state.displayedDishes.find((d) => d.dishId === id);
    if (fromDisplayed) {
      return { resolvedDish: fromDisplayed, ambiguous: false };
    }
    const fromCart = liveCartItems.find((i) => i.dishId === id);
    if (fromCart) {
      return {
        resolvedDish: {
          dishId: fromCart.dishId,
          restaurantId: fromCart.restaurantId ?? "",
          restaurantName: "",
          name: fromCart.name,
          price: fromCart.unitPrice,
        },
        ambiguous: false,
      };
    }
  }

  if (intent.restaurantReferences.length > 0) {
    const rid = intent.restaurantReferences[0]!;
    const rest = state.displayedRestaurants.find((r) => r.restaurantId === rid);
    if (rest) return { resolvedRestaurant: rest, ambiguous: false };
  }

  if (intent.orderIdReference) {
    return { resolvedOrderId: intent.orderIdReference, ambiguous: false };
  }

  // 2. Ordinal references ("the first one", "the second dish", "dusra wala")
  if (intent.ordinalReference !== undefined) {
    const idx = intent.ordinalReference - 1;
    if (intent.intentType === "GET_MENU" || intent.intentType === "CHECK_AVAILABILITY") {
      const rest = state.displayedRestaurants[idx];
      if (rest) return { resolvedRestaurant: rest, ambiguous: false };
    }
    const dish = state.displayedDishes[idx];
    if (dish) return { resolvedDish: dish, ambiguous: false };
    const cartItem = liveCartItems[idx];
    if (cartItem) {
      return {
        resolvedDish: {
          dishId: cartItem.dishId,
          restaurantId: cartItem.restaurantId ?? "",
          restaurantName: "",
          name: cartItem.name,
          price: cartItem.unitPrice,
        },
        ambiguous: false,
      };
    }
    return {
      ambiguous: true,
      reason: `I don't have an option #${intent.ordinalReference} in view right now.`,
    };
  }

  // 3. Relative adjustment references
  if (intent.relativeReference === "cheaper") {
    const refPrice =
      state.displayedDishes[0]?.price ??
      liveCartItems[0]?.unitPrice ??
      state.activeConstraints.budgetInr;
    return {
      ambiguous: false,
      adjustment: {
        cheaperThanInr: refPrice ? Math.max(80, Math.round(refPrice * 0.85)) : undefined,
      },
    };
  }

  if (intent.relativeReference === "less_spicy") {
    return {
      ambiguous: false,
      adjustment: { maxSpiceLevel: 1 },
    };
  }

  if (intent.relativeReference === "switch_restaurant") {
    const prevRest =
      liveCartItems[0]?.restaurantId ??
      state.displayedRestaurants[0]?.restaurantId;
    return {
      ambiguous: false,
      adjustment: { switchRestaurantFromId: prevRest },
    };
  }

  // 4. Strict reference resolution for "add that one" / "make it two" / "remove extra item"
  if (
    intent.intentType === "UPDATE_QTY" ||
    intent.intentType === "REMOVE_FROM_CART" ||
    intent.relativeReference === "that_one" ||
    intent.relativeReference === "add_more"
  ) {
    // Demonstrative-only ADD ("Add that one.") requires a valid displayed/selected dish.
    if (intent.intentType === "ADD_TO_CART" && intent.relativeReference === "that_one") {
      if (state.displayedDishes.length === 1) {
        return { resolvedDish: state.displayedDishes[0], ambiguous: false };
      }
      if (state.selectedDishIds.length > 0) {
        const match = state.displayedDishes.find((d) => d.dishId === state.selectedDishIds[0]);
        if (match) return { resolvedDish: match, ambiguous: false };
      }
      return {
        ambiguous: true,
        reason:
          state.displayedDishes.length === 0
            ? "No dish is currently selected or in view — please tell me which dish you'd like to add."
            : "Multiple dishes are in view — please tell me which specific dish (e.g. #1 or #2) you'd like to add.",
      };
    }

    if (liveCartItems.length === 1) {
      const only = liveCartItems[0]!;
      return {
        resolvedDish: {
          dishId: only.dishId,
          restaurantId: only.restaurantId ?? "",
          restaurantName: "",
          name: only.name,
          price: only.unitPrice,
        },
        ambiguous: false,
      };
    }
    if (liveCartItems.length > 1) {
      const lastSelected = state.selectedDishIds[0];
      const match = lastSelected
        ? liveCartItems.find((i) => i.dishId === lastSelected)
        : undefined;
      if (match) {
        return {
          resolvedDish: {
            dishId: match.dishId,
            restaurantId: match.restaurantId ?? "",
            restaurantName: "",
            name: match.name,
            price: match.unitPrice,
          },
          ambiguous: false,
        };
      }
      return {
        ambiguous: true,
        reason: "Multiple items are in your cart — please specify which dish to update.",
      };
    }
    if (state.displayedDishes.length === 1) {
      return { resolvedDish: state.displayedDishes[0], ambiguous: false };
    }
    return {
      ambiguous: true,
      reason: "Your cart is currently empty — please tell me which dish you want.",
    };
  }

  // 5. Track order without explicit ID -> resolve only if exactly 1 active order
  if (intent.intentType === "TRACK_ORDER" && !intent.orderIdReference) {
    if (state.activeOrderIds.length === 1) {
      return { resolvedOrderId: state.activeOrderIds[0], ambiguous: false };
    }
  }

  return { ambiguous: false };
}

export function formatSessionStateForPrompt(
  state: AgentSessionState,
  resolution: ReferenceResolution,
): string {
  const lines: string[] = ["## Authenticated Session State (Server-Managed)"];
  if (state.displayedDishes.length > 0) {
    lines.push(
      `- Recently Shown Dishes: ${state.displayedDishes
        .slice(0, 6)
        .map((d, i) => `#${i + 1} ${d.dishId} "${d.name}" (₹${d.price}, ${d.restaurantName})`)
        .join("; ")}`,
    );
  }
  if (state.displayedRestaurants.length > 0) {
    lines.push(
      `- Recently Shown Restaurants: ${state.displayedRestaurants
        .slice(0, 5)
        .map((r, i) => `#${i + 1} ${r.restaurantId} "${r.name}" (${r.cuisine})`)
        .join("; ")}`,
    );
  }
  if (state.activeOrderIds.length > 0) {
    lines.push(`- Recent Order IDs: ${state.activeOrderIds.slice(0, 4).join(", ")}`);
  }
  if (state.confirmationState === "INVALIDATED") {
    lines.push(
      "- **STALE PREVIEW INVALIDATED:** Previous confirmation preview is no longer valid. Call `preview_order` again before placing any order.",
    );
  }
  if (resolution.resolvedDish) {
    lines.push(
      `- Resolved Dish Reference: \`${resolution.resolvedDish.dishId}\` ("${resolution.resolvedDish.name}")`,
    );
  }
  if (resolution.resolvedRestaurant) {
    lines.push(
      `- Resolved Restaurant Reference: \`${resolution.resolvedRestaurant.restaurantId}\` ("${resolution.resolvedRestaurant.name}")`,
    );
  }
  if (resolution.adjustment?.cheaperThanInr) {
    lines.push(
      `- Soft Adjustment: Find cheaper options under ₹${resolution.adjustment.cheaperThanInr}.`,
    );
  }
  if (resolution.adjustment?.maxSpiceLevel !== undefined) {
    lines.push(
      `- Soft Adjustment: Mild / less spicy (maxSpiceLevel: ${resolution.adjustment.maxSpiceLevel}).`,
    );
  }
  return lines.join("\n");
}
