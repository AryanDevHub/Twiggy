import type { OrderRecord } from "@/types/twiggy";

export type FuelMode = "pre_workout" | "post_workout" | "running" | "yoga_rest";
export type MoodMode =
  | "rainy_cozy"
  | "tired_comfort"
  | "spicy_craving"
  | "light_fresh";
export type LanguagePref = "auto" | "en" | "hinglish" | "hi";
export type DetectedLanguage = "en" | "hinglish" | "hi";

export interface CompanionContext {
  fuelMode?: FuelMode | null;
  moodMode?: MoodMode | null;
  targetArrivalMins?: number | null;
  caloriesConsumed?: number | null;
  caloriesRemaining?: number | null;
}

export interface EstimatedNutrition {
  minKcal: number;
  maxKcal: number;
  kcalLabel: string;
  proteinNote: string | null;
  disclaimer: string;
}

export interface TasteMemorySummary {
  orderCount: number;
  favoriteRestaurant: { id: string; name: string } | null;
  usualItems: Array<{ dishId: string; name: string; count: number }>;
  typicalBudgetMin: number | null;
  typicalBudgetMax: number | null;
  lastOrderSummary: string | null;
}

const HINGLISH_MARKERS = [
  /\b(kya|chahiye|dikhao|batao|karo|karna|hai|hain|mein|ke|ka|ki|ko|se|aur|ya|bhai|yaar|aaj|kal|baad|andar|upar|kam|zyada|accha|achha|bhook|bhuk|bhut|bhadiya|khana|baarish|barish|thaka|garmi|sardi|halka|garam|teekha|meetha|wahi|mera|meri|mere|hoon|hun|raha|rahi|badha|badhao|hata|hatao|daal|daalo|dusra|pichla|paanch|hazaar|hazar|sau|sasta|mehnga|kitni|kitne|kholo|wala|wali|wale|kahan|pahucha|gaya|gayi|tumhara|apna)\b/i,
];

/**
 * Deterministic language detector distinguishing Devanagari Hindi,
 * Romanized Hinglish, and English.
 */
export function detectLanguage(text: string): DetectedLanguage {
  const s = (text ?? "").trim();
  if (!s) return "en";

  // Devanagari Unicode block: U+0900–U+097F
  if (/[\u0900-\u097F]/.test(s)) {
    return "hi";
  }

  let hits = 0;
  for (const re of HINGLISH_MARKERS) {
    const matches = s.match(new RegExp(re.source, "gi"));
    if (matches) hits += matches.length;
  }

  if (hits >= 1) return "hinglish";
  return "en";
}

export function resolveReplyLanguage(
  pref: LanguagePref | undefined,
  latestUserText: string,
): DetectedLanguage {
  if (pref && pref !== "auto") return pref;
  return detectLanguage(latestUserText);
}

/**
 * Returns clearly labeled *illustrative* approximate calorie ranges
 * based on dish name heuristics — NEVER claimed as lab-verified nutrition.
 */
export function estimateDishNutrition(dish: {
  name: string;
  vegType: string;
  price?: number;
  fitnessTags?: string[];
}): EstimatedNutrition {
  const n = dish.name.toLowerCase();
  let minKcal = 320;
  let maxKcal = 460;
  let proteinNote: string | null = null;

  if (/biryani/.test(n)) {
    minKcal = 560;
    maxKcal = 760;
    if (/chicken|mutton|egg|paneer/.test(n)) proteinNote = "protein-oriented";
  } else if (/salad|sprouts|quinoa/.test(n)) {
    minKcal = 180;
    maxKcal = 290;
    if (/paneer|chicken|sprouts|quinoa/.test(n)) proteinNote = "protein-oriented";
  } else if (/idli|upma|khichdi|poha/.test(n)) {
    minKcal = 220;
    maxKcal = 340;
  } else if (/dosa|vada|paratha|bhature|chole/.test(n)) {
    minKcal = 340;
    maxKcal = 520;
  } else if (/tikka|tandoori|grilled|kebab|roll/.test(n)) {
    minKcal = 320;
    maxKcal = 470;
    proteinNote = "protein-oriented";
  } else if (/paneer|chicken|mutton|fish|prawn|crab|rogan|egg|dal/.test(n)) {
    minKcal = 360;
    maxKcal = 540;
    proteinNote = "protein-oriented";
  } else if (/brownie|gulab|rasmalai|custard|chikki|dessert/.test(n)) {
    minKcal = 260;
    maxKcal = 420;
  } else if (/noodle|fried rice|manchurian/.test(n)) {
    minKcal = 400;
    maxKcal = 580;
  } else if (/pani puri|bhel|chaat|vada pav|dabeli|pav bhaji/.test(n)) {
    minKcal = 260;
    maxKcal = 440;
  } else if (/thali/.test(n)) {
    minKcal = 520;
    maxKcal = 720;
    proteinNote = "balanced plate";
  }

  // Adjust slightly for portion keywords
  if (/\(large\)|\(combo\)/i.test(dish.name)) {
    minKcal = Math.round(minKcal * 1.18);
    maxKcal = Math.round(maxKcal * 1.22);
  }

  if (
    !proteinNote &&
    (dish.fitnessTags ?? []).includes("high_protein")
  ) {
    proteinNote = "protein-oriented";
  }

  return {
    minKcal,
    maxKcal,
    kcalLabel: `~${minKcal}–${maxKcal} kcal est.`,
    proteinNote,
    disclaimer: "Illustrative estimate only (not verified restaurant nutrition).",
  };
}

/**
 * Returns subtle context-match pills connecting a dish to the active Fuel,
 * Mood, and Calorie Sense context.
 */
export function getContextMatchPills(
  dish: {
    name: string;
    vegType: string;
    spiceLevel: number;
    fitnessTags?: string[];
  },
  ctx: CompanionContext,
): string[] {
  const pills: string[] = [];
  const est = estimateDishNutrition(dish);
  const tags = dish.fitnessTags ?? [];

  if (ctx.fuelMode === "post_workout" && (tags.includes("high_protein") || est.proteinNote)) {
    pills.push("Post-workout pick");
  }
  if (ctx.fuelMode === "pre_workout" && est.maxKcal <= 420 && dish.spiceLevel <= 2) {
    pills.push("Pre-workout light");
  }
  if (ctx.fuelMode === "yoga_rest" && (tags.includes("light_meal") || est.maxKcal <= 360)) {
    pills.push("Light recovery");
  }
  if (ctx.fuelMode === "running" && est.maxKcal <= 460 && dish.spiceLevel <= 2) {
    pills.push("Carb-friendly");
  }
  if (ctx.moodMode === "rainy_cozy" && /biryani|dal|khichdi|paratha|noodle|soup|tikka|masala/i.test(dish.name)) {
    pills.push("Rainy comfort");
  }
  if (ctx.moodMode === "tired_comfort" && /dal|khichdi|biryani|dosa|idli|paneer|rice/i.test(dish.name)) {
    pills.push("Comfort pick");
  }
  if (ctx.moodMode === "spicy_craving" && dish.spiceLevel >= 3) {
    pills.push("Spicy hit");
  }
  if (ctx.moodMode === "light_fresh" && (tags.includes("light_meal") || est.maxKcal <= 340)) {
    pills.push("Light & fresh");
  }
  if (
    typeof ctx.caloriesRemaining === "number" &&
    ctx.caloriesRemaining > 0 &&
    est.maxKcal <= ctx.caloriesRemaining
  ) {
    pills.push("Fits kcal target");
  }

  return pills.slice(0, 2);
}

export interface CartNutritionEstimate {
  minKcal: number;
  maxKcal: number;
  itemCount: number;
  kcalLabel: string;
  disclaimer: string;
}

/**
 * Sums honest illustrative per-item calorie ranges across a cart
 * (integer-rounded, weighted by quantity). Never fabricates lab-verified macros.
 */
export function estimateCartNutrition(
  items: Array<{
    name: string;
    vegType: string;
    quantity: number;
    fitnessTags?: string[];
  }>,
): CartNutritionEstimate | null {
  if (items.length === 0) return null;
  let minKcal = 0;
  let maxKcal = 0;
  let itemCount = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.round(item.quantity));
    const est = estimateDishNutrition(item);
    minKcal += est.minKcal * qty;
    maxKcal += est.maxKcal * qty;
    itemCount += qty;
  }

  minKcal = Math.round(minKcal);
  maxKcal = Math.round(maxKcal);

  return {
    minKcal,
    maxKcal,
    itemCount,
    kcalLabel: `~${minKcal}–${maxKcal} kcal est.`,
    disclaimer:
      "Illustrative estimate only (heuristic range, not verified restaurant nutrition).",
  };
}

export interface RankableDish {
  id: string;
  name: string;
  vegType: string;
  cuisine?: string;
  spiceLevel: number;
  price: number;
  prepMinutes: number;
  estimatedEtaMinutes?: number;
  rating: number;
  fitnessTags?: string[];
  safeForUser?: boolean;
  restaurantOpen?: boolean;
}

export interface TastePreferenceSignal {
  kind: string;
  value: string;
  isExplicit: boolean;
  effectiveConfidence: number;
}

export interface RankedDishResult<T extends RankableDish> {
  dish: T;
  score: number;
  reasons: string[];
  explanation: string;
}

/**
 * Deterministic explainable dish ranker.
 * Hard restrictions (`safeForUser === false`) are strictly filtered OUT first
 * and can NEVER be overridden by ranking weights or Taste DNA preferences.
 */
export function rankDishesForContext<T extends RankableDish>(
  dishes: T[],
  opts: {
    budget?: number;
    context?: CompanionContext;
    tastePreferences?: TastePreferenceSignal[];
    personalizationEnabled?: boolean;
  } = {},
): Array<RankedDishResult<T>> {
  const ctx = opts.context ?? {};
  const budget = opts.budget;
  const useInferred = opts.personalizationEnabled !== false;
  const prefs = (opts.tastePreferences ?? []).filter(
    (p) => p.isExplicit || (useInferred && p.effectiveConfidence >= 0.25),
  );
  const dislikes = prefs.filter((p) => p.kind === "dislike");
  const positivePrefs = prefs.filter(
    (p) => p.kind === "dish" || p.kind === "ingredient" || p.kind === "cuisine" || p.kind === "spice",
  );

  // Hard filter first: never allow blocked or closed-restaurant items into ranked results
  const safeDishes = dishes.filter(
    (d) => d.safeForUser !== false && d.restaurantOpen !== false,
  );

  const scored = safeDishes.map((dish) => {
    let score = 0;
    const reasons: string[] = [];
    const est = estimateDishNutrition(dish);
    const eta = dish.estimatedEtaMinutes ?? dish.prepMinutes;

    // Rating (0–25 pts)
    score += Math.min(25, (dish.rating / 5) * 25);
    if (dish.rating >= 4.4) reasons.push(`rated ${dish.rating.toFixed(1)}`);

    // Budget fit (0–20 pts)
    if (typeof budget === "number" && budget > 0) {
      if (dish.price <= budget) {
        score += 20;
        reasons.push(`within ₹${budget} budget`);
      } else {
        score -= 10;
      }
    }

    // Delivery ETA speed (0–15 pts)
    if (eta <= 25) {
      score += 15;
      reasons.push(`fast ${eta}m ETA`);
    } else if (eta <= 35) {
      score += 10;
      reasons.push(`${eta}m ETA`);
    }

    // Fuel / Mood / Calorie context fit (0–25 pts)
    const contextPills = getContextMatchPills(dish, ctx);
    if (contextPills.length > 0) {
      score += contextPills.length * 12;
      reasons.push(contextPills[0].toLowerCase());
    }

    if (
      typeof ctx.targetArrivalMins === "number" &&
      ctx.targetArrivalMins > 0 &&
      eta <= ctx.targetArrivalMins
    ) {
      score += 10;
      reasons.push(`arrives before ${ctx.targetArrivalMins}m`);
    }

    if (
      typeof ctx.caloriesRemaining === "number" &&
      ctx.caloriesRemaining > 0
    ) {
      if (est.maxKcal <= ctx.caloriesRemaining) {
        score += 12;
        reasons.push(`under ~${ctx.caloriesRemaining} kcal est.`);
      } else if (est.minKcal <= ctx.caloriesRemaining) {
        score += 4;
        reasons.push(`may fit ~${ctx.caloriesRemaining} kcal est.`);
      }
    }

    // Taste DNA adaptation: explicit dislikes always suppress and block inferred boosts
    const dishHaystack = `${dish.name} ${dish.cuisine ?? ""}`.toLowerCase();
    const matchedDislike = dislikes.find((d) => {
      const term = d.value.trim().toLowerCase();
      return term.length >= 2 && dishHaystack.includes(term);
    });

    if (matchedDislike) {
      score -= 150;
      reasons.unshift(`suppressed: matches explicit dislike (${matchedDislike.value})`);
    } else if (positivePrefs.length > 0) {
      let prefBoost = 0;
      for (const p of positivePrefs) {
        const term = p.value.trim().toLowerCase();
        if (!term) continue;
        if (p.kind === "spice") {
          if (term === "mild" && dish.spiceLevel <= 1) {
            prefBoost += 10 * p.effectiveConfidence;
            reasons.push("matches mild spice preference");
          } else if (term === "spicy" && dish.spiceLevel >= 3) {
            prefBoost += 10 * p.effectiveConfidence;
            reasons.push("matches spicy preference");
          }
          continue;
        }
        const tokens = term.split(/\s+/).filter((t) => t.length >= 3);
        const matchesDirect = dishHaystack.includes(term);
        const matchesToken = tokens.some((t) => dishHaystack.includes(t));
        if (matchesDirect || matchesToken) {
          const weight = p.kind === "cuisine" ? 14 : matchesDirect ? 22 : 16;
          prefBoost += weight * p.effectiveConfidence;
          reasons.unshift(
            p.isExplicit
              ? `matches preferred ${term}`
              : `based on your ${term} history (${Math.round(p.effectiveConfidence * 100)}%)`,
          );
        }
      }
      score += Math.min(35, prefBoost);
    }

    const explanation = matchedDislike
      ? `Suppressed: matches explicit dislike "${matchedDislike.value}"`
      : reasons.length > 0
        ? `Ranked high: ${reasons.slice(0, 3).join(" · ")}`
        : `Safe match · ₹${dish.price} · ${eta}m ETA`;

    return {
      dish,
      score: Math.round(score * 10) / 10,
      reasons,
      explanation,
    };
  });

  return scored.sort((a, b) => b.score - a.score || a.dish.price - b.dish.price);
}

/**
 * Derives Taste Memory directly from the user's real Order history
 * (distinguishing recorded orders from assumed consumption).
 */
export function deriveTasteMemory(orders: OrderRecord[]): TasteMemorySummary {
  const valid = orders.filter((o) => o.status !== "CANCELLED");
  if (valid.length === 0) {
    return {
      orderCount: 0,
      favoriteRestaurant: null,
      usualItems: [],
      typicalBudgetMin: null,
      typicalBudgetMax: null,
      lastOrderSummary: null,
    };
  }

  const restCounts = new Map<string, { id: string; name: string; count: number }>();
  const dishCounts = new Map<string, { dishId: string; name: string; count: number }>();
  const totals: number[] = [];

  for (const order of valid) {
    totals.push(order.totalAmount);
    const prevR = restCounts.get(order.restaurant.id);
    restCounts.set(order.restaurant.id, {
      id: order.restaurant.id,
      name: order.restaurant.name,
      count: (prevR?.count ?? 0) + 1,
    });

    for (const item of order.items ?? []) {
      const prevD = dishCounts.get(item.dishId);
      dishCounts.set(item.dishId, {
        dishId: item.dishId,
        name: item.name,
        count: (prevD?.count ?? 0) + item.quantity,
      });
    }
  }

  const topRestaurant = Array.from(restCounts.values()).sort(
    (a, b) => b.count - a.count,
  )[0];
  const usualItems = Array.from(dishCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const last = valid[0];
  const lastSummary = last
    ? `${last.restaurant.name} (₹${last.totalAmount}, ${(last.items ?? []).map((i) => i.name).slice(0, 2).join(", ")})`
    : null;

  return {
    orderCount: valid.length,
    favoriteRestaurant: topRestaurant
      ? { id: topRestaurant.id, name: topRestaurant.name }
      : null,
    usualItems,
    typicalBudgetMin: Math.min(...totals),
    typicalBudgetMax: Math.max(...totals),
    lastOrderSummary: lastSummary,
  };
}

export function formatCompanionContextForPrompt(
  ctx: CompanionContext | undefined,
  memoryNote: string | null | undefined,
): string {
  const lines: string[] = [];
  if (ctx?.fuelMode) {
    const labelMap: Record<FuelMode, string> = {
      pre_workout: "Pre-workout (prioritize lighter, carb-forward, low-spice dishes)",
      post_workout: "Post-workout (prioritize protein-oriented dishes)",
      running: "Running / Sports (digestible carbs, moderate spice)",
      yoga_rest: "Yoga / Rest (light, soothing, balanced meals)",
    };
    lines.push(`- Fuel Mode: ${labelMap[ctx.fuelMode]}`);
  }
  if (typeof ctx?.targetArrivalMins === "number" && ctx.targetArrivalMins > 0) {
    lines.push(
      `- Target Delivery Window: within ${ctx.targetArrivalMins} minutes (explicitly warn if realistic ETA exceeds this)`,
    );
  }
  if (ctx?.moodMode) {
    const moodMap: Record<MoodMode, string> = {
      rainy_cozy: "Rainy & Cozy (warm, comforting meals)",
      tired_comfort: "Tired & Comfort (simple, satisfying options)",
      spicy_craving: "Spicy Craving (bold flavours, higher spice level)",
      light_fresh: "Light & Fresh (fresh, lighter choices)",
    };
    lines.push(`- Mood Mode: ${moodMap[ctx.moodMode]}`);
  }
  if (typeof ctx?.caloriesConsumed === "number" && ctx.caloriesConsumed > 0) {
    lines.push(`- Self-Reported Calories Consumed Today: ${ctx.caloriesConsumed} kcal`);
  }
  if (typeof ctx?.caloriesRemaining === "number" && ctx.caloriesRemaining > 0) {
    lines.push(
      `- Remaining Calorie Target for this Meal: ~${ctx.caloriesRemaining} kcal (always label calorie numbers as illustrative estimates only; note uncertainty if a dish's upper estimate exceeds this limit)`,
    );
  }
  if (memoryNote && memoryNote.trim()) {
    lines.push(`- Taste Memory (from past orders — never assume full consumption): ${memoryNote.trim()}`);
  }
  return lines.length > 0
    ? `\n## Active Personal Companion Context\n${lines.join("\n")}\n`
    : "";
}

// ============================================================================
// Phase 1 Intelligence Extensions (Cravings, Macro Ranges, Health-Aware)
// ============================================================================

const CRAVING_SYNONYM_MAP: Array<{ match: RegExp; keywords: string[] }> = [
  {
    match: /\b(creamy|malai|makhani|butter|rich)\b/i,
    keywords: ["butter", "malai", "makhani", "korma", "paneer", "shahi"],
  },
  {
    match: /\b(cheesy|cheese)\b/i,
    keywords: ["cheese", "pizza", "paneer", "dosa", "pasta", "roll"],
  },
  {
    match: /\b(spicy|teekha|hot|masaledar|fiery)\b/i,
    keywords: ["tikka", "masala", "chilli", "schezwan", "vindaloo", "peri"],
  },
  {
    match: /\b(light|gentle|easy|simple|sick|unwell|fever|cold|stomach|tabiyat|bimar)\b/i,
    keywords: ["khichdi", "idli", "soup", "dal", "upma", "poha", "curd rice", "salad"],
  },
  {
    match: /\b(crispy|crunchy)\b/i,
    keywords: ["dosa", "vada", "tikki", "bhaji", "fries", "chaat", "pakora"],
  },
  {
    match: /\b(comfort|cozy|rainy|baarish|barish|warm|garam)\b/i,
    keywords: ["khichdi", "dal", "biryani", "pav bhaji", "soup", "curry", "paratha"],
  },
  {
    match: /\b(momo|momos|dumpling|dumplings)\b/i,
    keywords: ["momo", "dumpling", "noodle", "manchurian"],
  },
];

export const GENTLE_FOOD_KEYWORDS = [
  "khichdi",
  "idli",
  "upma",
  "poha",
  "dal",
  "soup",
  "curd",
  "dosa",
  "roti",
];

export function expandCravingKeywords(text: string): string[] {
  const s = (text ?? "").trim();
  if (!s) return [];
  const out = new Set<string>();
  for (const rule of CRAVING_SYNONYM_MAP) {
    if (rule.match.test(s)) {
      for (const kw of rule.keywords) out.add(kw);
    }
  }
  return Array.from(out);
}

export function isHealthAwareRequest(text: string): boolean {
  return /\b(sick|unwell|ill|fever|cold|cough|flu|stomach|nausea|headache|not feeling well|feeling low|tabiyat|bimar|bukhar|sardi|khasi)\b/i.test(
    text ?? "",
  );
}

export const HEALTH_SAFETY_PROMPT_RULE = `## Health-Aware Food Discovery Rules (STRICT — NOT Medical Advice)
- Respond empathetically and ask at most one brief clarifying question about preferences, spice tolerance, or allergies if needed.
- Suggest generally light, gentle, familiar options (e.g., khichdi, soup, idli, dal, simple rice meals) strictly from **available, safe catalogue items** matching the user's diet & allergen profile.
- **NEVER** diagnose illness, prescribe diets, claim food cures/treats any disease, or override allergies/diet blocks.
- For concerning or persistent symptoms (high fever, severe pain, dehydration, breathing trouble), politely recommend consulting a qualified medical professional.
- If no gentle restaurant option is available, clearly say so and offer a simple home recipe + ingredient checklist.`;

export interface EstimatedMacroRange {
  kcalMin: number;
  kcalMax: number;
  proteinGramsMin: number;
  proteinGramsMax: number;
  carbsGramsMin: number;
  carbsGramsMax: number;
  fatGramsMin: number;
  fatGramsMax: number;
  source: "heuristic_estimate";
  disclaimer: string;
}

export function estimateMacroRanges(dish: {
  name: string;
  vegType: string;
  price?: number;
  fitnessTags?: string[];
}): EstimatedMacroRange {
  const kcal = estimateDishNutrition(dish);
  const n = dish.name.toLowerCase();

  let proteinRatio: [number, number] = [0.1, 0.16];
  let carbsRatio: [number, number] = [0.46, 0.58];
  let fatRatio: [number, number] = [0.26, 0.36];

  if (/tikka|tandoori|grilled|kebab|chicken|egg|fish|prawn/.test(n)) {
    proteinRatio = [0.24, 0.34];
    carbsRatio = [0.26, 0.4];
    fatRatio = [0.28, 0.38];
  } else if (/paneer|sprouts|dal|chole|rajma/.test(n)) {
    proteinRatio = [0.16, 0.24];
    carbsRatio = [0.38, 0.52];
    fatRatio = [0.28, 0.4];
  } else if (/salad/.test(n)) {
    proteinRatio = [0.14, 0.22];
    carbsRatio = [0.4, 0.56];
    fatRatio = [0.22, 0.34];
  } else if (/brownie|gulab|rasmalai|dessert|custard|chikki/.test(n)) {
    proteinRatio = [0.05, 0.09];
    carbsRatio = [0.56, 0.68];
    fatRatio = [0.26, 0.36];
  }

  return {
    kcalMin: kcal.minKcal,
    kcalMax: kcal.maxKcal,
    proteinGramsMin: Math.round((kcal.minKcal * proteinRatio[0]) / 4),
    proteinGramsMax: Math.round((kcal.maxKcal * proteinRatio[1]) / 4),
    carbsGramsMin: Math.round((kcal.minKcal * carbsRatio[0]) / 4),
    carbsGramsMax: Math.round((kcal.maxKcal * carbsRatio[1]) / 4),
    fatGramsMin: Math.round((kcal.minKcal * fatRatio[0]) / 9),
    fatGramsMax: Math.round((kcal.maxKcal * fatRatio[1]) / 9),
    source: "heuristic_estimate",
    disclaimer:
      "Illustrative estimate only — based on dish name heuristics, not verified restaurant nutrition.",
  };
}

export function compareDishesNutrition(
  dishA: { name: string; vegType: string; price: number; etaMinutes?: number; rating?: number; fitnessTags?: string[] },
  dishB: { name: string; vegType: string; price: number; etaMinutes?: number; rating?: number; fitnessTags?: string[] },
) {
  const a = estimateMacroRanges(dishA);
  const b = estimateMacroRanges(dishB);
  const lowerKcal =
    a.kcalMax < b.kcalMax ? dishA.name : b.kcalMax < a.kcalMax ? dishB.name : "similar";
  const higherProtein =
    a.proteinGramsMax > b.proteinGramsMax
      ? dishA.name
      : b.proteinGramsMax > a.proteinGramsMax
        ? dishB.name
        : "similar";
  const cheaper =
    dishA.price < dishB.price ? dishA.name : dishB.price < dishA.price ? dishB.name : "same price";

  return {
    dishA: { name: dishA.name, price: dishA.price, estimate: a },
    dishB: { name: dishB.name, price: dishB.price, estimate: b },
    summary: {
      lowerEstimatedCalories: lowerKcal,
      higherEstimatedProtein: higherProtein,
      lowerPrice: cheaper,
      disclaimer: "Illustrative estimate only — actual restaurant nutrition may differ significantly.",
    },
  };
}

export type PendingOrderTarget = "grocery" | "restaurant" | "both" | "none";

/**
 * Deterministic order-context router preventing an affirmative "yes" after a
 * grocery summary from falling into restaurant `preview_order` / `place_order`.
 */
export function detectPendingOrderContext(params: {
  foodCartCount: number;
  groceryCartCount: number;
  lastAssistantText?: string;
  latestUserText?: string;
}): PendingOrderTarget {
  const { foodCartCount, groceryCartCount, lastAssistantText = "", latestUserText = "" } = params;
  const assistantLower = lastAssistantText.toLowerCase();
  const userLower = latestUserText.toLowerCase();

  const assistantMentionedGrocery =
    /\b(grocery order|grocery cart|grocery summary|ingredients|handling|free delivery coupon|10.?15 min|place_grocery_order)\b/.test(
      assistantLower,
    );
  const assistantMentionedRestaurant =
    /\b(confirmation_id|restaurant order|preview_order|place_order)\b/.test(assistantLower);

  if (assistantMentionedGrocery && !assistantMentionedRestaurant) {
    return "grocery";
  }
  if (assistantMentionedRestaurant && !assistantMentionedGrocery) {
    return "restaurant";
  }

  if (/\b(grocer|grocerry|grocery|ingredient|samosa|pantry)\b/.test(userLower)) {
    return "grocery";
  }

  if (groceryCartCount > 0 && foodCartCount === 0) return "grocery";
  if (foodCartCount > 0 && groceryCartCount === 0) return "restaurant";
  if (foodCartCount > 0 && groceryCartCount > 0) return "both";
  return "none";
}
