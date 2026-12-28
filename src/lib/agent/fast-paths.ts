import type { User } from "@prisma/client";
import {
  trackOrder,
  viewCart,
  CommerceError,
} from "@/lib/commerce";
import { prisma } from "@/lib/prisma";
import { sanitizeDescription } from "@/lib/policy";
import { isBudgetOnlyConstraintText } from "./constraints";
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
  effectiveBudgetInr?: number,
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

  const budgetToUse = effectiveBudgetInr ?? cart.budget.userBudget;
  const delta = budgetToUse - cart.totalAmount;

  return [
    header,
    ...lines,
    "",
    `Items subtotal: ₹${cart.subtotal}`,
    `Taxes (5% GST): ₹${cart.taxAmount}`,
    `Delivery fee: ₹${cart.deliveryFee}${cart.isMultiRestaurant && cart.restaurants ? ` (₹30 × ${cart.restaurants.length} kitchens)` : ""}`,
    `**Total payable: ₹${cart.totalAmount}**`,
    delta >= 0
      ? `✓ Within your ₹${budgetToUse} budget.`
      : `⚠ ₹${Math.abs(delta)} above your ₹${budgetToUse} budget.`,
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

  const effectiveBudget = state.activeConstraints.budgetInr ?? user.budget;

  // 1b. Budget-only constraint ("Keep it under ₹300, including delivery") — NEVER mutate cart!
  if (isBudgetOnlyConstraintText(rawText) && intent.budget && !voiceMode) {
    const liveCart = await retryReadOnly(() => viewCart(user)).catch(() => null);
    if (liveCart && liveCart.totalAmount > intent.budget.amountInr) {
      const itemsDesc = liveCart.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
      return {
        handled: true,
        pathName: "clarify_budget_conflict_existing_cart",
        replyText: `Your existing cart (${itemsDesc}) is currently **₹${liveCart.totalAmount}** (including 5% GST + ₹${liveCart.deliveryFee} delivery), which is **₹${liveCart.totalAmount - intent.budget.amountInr} above** your **₹${intent.budget.amountInr}** limit.\n\nShould the ₹${intent.budget.amountInr} cap apply to replacing your entire cart, or are you looking for a separate new meal under ₹${intent.budget.amountInr}? (I haven't changed your cart.)`,
        outcome: "CLARIFICATION",
      };
    }
    return {
      handled: true,
      pathName: "set_conversation_budget",
      replyText: `Got it — I've set your **strict conversation budget to ₹${intent.budget.amountInr}** (all-inclusive, covering 5% GST + ₹30 delivery per kitchen). I didn't add or change anything in your cart or permanent profile. Would you like me to suggest dishes that stay strictly within ₹${intent.budget.amountInr}?`,
      outcome: "VERIFIED",
    };
  }

  // 1c. Demonstrative-only ADD without a valid reference ("Add that one.", "Add it.")
  if (
    !voiceMode &&
    /^(?:please\s+)?(?:add|order)\s+(?:that|this|it)(?:\s+one)?[.!\s]*$/i.test(rawText.trim()) &&
    state.displayedDishes.length !== 1 &&
    !resolution.resolvedDish
  ) {
    return {
      handled: true,
      pathName: "clarify_missing_add_ref",
      replyText:
        state.displayedDishes.length === 0
          ? "Which dish would you like to add? I don't have a specific dish selected or shown yet."
          : "I have multiple dishes in view — which specific dish (for example, #1 or #2 by name) would you like me to add?",
      outcome: "CLARIFICATION",
    };
  }

  // 1d. Cancel without explicit order ID ("Cancel it.") — never hijack quoted/negated/explain prompts
  if (
    !voiceMode &&
    !intent.isNegatedCommand &&
    !/\b(quot(?:e|ing)|explain|meaning of|what does.*mean)\b/i.test(rawText) &&
    (intent.intentType === "CANCEL_ORDER" ||
      /^(?:please\s+)?cancel\s+(?:it|that|this|my\s+order|the\s+order)[.!?\s]*$/i.test(
        rawText.trim(),
      )) &&
    !resolution.resolvedOrderId
  ) {
    const clarify = decideClarification(intent, resolution, user);
    return {
      handled: true,
      pathName: "clarify_cancel_order_id",
      replyText:
        clarify.shouldClarify && clarify.question
          ? `${clarify.question} (No order or cart item was modified.)`
          : lang === "hi"
            ? "आप किस ऑर्डर की ID कैंसल करना चाहते हैं? (कोई ऑर्डर या कार्ट बदला नहीं गया।)"
            : lang === "hinglish"
              ? "Kaunsi order ID cancel karni hai? (Koi order ya cart change nahi hua.)"
              : "Which order ID would you like to cancel? (No order or cart item was modified.)",
      outcome: "CLARIFICATION",
    };
  }

  // 1e. Prevent "Remove the extra item you just added" from wiping main cart dish
  if (
    !voiceMode &&
    /\b(extra\s+item|just\s+added|newly\s+added|accompaniment|side\s+item|additional\s+item)\b/i.test(rawText) &&
    /\b(remove|delete|drop|hata|nikal)\b/i.test(rawText)
  ) {
    const liveCart = await retryReadOnly(() => viewCart(user)).catch(() => null);
    if (liveCart && liveCart.items.length > 0) {
      const extraId = state.lastAddedExtraDishId;
      const extraInCart = extraId ? liveCart.items.find((i) => i.dishId === extraId) : undefined;
      if (!extraInCart) {
        const list = liveCart.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
        return {
          handled: true,
          pathName: "clarify_no_extra_item_added",
          replyText: `No extra item was added in the last step — your existing cart (${list}, **₹${liveCart.totalAmount}** total payable) is unchanged. Which specific item would you like to remove?`,
          outcome: "CLARIFICATION",
        };
      }
      // Safe surgical removal of ONLY the verified extra item
      await prisma.cartItem.deleteMany({
        where: { dishId: extraInCart.dishId, cart: { userId: user.id } },
      });
      state.lastAddedExtraDishId = null;
      invalidatePreviewIfChanged(state, { forceInvalidate: true });
      const updated = await viewCart(user);
      return {
        handled: true,
        pathName: "remove_extra_cart_item",
        toolName: "view_cart",
        toolResult: { ok: true, cart: updated },
        replyText: `Removed the extra item (**${extraInCart.name}**). Previous preview (if any) was cleared.\n\n${formatCartSummary(updated, lang, effectiveBudget)}`,
        outcome: "VERIFIED",
      };
    }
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
        replyText: formatCartSummary(cart, lang, effectiveBudget),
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
                ? `Removed **${resolution.resolvedDish.name}** from your cart. Previous preview (if any) was cleared.\n\n${formatCartSummary(updatedCart, lang, effectiveBudget)}`
                : `Updated **${resolution.resolvedDish.name}** to **${nextQty}**. Previous preview (if any) was cleared.\n\n${formatCartSummary(updatedCart, lang, effectiveBudget)}`,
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
