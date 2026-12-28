import { validateDishForUser } from "@/lib/policy";
import { estimateDishNutrition } from "@/lib/intelligence";
import {
  computeGstPaise,
  computeUnifiedTotals,
  DELIVERY_FEE_PER_KITCHEN_PAISE,
  inrToPaise,
  paiseToInrRounded,
} from "@/lib/pricing";
import type { Diet, VegType } from "@prisma/client";
import type { StructuredIntent } from "./intent";
import type { ReferenceResolution } from "./state";

const TAX_RATE = 0.05;
const DELIVERY_FEE_PER_RESTAURANT = 30;

export interface PlannableDish {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
  spiceLevel: number;
  isAvailable: boolean;
  isOpen: boolean;
  fitnessTags: string[];
}

export interface PlanParticipant {
  name: string;
  diet: Diet;
  allergens: string[];
}

export interface PlannedSelection {
  participantName: string;
  dish: PlannableDish;
  estimatedKcalLabel: string;
  proteinOriented: boolean;
}

export type OptimizerStatus =
  | "PROVEN_OPTIMAL"
  | "FEASIBLE"
  | "INFEASIBLE"
  | "SEARCH_LIMIT_REACHED";

export interface MealPlanResult {
  status: OptimizerStatus;
  feasible: boolean;
  selections: PlannedSelection[];
  uniqueRestaurants: Array<{ id: string; name: string }>;
  subtotalInr: number;
  taxInr: number;
  deliveryFeeInr: number;
  discountInr: number;
  payableTotalInr: number;
  maxEtaMinutes: number;
  budgetInr: number;
  blockingConstraints: Array<
    "BUDGET" | "ALLERGEN" | "DIET" | "ETA" | "AVAILABILITY"
  >;
  explanation: string;
  relaxableSoftPreferences: string[];
  disclaimer: string;
  nodesVisited: number;
  optimizerMs: number;
  isEstimatedQuote: true;
}

/**
 * Computes exact final payable amount including 5% GST, ₹30 delivery per unique
 * restaurant kitchen, and any discount. Never confuses dish subtotal with payable total.
 */
export function computeExactPayable(
  dishes: Array<{ restaurantId: string; price: number }>,
  discountInr = 0,
): {
  subtotalInr: number;
  taxInr: number;
  deliveryFeeInr: number;
  discountInr: number;
  payableTotalInr: number;
  uniqueRestaurantCount: number;
} {
  const unified = computeUnifiedTotals(
    dishes.map((d) => ({
      restaurantId: d.restaurantId,
      basePriceInr: d.price,
      quantity: 1,
    })),
    { discountPaise: inrToPaise(discountInr) },
  );
  return {
    subtotalInr: unified.subtotalInr,
    taxInr: unified.taxInr,
    deliveryFeeInr: unified.deliveryFeeInr,
    discountInr: unified.discountInr,
    payableTotalInr: unified.totalPayableInr,
    uniqueRestaurantCount: unified.uniqueRestaurantCount,
  };
}

function scoreDishForGoal(
  dish: PlannableDish,
  goal?: "high_protein" | "calorie_deficit" | "balanced",
): number {
  const est = estimateDishNutrition(dish);
  let score = dish.rating * 12;
  if (goal === "high_protein") {
    if (dish.fitnessTags.includes("high_protein") || est.proteinNote) score += 28;
    if (/paneer|dal|chana|rajma|soy|tofu|egg|chicken|fish|prawn|tikka/i.test(dish.name)) score += 16;
    if (/custard|gulab|rasmalai|pani puri|brownie/i.test(dish.name)) score -= 30;
  } else if (goal === "calorie_deficit") {
    if (dish.fitnessTags.includes("light_meal") || est.maxKcal <= 360) score += 26;
    score -= Math.max(0, (est.maxKcal - 400) / 20);
  }
  // Favor faster prep/ETA slightly
  score += Math.max(0, 60 - dish.etaMinutes) * 0.25;
  return score;
}

const DIET_STRICTNESS_RANK: Record<Diet, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

/**
 * Returns the stricter of two diets (jain > veg > eggetarian > nonveg) so
 * merging an authenticated user's diet with an explicit participant diet can
 * NEVER silently weaken a stricter requirement (e.g., jain -> veg).
 */
export function stricterDiet(a: Diet, b: Diet): Diet {
  return DIET_STRICTNESS_RANK[a] >= DIET_STRICTNESS_RANK[b] ? a : b;
}

/**
 * Independent post-solver invariant validator. Guarantees a plan can NEVER be
 * returned as FEASIBLE or PROVEN_OPTIMAL if any selected dish violates open,
 * availability, diet, allergen, ETA, or strict-budget constraints.
 */
export function validateMealPlanInvariants(
  selections: PlannedSelection[],
  participants: PlanParticipant[],
  budgetInr: number,
  maxEtaMinutes?: number,
  discountInr = 0,
): { valid: boolean; violations: string[] } {
  const violations: string[] = [];
  if (selections.length !== participants.length) {
    violations.push(`ASSIGNMENT_COUNT_MISMATCH: expected ${participants.length}, got ${selections.length}`);
  }
  for (let i = 0; i < Math.min(selections.length, participants.length); i++) {
    const sel = selections[i]!;
    const p = participants[i]!;
    if (!sel.dish.isOpen) violations.push(`CLOSED_RESTAURANT: ${sel.dish.id} (${sel.dish.restaurantId})`);
    if (!sel.dish.isAvailable) violations.push(`UNAVAILABLE_DISH: ${sel.dish.id}`);
    const check = validateDishForUser(sel.dish, { diet: p.diet, allergens: p.allergens });
    if (!check.allowed) {
      violations.push(`POLICY_VIOLATION: ${p.name} -> ${sel.dish.id} (${check.code}: ${check.reason})`);
    }
    if (maxEtaMinutes !== undefined && sel.dish.etaMinutes > maxEtaMinutes) {
      violations.push(`ETA_EXCEEDED: ${sel.dish.id} (${sel.dish.etaMinutes}m > ${maxEtaMinutes}m)`);
    }
  }
  const totals = computeExactPayable(selections.map((s) => s.dish), discountInr);
  if (totals.payableTotalInr > budgetInr) {
    violations.push(`BUDGET_EXCEEDED: ₹${totals.payableTotalInr} > ₹${budgetInr}`);
  }
  return { valid: violations.length === 0, violations };
}

/**
 * Deterministic bounded meal-combination optimizer supporting:
 * - Maximum total payable budget (INCLUDING exact 5% GST + ₹30/kitchen delivery)
 * - Multiple participants with individual diets & allergen hard blocks
 * - Nutrition preferences (`high_protein`, `calorie_deficit`, `balanced`)
 * - Delivery deadlines (`maxEtaMinutes`)
 * - Multi-restaurant vs same-restaurant optimization
 *
 * HARD SAFETY RULE: When infeasible, NEVER recommends relaxing an allergen restriction.
 */
export function planOptimalMealCombo(input: {
  catalog: PlannableDish[];
  participants: PlanParticipant[];
  budgetInr: number;
  nutritionGoal?: "high_protein" | "calorie_deficit" | "balanced";
  maxEtaMinutes?: number;
  discountInr?: number;
  maxCandidatesPerPerson?: number;
}): MealPlanResult {
  const optStart = Date.now();
  const disclaimer =
    "Estimated quote includes items + 5% GST + ₹30 delivery per unique restaurant (excludes optional platform/cutlery fees and wallet credits). Final payable is always revalidated at preview/checkout. Nutrition values are illustrative heuristic estimates only.";
  const maxPerPerson = Math.min(12, Math.max(4, input.maxCandidatesPerPerson ?? 8));
  const discountInr = input.discountInr ?? 0;

  if (input.participants.length === 0 || input.catalog.length === 0) {
    return {
      status: "INFEASIBLE",
      feasible: false,
      selections: [],
      uniqueRestaurants: [],
      subtotalInr: 0,
      taxInr: 0,
      deliveryFeeInr: 0,
      discountInr: 0,
      payableTotalInr: 0,
      maxEtaMinutes: 0,
      budgetInr: input.budgetInr,
      blockingConstraints: ["AVAILABILITY"],
      explanation: "No open available dishes match the request right now.",
      relaxableSoftPreferences: ["Try expanding search criteria or city."],
      disclaimer,
      nodesVisited: 0,
      optimizerMs: Date.now() - optStart,
      isEstimatedQuote: true,
    };
  }

  // Track which hard constraints eliminate candidates so infeasible explanations are exact
  const blockers = new Set<"BUDGET" | "ALLERGEN" | "DIET" | "ETA" | "AVAILABILITY">();
  const candidatesByPerson: PlannableDish[][] = [];
  let candidatesTruncated = false;

  for (const p of input.participants) {
    const openAvail = input.catalog.filter((d) => d.isOpen && d.isAvailable);
    if (openAvail.length === 0) {
      blockers.add("AVAILABILITY");
      candidatesByPerson.push([]);
      continue;
    }

    const dietSafe = openAvail.filter(
      (d) => validateDishForUser(d, { diet: p.diet, allergens: [] }).allowed,
    );
    if (dietSafe.length === 0) {
      blockers.add("DIET");
      candidatesByPerson.push([]);
      continue;
    }

    const allergenSafe = dietSafe.filter(
      (d) => validateDishForUser(d, { diet: p.diet, allergens: p.allergens }).allowed,
    );
    if (allergenSafe.length === 0) {
      blockers.add("ALLERGEN");
      candidatesByPerson.push([]);
      continue;
    }

    const etaSafe = input.maxEtaMinutes
      ? allergenSafe.filter((d) => d.etaMinutes <= input.maxEtaMinutes!)
      : allergenSafe;
    if (etaSafe.length === 0) {
      blockers.add("ETA");
      candidatesByPerson.push([]);
      continue;
    }

    if (etaSafe.length > maxPerPerson) {
      candidatesTruncated = true;
    }

    // Score & keep top balanced candidates (include cheapest options to improve budget feasibility)
    const byScore = [...etaSafe].sort(
      (a, b) => scoreDishForGoal(b, input.nutritionGoal) - scoreDishForGoal(a, input.nutritionGoal),
    );
    const byPrice = [...etaSafe].sort((a, b) => a.price - b.price);
    const merged = new Map<string, PlannableDish>();
    for (const d of byPrice.slice(0, Math.ceil(maxPerPerson / 2))) merged.set(d.id, d);
    for (const d of byScore) {
      if (merged.size >= maxPerPerson) break;
      merged.set(d.id, d);
    }
    candidatesByPerson.push(Array.from(merged.values()));
  }

  // Bounded DFS with branch-and-bound pruning for exact payable budget
  if (candidatesByPerson.some((list) => list.length === 0)) {
    const blockingList = Array.from(blockers);
    const relaxable: string[] = [];
    if (blockers.has("ETA")) relaxable.push("Relax the delivery time deadline");
    if (blockers.has("AVAILABILITY")) relaxable.push("Try another open restaurant or cuisine");
    if (blockers.has("DIET")) relaxable.push("Confirm if a different dietary option is intended");
    // HARD SAFETY: NEVER recommend relaxing an allergen restriction!
    return {
      status: "INFEASIBLE",
      feasible: false,
      selections: [],
      uniqueRestaurants: [],
      subtotalInr: 0,
      taxInr: 0,
      deliveryFeeInr: 0,
      discountInr: 0,
      payableTotalInr: 0,
      maxEtaMinutes: 0,
      budgetInr: input.budgetInr,
      blockingConstraints: blockingList.length > 0 ? blockingList : ["AVAILABILITY"],
      explanation: `Could not build a safe combo because of: ${blockingList.join(", ")}. Allergen protections are strictly enforced and will not be relaxed.`,
      relaxableSoftPreferences: relaxable,
      disclaimer,
      nodesVisited: 0,
      optimizerMs: Date.now() - optStart,
      isEstimatedQuote: true,
    };
  }

  let bestCombo: PlannableDish[] | null = null;
  let bestScore = -Infinity;
  let bestPayable = Infinity;
  let visited = 0;
  const MAX_NODES = 1200;
  const DEADLINE_MS = 120;
  let timedOut = false;
  let nodeLimitHit = false;

  const chosen: PlannableDish[] = [];

  const dfs = (idx: number, runningSubtotalPaise: number) => {
    if (visited >= MAX_NODES) {
      nodeLimitHit = true;
      return;
    }
    if ((visited & 63) === 0 && Date.now() - optStart > DEADLINE_MS) {
      timedOut = true;
      return;
    }
    visited += 1;

    if (idx === input.participants.length) {
      const totals = computeExactPayable(chosen, discountInr);
      if (totals.payableTotalInr > input.budgetInr) return;

      // Prefer same-restaurant savings + high goal score
      const rawGoalScore = chosen.reduce(
        (s, d) => s + scoreDishForGoal(d, input.nutritionGoal),
        0,
      );
      const consolidationBonus = totals.uniqueRestaurantCount === 1 ? 10 : 0;
      const comboScore = rawGoalScore + consolidationBonus;

      if (
        comboScore > bestScore ||
        (comboScore === bestScore && totals.payableTotalInr < bestPayable)
      ) {
        bestScore = comboScore;
        bestPayable = totals.payableTotalInr;
        bestCombo = [...chosen];
      }
      return;
    }

    // Exact integer-paise lower-bound prune (1 kitchen minimum delivery + exact 5% GST)
    const minRemainingPaise = candidatesByPerson
      .slice(idx)
      .reduce((s, list) => s + Math.min(...list.map((d) => inrToPaise(d.price))), 0);
    const minSubPaise = runningSubtotalPaise + minRemainingPaise;
    const minDiscountPaise = Math.min(inrToPaise(discountInr), minSubPaise);
    const minPossiblePayableInr =
      paiseToInrRounded(minSubPaise) +
      paiseToInrRounded(computeGstPaise(minSubPaise)) +
      paiseToInrRounded(DELIVERY_FEE_PER_KITCHEN_PAISE) -
      paiseToInrRounded(minDiscountPaise);
    if (minPossiblePayableInr > input.budgetInr) return;

    for (const dish of candidatesByPerson[idx]!) {
      chosen.push(dish);
      dfs(idx + 1, runningSubtotalPaise + inrToPaise(dish.price));
      chosen.pop();
    }
  };

  dfs(0, 0);

  const searchTruncated = timedOut || nodeLimitHit;

  if (!bestCombo) {
    const cheapestEach = candidatesByPerson.map((list) =>
      [...list].sort((a, b) => a.price - b.price)[0]!,
    );
    const minTotals = computeExactPayable(cheapestEach, discountInr);
    if (searchTruncated) {
      return {
        status: "SEARCH_LIMIT_REACHED",
        feasible: false,
        selections: [],
        uniqueRestaurants: [],
        subtotalInr: minTotals.subtotalInr,
        taxInr: minTotals.taxInr,
        deliveryFeeInr: minTotals.deliveryFeeInr,
        discountInr: minTotals.discountInr,
        payableTotalInr: minTotals.payableTotalInr,
        maxEtaMinutes: Math.max(...cheapestEach.map((d) => d.etaMinutes)),
        budgetInr: input.budgetInr,
        blockingConstraints: [],
        explanation: `Search reached its execution limit (${visited} nodes, ${Date.now() - optStart}ms) before proving feasibility for ₹${input.budgetInr}. Try narrowing cuisine or increasing the budget.`,
        relaxableSoftPreferences: ["Narrow search by cuisine", "Reduce participant count per query"],
        disclaimer,
        nodesVisited: visited,
        optimizerMs: Date.now() - optStart,
        isEstimatedQuote: true,
      };
    }
    return {
      status: candidatesTruncated ? "SEARCH_LIMIT_REACHED" : "INFEASIBLE",
      feasible: false,
      selections: [],
      uniqueRestaurants: [],
      subtotalInr: minTotals.subtotalInr,
      taxInr: minTotals.taxInr,
      deliveryFeeInr: minTotals.deliveryFeeInr,
      discountInr: minTotals.discountInr,
      payableTotalInr: minTotals.payableTotalInr,
      maxEtaMinutes: Math.max(...cheapestEach.map((d) => d.etaMinutes)),
      budgetInr: input.budgetInr,
      blockingConstraints: ["BUDGET"],
      explanation: `No safe combo fits within your strict payable budget of ₹${input.budgetInr}. The lowest safe combination totals ₹${minTotals.payableTotalInr} (items ₹${minTotals.subtotalInr} + GST ₹${minTotals.taxInr} + delivery ₹${minTotals.deliveryFeeInr}).${candidatesTruncated ? " (Evaluated top bounded candidate pool.)" : ""}`,
      relaxableSoftPreferences: [
        `Increase budget to at least ₹${minTotals.payableTotalInr}`,
        "Pick all items from the same restaurant to save ₹30 per extra kitchen",
        ...(input.maxEtaMinutes ? ["Relax the delivery time deadline"] : []),
      ],
      disclaimer,
      nodesVisited: visited,
      optimizerMs: Date.now() - optStart,
      isEstimatedQuote: true,
    };
  }

  const finalDishes = bestCombo as PlannableDish[];
  const totals = computeExactPayable(finalDishes, discountInr);
  const uniqueMap = new Map<string, string>();
  for (const d of finalDishes) uniqueMap.set(d.restaurantId, d.restaurantName);

  const selections: PlannedSelection[] = finalDishes.map((dish, idx) => {
    const est = estimateDishNutrition(dish);
    return {
      participantName: input.participants[idx]!.name,
      dish,
      estimatedKcalLabel: est.kcalLabel,
      proteinOriented: Boolean(est.proteinNote),
    };
  });

  const invariantCheck = validateMealPlanInvariants(
    selections,
    input.participants,
    input.budgetInr,
    input.maxEtaMinutes,
    discountInr,
  );
  if (!invariantCheck.valid) {
    return {
      status: "INFEASIBLE",
      feasible: false,
      selections: [],
      uniqueRestaurants: [],
      subtotalInr: 0,
      taxInr: 0,
      deliveryFeeInr: 0,
      discountInr: 0,
      payableTotalInr: 0,
      maxEtaMinutes: 0,
      budgetInr: input.budgetInr,
      blockingConstraints: ["DIET", "ALLERGEN"],
      explanation: `Plan rejected by post-solver safety invariant validator: ${invariantCheck.violations.join("; ")}`,
      relaxableSoftPreferences: [],
      disclaimer,
      nodesVisited: visited,
      optimizerMs: Date.now() - optStart,
      isEstimatedQuote: true,
    };
  }

  const status: OptimizerStatus =
    !searchTruncated && !candidatesTruncated ? "PROVEN_OPTIMAL" : "FEASIBLE";

  return {
    status,
    feasible: true,
    selections,
    uniqueRestaurants: Array.from(uniqueMap.entries()).map(([id, name]) => ({
      id,
      name,
    })),
    subtotalInr: totals.subtotalInr,
    taxInr: totals.taxInr,
    deliveryFeeInr: totals.deliveryFeeInr,
    discountInr: totals.discountInr,
    payableTotalInr: totals.payableTotalInr,
    maxEtaMinutes: Math.max(...finalDishes.map((d) => d.etaMinutes)),
    budgetInr: input.budgetInr,
    blockingConstraints: [],
    explanation: `Optimized ${selections.length}-item combo across ${totals.uniqueRestaurantCount} ${totals.uniqueRestaurantCount === 1 ? "kitchen" : "kitchens"} for est. ₹${totals.payableTotalInr} payable (items ₹${totals.subtotalInr} + GST ₹${totals.taxInr} + delivery ₹${totals.deliveryFeeInr}${totals.discountInr > 0 ? ` - discount ₹${totals.discountInr}` : ""}). [${status}]`,
    relaxableSoftPreferences: [],
    disclaimer,
    nodesVisited: visited,
    optimizerMs: Date.now() - optStart,
    isEstimatedQuote: true,
  };
}

export interface ClarificationDecision {
  shouldClarify: boolean;
  question?: string;
  missingField?: string;
}

/**
 * Smart clarification engine: asks ONE concise question only when genuinely
 * needed, never asking redundantly when profile/session state already supplies the answer.
 */
export function decideClarification(
  intent: StructuredIntent,
  resolution: ReferenceResolution,
  userProfile: { city?: string; diet?: string; budget?: number },
): ClarificationDecision {
  const lang = intent.language;

  if (intent.intentType === "UPDATE_QTY" && resolution.ambiguous) {
    return {
      shouldClarify: true,
      missingField: "dishReference",
      question:
        lang === "hi"
          ? "कृपया बताएं किस डिश की मात्रा बदलनी है?"
          : lang === "hinglish"
            ? "Kaunsi dish ki quantity change karni hai?"
            : "Which dish would you like to update the quantity for?",
    };
  }

  if (intent.intentType === "REMOVE_FROM_CART" && resolution.ambiguous) {
    return {
      shouldClarify: true,
      missingField: "dishReference",
      question:
        lang === "hi"
          ? "आप कार्ट से कौन सी डिश हटाना चाहते हैं?"
          : lang === "hinglish"
            ? "Cart se kaunsi dish hatani hai?"
            : "Which dish would you like to remove from your cart?",
    };
  }

  if (intent.intentType === "CANCEL_ORDER" && !resolution.resolvedOrderId) {
    return {
      shouldClarify: true,
      missingField: "orderId",
      question:
        lang === "hi"
          ? "कृपया उस ऑर्डर की ID बताएं जिसे आप कैंसल करना चाहते हैं?"
          : lang === "hinglish"
            ? "Kaunsi order ID cancel karni hai?"
            : "Which order ID would you like to cancel?",
    };
  }

  if (intent.intentType === "PLACE_ORDER") {
    return {
      shouldClarify: true,
      missingField: "explicit_confirmation",
      question:
        lang === "hi"
          ? "ऑर्डर देने से पहले कृपया अपना प्रीव्यू सारांश और डिलीवरी पता कन्फर्म करें।"
          : lang === "hinglish"
            ? "Order place karne se pehle please preview summary aur delivery address confirm kar dein."
            : "Before placing the order, please confirm your order preview summary and delivery address.",
    };
  }

  if (
    intent.intentType === "SEARCH_FOOD" &&
    intent.ambiguity.missingFields.includes("cuisine_or_mood") &&
    !userProfile.diet
  ) {
    return {
      shouldClarify: true,
      missingField: "cuisine_or_mood",
      question:
        lang === "hi"
          ? "आज आप किस तरह का खाना पसंद करेंगे — जैसे बिरयानी, साउथ इंडियन या कुछ हल्का?"
          : lang === "hinglish"
            ? "Aaj kya mood hai — biryani, South Indian, ya kuch light?"
            : "What are you in the mood for today — biryani, South Indian, or something light?",
    };
  }

  if (intent.intentType === "UPDATE_BUDGET" && !intent.budget) {
    return {
      shouldClarify: true,
      missingField: "budget.amountInr",
      question:
        lang === "hi"
          ? "आप अपना नया बजट कितने रुपये रखना चाहते हैं?"
          : lang === "hinglish"
            ? "Aap apna naya budget kitne rupees rakhna chahte hain?"
            : "What budget amount (in ₹) would you like me to set?",
    };
  }

  return { shouldClarify: false };
}
