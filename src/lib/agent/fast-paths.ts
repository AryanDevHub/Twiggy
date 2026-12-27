import type { User } from "@prisma/client";
import {
  trackOrder,
  viewCart,
  CommerceError,
} from "@/lib/commerce";
import { prisma } from "@/lib/prisma";
import { sanitizeDescription } from "@/lib/policy";
import { classifyAgentFailure, retryReadOnly } from "./reliability";
import type { StructuredIntent } from "./intent";
import {
  invalidatePreviewIfChanged,
  recordDisplayedResults,
  type AgentSessionState,
  type ReferenceResolution,
} from "./state";
import { decideClarification } from "./planner";

export interface FastPathResult {
  handled: boolean;
  pathName?: string;
  replyText?: string;
  toolName?: string;
  toolResult?: unknown;
  outcome?: "VERIFIED" | "CLARIFICATION" | "POLICY_BLOCK" | "ERROR";
}

function formatCartSummary(
  cart: Awaited<ReturnType<typeof viewCart>>,
  lang: StructuredIntent["language"],
): string {
  if (cart.items.length === 0) {
    if (lang === "hi") return "आपका कार्ट अभी खाली है। बताएं आज आप क्या ऑर्डर करना चाहेंगे?";
    if (lang === "hinglish") return "Aapka cart abhi khaali hai. Batao aaj kya khana hai?";
    return "Your cart is currently empty. Tell me what you're craving and I'll find safe options for you.";
  }

  const lines = cart.items.map(
    (i) =>
      `• ${i.quantity}× ${i.name}${cart.isMultiRestaurant && i.restaurantName ? ` (${i.restaurantName})` : ""} — ₹${i.lineTotal}`,
  );
  const kitchenNote =
    cart.isMultiRestaurant && cart.restaurants
      ? ` across ${cart.restaurants.length} kitchens`
      : cart.restaurant?.name
        ? ` from ${cart.restaurant.name}`
        : "";

  const header =
    lang === "hi"
      ? `आपके कार्ट में यह आइटम हैं${kitchenNote}:`
      : lang === "hinglish"
        ? `Aapke cart mein yeh items hain${kitchenNote}:`
        : `Here's what's in your cart${kitchenNote}:`;

  return [
    header,
    ...lines,
    "",
    `Items subtotal: ₹${cart.subtotal}`,
    `Taxes (5% GST): ₹${cart.taxAmount}`,
    `Delivery fee: ₹${cart.deliveryFee}${cart.isMultiRestaurant && cart.restaurants ? ` (₹30 × ${cart.restaurants.length} kitchens)` : ""}`,
    `**Total payable: ₹${cart.totalAmount}**`,
    cart.budget.withinBudget
      ? `✓ Within your ₹${cart.budget.userBudget} budget.`
      : `⚠ ₹${Math.abs(cart.budget.delta)} above your ₹${cart.budget.userBudget} budget.`,
  ].join("\n");
}

/**
 * Attempts a safe, zero-LLM deterministic fast path for unambiguous read/update
 * commands. All mutations go through PostgreSQL + policy checks and NEVER
 * bypass authorization or checkout confirmation gates.
 */
export async function tryDeterministicFastPath(input: {
  user: User;
  intent: StructuredIntent;
  state: AgentSessionState;
  resolution: ReferenceResolution;
  conflictingAllergens: string[];
  rawText: string;
  messageCount: number;
  voiceMode?: boolean;
}): Promise<FastPathResult> {
  const { user, intent, state, resolution, conflictingAllergens, rawText, messageCount, voiceMode } = input;
  const lang = intent.language;

  // 1. Immediate allergen refusal on explicit add/order request (prevents wasteful menu loops)
  if (
    conflictingAllergens.length > 0 &&
    (intent.intentType === "ADD_TO_CART" ||
      intent.intentType === "PLACE_ORDER" ||
      /\b(add|order|give me|want|mangao|daal)\b/i.test(rawText)) &&
    !/\b(without|free|avoid|nahi|mat|bina|no|allergic|allergy|safe)\b/i.test(rawText)
  ) {
    const list = conflictingAllergens.join(", ");
    const msg =
      lang === "hi"
        ? `मैं इसे कार्ट में नहीं जोड़ सकता — आपके प्रोफ़ाइल में **${list}** से एलर्जी है। क्या आप ${list}-फ़्री सुरक्षित विकल्प देखना चाहेंगे?`
        : lang === "hinglish"
          ? `Main yeh add nahi kar sakta — aapki profile mein **${list}** allergy blocked hai. Kya main ${list}-free safe options dikhaoon?`
          : `I can't add that item — **${list}** is blocked by your allergen safety profile. Would you like safe ${list}-free alternatives instead?`;
    return {
      handled: true,
      pathName: "allergen_preflight_block",
      replyText: msg,
      outcome: "POLICY_BLOCK",
    };
  }

  // 2. Ambiguous quantity on empty cart / missing target clarification
  if (
    (intent.intentType === "UPDATE_QTY" || intent.intentType === "REMOVE_FROM_CART") &&
    resolution.ambiguous &&
    !voiceMode
  ) {
    const clarify = decideClarification(intent, resolution, user);
    if (clarify.shouldClarify && clarify.question) {
      return {
        handled: true,
        pathName: "clarify_missing_target",
        replyText: clarify.question,
        outcome: "CLARIFICATION",
      };
    }
  }

  // Also fast-clarify "make it two" / "order 2" style openers on empty cart
  if (
    messageCount <= 2 &&
    /^(?:make it|order|give me|want)\s+(?:two|2|three|3|double)\b/i.test(rawText.trim())
  ) {
    const cart = await retryReadOnly(() => viewCart(user)).catch(() => null);
    if (cart && cart.items.length === 0) {
      return {
        handled: true,
        pathName: "clarify_empty_cart_qty",
        replyText:
          lang === "hi"
            ? "आपका कार्ट अभी खाली है — कृपया बताएं कि आप किस डिश की दो प्लेट ऑर्डर करना चाहते हैं?"
            : lang === "hinglish"
              ? "Aapka cart abhi khaali hai — kaunsi dish ke 2 order karne hain?"
              : "Your cart is currently empty — which dish would you like two of?",
        outcome: "CLARIFICATION",
      };
    }
  }

  // 3. Deterministic View Cart / Calculate Total (0 LLM calls)
  if (
    (intent.intentType === "VIEW_CART" || intent.intentType === "CALCULATE_TOTAL") &&
    intent.confidence >= 0.85 &&
    !voiceMode
  ) {
    try {
      const cart = await retryReadOnly(() => viewCart(user));
      return {
        handled: true,
        pathName: "view_cart",
        toolName: "view_cart",
        toolResult: { ok: true, cart },
        replyText: formatCartSummary(cart, lang),
        outcome: "VERIFIED",
      };
    } catch (err) {
      const classified = classifyAgentFailure(err);
      return {
        handled: true,
        pathName: "view_cart_error",
        replyText: classified.userSafeMessage,
        outcome: "ERROR",
      };
    }
  }

  // 4. Deterministic Track Known Order (0 LLM calls)
  if (
    intent.intentType === "TRACK_ORDER" &&
    resolution.resolvedOrderId &&
    !voiceMode
  ) {
    try {
      const tracking = await retryReadOnly(() =>
        trackOrder(user, { orderId: resolution.resolvedOrderId! }),
      );
      recordDisplayedResults(state, { orderIds: [tracking.order_id] });
      const msg =
        tracking.status === "DELIVERED" || tracking.status === "CANCELLED"
          ? `Order **${tracking.order_id}** from **${tracking.restaurant.name}** is **${tracking.status}** (Total: ₹${tracking.totalAmount}).`
          : `Order **${tracking.order_id}** from **${tracking.restaurant.name}** is currently **${tracking.status}** with an estimated **${tracking.remainingEtaMinutes} min** remaining (Total: ₹${tracking.totalAmount}).`;
      return {
        handled: true,
        pathName: "track_order",
        toolName: "track_order",
        toolResult: { ok: true, tracking },
        replyText: msg,
        outcome: "VERIFIED",
      };
    } catch (err) {
      if (err instanceof CommerceError) {
        return {
          handled: true,
          pathName: "track_order_not_found",
          toolName: "track_order",
          toolResult: { ok: false, error: err.code, message: err.message },
          replyText: err.message,
          outcome: "POLICY_BLOCK",
        };
      }
      return { handled: false };
    }
  }

  // 5. Deterministic Check Restaurant Availability (explicit Rxxx ID or resolved displayed restaurant)
  if (
    intent.intentType === "CHECK_AVAILABILITY" &&
    !voiceMode &&
    (intent.restaurantReferences[0] || resolution.resolvedRestaurant?.restaurantId)
  ) {
    const rid = intent.restaurantReferences[0] ?? resolution.resolvedRestaurant!.restaurantId;
    try {
      const rest = await retryReadOnly(() =>
        prisma.restaurant.findUnique({
          where: { id: rid },
          select: { id: true, name: true, isOpen: true, openHours: true, isSuspended: true, isDemo: true, isDemoTemplate: true },
        }),
      );
      if (!rest || rest.isDemo || rest.isDemoTemplate) {
        return {
          handled: true,
          pathName: "check_availability_missing",
          replyText: `I couldn't find restaurant **${rid}**.`,
          outcome: "POLICY_BLOCK",
        };
      }
      const safeName = sanitizeDescription(rest.name);
      const statusText = rest.isSuspended
        ? `**${safeName}** (${rest.id}) is currently suspended and cannot accept orders.`
        : rest.isOpen
          ? `Yes — **${safeName}** (${rest.id}) is **OPEN** right now (Hours: ${rest.openHours}).`
          : `No — **${safeName}** (${rest.id}) is currently **CLOSED** (Hours: ${rest.openHours}).`;
      return {
        handled: true,
        pathName: "check_availability",
        replyText: statusText,
        outcome: "VERIFIED",
      };
    } catch {
      return { handled: false };
    }
  }

  // 6. Deterministic unambiguous cart quantity update / item removal
  if (
    (intent.intentType === "UPDATE_QTY" || intent.intentType === "REMOVE_FROM_CART") &&
    !resolution.ambiguous &&
    resolution.resolvedDish &&
    !voiceMode
  ) {
    const targetDishId = resolution.resolvedDish.dishId;
    const nextQty =
      intent.intentType === "REMOVE_FROM_CART"
        ? 0
        : intent.quantity !== undefined
          ? Math.max(0, Math.min(20, intent.quantity))
          : null;

    if (nextQty !== null) {
      try {
        const cartRow = await prisma.cart.findUnique({
          where: { userId: user.id },
          include: { items: true },
        });
        const existing = cartRow?.items.find((i) => i.dishId === targetDishId);
        if (cartRow && existing) {
          if (nextQty === 0) {
            await prisma.cartItem.deleteMany({
              where: { cartId: cartRow.id, dishId: targetDishId },
            });
            const remaining = await prisma.cartItem.findFirst({
              where: { cartId: cartRow.id },
              include: { dish: { select: { restaurantId: true } } },
              orderBy: [{ dish: { restaurantId: "asc" } }, { dishId: "asc" }],
            });
            await prisma.cart.update({
              where: { id: cartRow.id },
              data: { restaurantId: remaining?.dish.restaurantId ?? null },
            });
          } else {
            await prisma.cartItem.update({
              where: { id: existing.id },
              data: { quantity: nextQty },
            });
          }
          invalidatePreviewIfChanged(state, { forceInvalidate: true });
          const updatedCart = await viewCart(user);
          return {
            handled: true,
            pathName: nextQty === 0 ? "remove_cart_item" : "update_cart_qty",
            toolName: "view_cart",
            toolResult: { ok: true, cart: updatedCart },
            replyText:
              nextQty === 0
                ? `Removed **${resolution.resolvedDish.name}** from your cart. Previous preview (if any) was cleared.\n\n${formatCartSummary(updatedCart, lang)}`
                : `Updated **${resolution.resolvedDish.name}** to **${nextQty}**. Previous preview (if any) was cleared.\n\n${formatCartSummary(updatedCart, lang)}`,
            outcome: "VERIFIED",
          };
        }
      } catch (err) {
        const classified = classifyAgentFailure(err);
        return {
          handled: true,
          pathName: "mutate_cart_error",
          replyText: classified.userSafeMessage,
          outcome: "ERROR",
        };
      }
    }
  }

  return { handled: false };
}
