export type NutritionSource = "catalog_verified" | "illustrative_estimate";

export interface AuthoritativeNutritionRecord {
  dishId: string | null;
  restaurantId: string | null;
  dishName: string;
  restaurantName: string | null;
  vegType: "veg" | "egg" | "nonveg" | null;
  allergens: string[];
  servingSize: string;
  portionMultiplier: number;
  kcalMin: number;
  kcalMax: number;
  kcalLabel: string;
  proteinGramsMin: number;
  proteinGramsMax: number;
  carbsGramsMin: number;
  carbsGramsMax: number;
  fatGramsMin: number;
  fatGramsMax: number;
  fiberGramsMin: number | null;
  fiberGramsMax: number | null;
  source: NutritionSource;
  methodology: string;
  disclaimer: string;
}

interface NutritionProfileRule {
  pattern: RegExp;
  servingSize: string;
  kcal: [number, number];
  proteinG: [number, number];
  carbsG: [number, number];
  fatG: [number, number];
  fiberG: [number, number] | null;
  note?: string;
}

/**
 * Single authoritative heuristic nutrition table aligned to standard Indian
 * restaurant single-serving portions. Internally consistent with Atwater
 * energy factors (4 kcal/g protein, 4 kcal/g carbs, 9 kcal/g fat) within ±15%.
 *
 * IMPORTANT: Never claim these illustrative estimates as lab-verified values.
 */
const DISH_NUTRITION_RULES: NutritionProfileRule[] = [
  // Specific lentil & dairy curries FIRST (before generic /dal/ or /paneer/!)
  {
    pattern: /dal\s*makhani|black\s*dal/i,
    servingSize: "1 bowl (~280–320g, assumed portion)",
    kcal: [360, 480],
    proteinG: [11, 16],
    carbsG: [34, 46],
    fatG: [19, 27],
    fiberG: [5, 8],
    note: "Cream/butter black lentil curry — moderate protein, higher fat.",
  },
  {
    pattern: /dal\s*(?:tadka|fry|palak|khichdi)|yellow\s*dal|toor\s*dal|moong\s*dal|masoor\s*dal/i,
    servingSize: "1 bowl (~250–300g, assumed portion)",
    kcal: [220, 320],
    proteinG: [10, 15],
    carbsG: [29, 41],
    fatG: [6, 11],
    fiberG: [6, 9],
  },
  {
    pattern: /paneer\s*(?:butter\s*masala|makhani|lababdar|tikka\s*masala)|shahi\s*paneer|kadai\s*paneer|matar\s*paneer|palak\s*paneer/i,
    servingSize: "1 bowl (~250–300g, assumed portion)",
    kcal: [370, 510],
    proteinG: [14, 21],
    carbsG: [16, 26],
    fatG: [26, 37],
    fiberG: [2, 5],
  },
  {
    pattern: /paneer\s*(?:tikka|bhurji|grilled|wrap|salad)/i,
    servingSize: "1 plate (~180–230g, assumed portion)",
    kcal: [290, 410],
    proteinG: [19, 27],
    carbsG: [8, 16],
    fatG: [19, 28],
    fiberG: [2, 4],
  },
  // South Indian items (specific BEFORE generic /dosa/!)
  {
    pattern: /masala\s*dosa|mysore\s*masala\s*dosa|ghee\s*(?:roast|masala)\s*dosa|cheese\s*dosa/i,
    servingSize: "1 dosa w/ potato filling + small sambar/chutney (~240–280g, assumed)",
    kcal: [340, 460],
    proteinG: [7, 10],
    carbsG: [50, 66],
    fatG: [11, 17],
    fiberG: [4, 7],
  },
  {
    pattern: /rava\s*dosa|onion\s*dosa|set\s*dosa|dosa/i,
    servingSize: "1 plain dosa + light chutney/sambar (~150–190g, assumed)",
    kcal: [210, 310],
    proteinG: [5, 8],
    carbsG: [33, 47],
    fatG: [6, 10],
    fiberG: [2, 4],
  },
  {
    pattern: /idli/i,
    servingSize: "2–3 idlis + sambar (~220–270g, assumed portion)",
    kcal: [230, 330],
    proteinG: [8, 12],
    carbsG: [43, 58],
    fatG: [3, 6],
    fiberG: [5, 8],
  },
  {
    pattern: /medu\s*vada|vada\b(?!\s*pav)/i,
    servingSize: "2 vadas + chutney (~140–170g, assumed portion)",
    kcal: [270, 370],
    proteinG: [6, 9],
    carbsG: [30, 42],
    fatG: [13, 19],
    fiberG: [4, 6],
  },
  {
    pattern: /upma|poha|khichdi|pongal/i,
    servingSize: "1 bowl (~220–260g, assumed portion)",
    kcal: [240, 340],
    proteinG: [6, 10],
    carbsG: [38, 52],
    fatG: [7, 12],
    fiberG: [3, 6],
  },
  // High-protein non-veg & egg dishes
  {
    pattern: /butter\s*chicken|murgh\s*makhani|chicken\s*korma/i,
    servingSize: "1 bowl (~260–310g, assumed portion)",
    kcal: [420, 560],
    proteinG: [25, 34],
    carbsG: [13, 21],
    fatG: [29, 39],
    fiberG: [1, 3],
  },
  {
    pattern: /(?:chicken|fish|prawn|mutton)\s*(?:tikka|tandoori|grilled|kebab|fry|roast)/i,
    servingSize: "1 plate (~190–240g, assumed portion)",
    kcal: [270, 390],
    proteinG: [28, 39],
    carbsG: [6, 14],
    fatG: [13, 20],
    fiberG: [1, 3],
  },
  {
    pattern: /egg\s*(?:bhurji|omelette|curry|roll|boiled)/i,
    servingSize: "2–3 eggs serving (~160–220g, assumed portion)",
    kcal: [230, 350],
    proteinG: [15, 22],
    carbsG: [4, 14],
    fatG: [15, 24],
    fiberG: [1, 2],
  },
  // Rice / Biryani / Noodles
  {
    pattern: /(?:chicken|mutton|egg|prawn)\s*biryani/i,
    servingSize: "1 regular plate (~340–420g, assumed portion)",
    kcal: [490, 670],
    proteinG: [22, 32],
    carbsG: [58, 78],
    fatG: [18, 26],
    fiberG: [3, 5],
  },
  {
    pattern: /biryani|pulao/i,
    servingSize: "1 regular plate (~320–380g, assumed portion)",
    kcal: [390, 540],
    proteinG: [9, 14],
    carbsG: [60, 78],
    fatG: [12, 19],
    fiberG: [4, 6],
  },
  {
    pattern: /hakka\s*noodles|fried\s*rice|noodles|manchurian/i,
    servingSize: "1 plate (~280–340g, assumed portion)",
    kcal: [380, 530],
    proteinG: [8, 13],
    carbsG: [56, 74],
    fatG: [12, 19],
    fiberG: [3, 6],
  },
  // Legumes, salads, breads
  {
    pattern: /chole\s*bhature/i,
    servingSize: "1 plate (2 bhature + chole, ~300–360g, assumed)",
    kcal: [480, 640],
    proteinG: [13, 18],
    carbsG: [62, 82],
    fatG: [19, 28],
    fiberG: [7, 11],
  },
  {
    pattern: /chole|chana|rajma/i,
    servingSize: "1 bowl (~250–300g, assumed portion)",
    kcal: [270, 380],
    proteinG: [12, 17],
    carbsG: [38, 52],
    fatG: [7, 12],
    fiberG: [8, 12],
  },
  {
    pattern: /salad|sprouts|quinoa/i,
    servingSize: "1 bowl (~200–260g, assumed portion)",
    kcal: [170, 280],
    proteinG: [7, 14],
    carbsG: [21, 33],
    fatG: [5, 11],
    fiberG: [5, 9],
  },
  {
    pattern: /paratha|naan|roti|kulcha|bhature/i,
    servingSize: "1–2 pieces (~140–200g, assumed portion)",
    kcal: [260, 400],
    proteinG: [6, 10],
    carbsG: [38, 54],
    fatG: [9, 17],
    fiberG: [3, 5],
  },
  {
    pattern: /pav\s*bhaji|vada\s*pav|dabeli|pani\s*puri|bhel|chaat|samosa/i,
    servingSize: "1 standard plate (~200–260g, assumed portion)",
    kcal: [270, 420],
    proteinG: [6, 10],
    carbsG: [39, 56],
    fatG: [9, 17],
    fiberG: [4, 7],
  },
  {
    pattern: /thali/i,
    servingSize: "1 standard thali (~450–560g, assumed portion)",
    kcal: [540, 740],
    proteinG: [16, 24],
    carbsG: [74, 98],
    fatG: [19, 28],
    fiberG: [7, 12],
  },
  {
    pattern: /brownie|gulab\s*jamun|rasmalai|custard|kheer|halwa|dessert|chikki/i,
    servingSize: "1 serving (~120–160g, assumed portion)",
    kcal: [250, 390],
    proteinG: [4, 8],
    carbsG: [36, 52],
    fatG: [10, 17],
    fiberG: [0, 2],
  },
  // Generic fallback only for dishes matching none of the specific profiles above
  {
    pattern: /\bdal\b/i,
    servingSize: "1 bowl (~250g, assumed portion)",
    kcal: [240, 350],
    proteinG: [10, 15],
    carbsG: [30, 42],
    fatG: [8, 13],
    fiberG: [5, 8],
  },
  {
    pattern: /\bpaneer\b/i,
    servingSize: "1 serving (~230–280g, assumed portion)",
    kcal: [350, 490],
    proteinG: [15, 22],
    carbsG: [16, 26],
    fatG: [24, 35],
    fiberG: [2, 4],
  },
];

const DEFAULT_RULE: NutritionProfileRule = {
  pattern: /.*/,
  servingSize: "1 standard serving (~220–280g, assumed portion)",
  kcal: [300, 440],
  proteinG: [8, 14],
  carbsG: [36, 52],
  fatG: [12, 20],
  fiberG: [3, 6],
};

function round1(n: number): number {
  return Math.round(n);
}

/**
 * Single source of truth for dish nutrition across backend tools, LLM replies,
 * voice output, and UI macro charts. Never invents lab verification.
 */
export function buildAuthoritativeNutritionRecord(dish: {
  id?: string | null;
  dishId?: string | null;
  restaurantId?: string | null;
  name: string;
  restaurantName?: string | null;
  vegType?: "veg" | "egg" | "nonveg" | string | null;
  allergens?: string[] | null;
  fitnessTags?: string[] | null;
}): AuthoritativeNutritionRecord {
  const name = dish.name.trim();
  const matched =
    DISH_NUTRITION_RULES.find((r) => r.pattern.test(name)) ?? DEFAULT_RULE;

  // Portion modifier for explicit variant labels (realistic single-serving scale)
  let portionMultiplier = 1.0;
  let servingSize = matched.servingSize;
  if (/\(large\)/i.test(name)) {
    portionMultiplier = 1.25;
    servingSize = `${matched.servingSize} × 1.25 (Large variant)`;
  } else if (/\(combo\)/i.test(name)) {
    portionMultiplier = 1.2;
    servingSize = `${matched.servingSize} × 1.2 (Combo w/ side)`;
  } else if (/\(mini\)|\(half\)/i.test(name)) {
    portionMultiplier = 0.7;
    servingSize = `${matched.servingSize} × 0.7 (Half/Mini portion)`;
  }

  const kcalMin = round1(matched.kcal[0] * portionMultiplier);
  const kcalMax = round1(matched.kcal[1] * portionMultiplier);
  const proteinGramsMin = round1(matched.proteinG[0] * portionMultiplier);
  const proteinGramsMax = round1(matched.proteinG[1] * portionMultiplier);
  const carbsGramsMin = round1(matched.carbsG[0] * portionMultiplier);
  const carbsGramsMax = round1(matched.carbsG[1] * portionMultiplier);
  const fatGramsMin = round1(matched.fatG[0] * portionMultiplier);
  const fatGramsMax = round1(matched.fatG[1] * portionMultiplier);
  const fiberGramsMin = matched.fiberG
    ? round1(matched.fiberG[0] * portionMultiplier)
    : null;
  const fiberGramsMax = matched.fiberG
    ? round1(matched.fiberG[1] * portionMultiplier)
    : null;

  const vegType =
    dish.vegType === "veg" || dish.vegType === "egg" || dish.vegType === "nonveg"
      ? dish.vegType
      : null;

  return {
    dishId: dish.dishId ?? dish.id ?? null,
    restaurantId: dish.restaurantId ?? null,
    dishName: name,
    restaurantName: dish.restaurantName ?? null,
    vegType,
    allergens: Array.isArray(dish.allergens) ? [...dish.allergens] : [],
    servingSize,
    portionMultiplier,
    kcalMin,
    kcalMax,
    kcalLabel: `~${kcalMin}–${kcalMax} kcal est.`,
    proteinGramsMin,
    proteinGramsMax,
    carbsGramsMin,
    carbsGramsMax,
    fatGramsMin,
    fatGramsMax,
    fiberGramsMin,
    fiberGramsMax,
    source: "illustrative_estimate",
    methodology:
      "Dish-specific Indian portion heuristic using Atwater energy factors (4 kcal/g protein, 4 kcal/g carbs, 9 kcal/g fat). Not lab-verified.",
    disclaimer:
      "Illustrative estimate only (±20% variance depending on oil, ghee, cream, and kitchen portion size — not lab-verified restaurant nutrition).",
  };
}

/** Scales an authoritative single-serving record explicitly for quantity > 1. */
export function scaleNutritionForQuantity(
  record: AuthoritativeNutritionRecord,
  quantity: number,
): AuthoritativeNutritionRecord {
  const q = Math.max(1, Math.min(20, Math.round(quantity)));
  if (q === 1) return record;
  const kcalMin = record.kcalMin * q;
  const kcalMax = record.kcalMax * q;
  return {
    ...record,
    servingSize: `${q}× (${record.servingSize})`,
    portionMultiplier: Number((record.portionMultiplier * q).toFixed(2)),
    kcalMin,
    kcalMax,
    kcalLabel: `~${kcalMin}–${kcalMax} kcal est. (${q} servings)`,
    proteinGramsMin: record.proteinGramsMin * q,
    proteinGramsMax: record.proteinGramsMax * q,
    carbsGramsMin: record.carbsGramsMin * q,
    carbsGramsMax: record.carbsGramsMax * q,
    fatGramsMin: record.fatGramsMin * q,
    fatGramsMax: record.fatGramsMax * q,
    fiberGramsMin:
      record.fiberGramsMin !== null ? record.fiberGramsMin * q : null,
    fiberGramsMax:
      record.fiberGramsMax !== null ? record.fiberGramsMax * q : null,
  };
}

/** Verifies Atwater calorie-macro internal consistency within ±20% allowance. */
export function checkMacroCalorieConsistency(record: AuthoritativeNutritionRecord): {
  consistent: boolean;
  macroKcalMin: number;
  macroKcalMax: number;
} {
  const macroKcalMin =
    record.proteinGramsMin * 4 +
    record.carbsGramsMin * 4 +
    record.fatGramsMin * 9;
  const macroKcalMax =
    record.proteinGramsMax * 4 +
    record.carbsGramsMax * 4 +
    record.fatGramsMax * 9;
  const minOk =
    macroKcalMin >= record.kcalMin * 0.8 && macroKcalMin <= record.kcalMax * 1.2;
  const maxOk =
    macroKcalMax >= record.kcalMin * 0.8 && macroKcalMax <= record.kcalMax * 1.2;
  return { consistent: minOk && maxOk, macroKcalMin, macroKcalMax };
}

function normalizeDishQuery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set(["the", "a", "an", "of", "for", "with", "dish", "food", "plate", "bowl"]);

export function tokenizeDishQuery(raw: string): string[] {
  return normalizeDishQuery(raw)
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export type DishResolutionResult<T> =
  | { status: "EXACT"; dish: T }
  | { status: "AMBIGUOUS"; candidates: T[] }
  | { status: "NOT_FOUND"; candidates: [] };

/**
 * Resolves a user dish query strictly against candidate catalog dishes.
 * NEVER silently falls back to `candidates[0]` on a mismatch or miss!
 */
export function resolveAuthoritativeDishMatch<
  T extends { id: string; name: string; rating?: number },
>(query: string, candidates: T[]): DishResolutionResult<T> {
  const qRaw = query.trim();
  if (!qRaw || candidates.length === 0) {
    return { status: "NOT_FOUND", candidates: [] };
  }

  // 1. Exact ID match
  const byId = candidates.find(
    (c) => c.id.toLowerCase() === qRaw.toLowerCase(),
  );
  if (byId) return { status: "EXACT", dish: byId };

  const qNorm = normalizeDishQuery(qRaw);
  const qTokens = tokenizeDishQuery(qRaw);
  if (!qNorm || qTokens.length === 0) {
    return { status: "NOT_FOUND", candidates: [] };
  }

  // 2. Exact normalized base name match (ignoring `(Regular)`/`(Large)` suffix)
  const exactNormMatches = candidates.filter(
    (c) => normalizeDishQuery(c.name) === qNorm,
  );
  if (exactNormMatches.length > 0) {
    // Prefer Regular variant or highest rated when same exact dish appears across kitchens
    const sorted = [...exactNormMatches].sort((a, b) => {
      const aReg = /\(regular\)/i.test(a.name) ? 1 : 0;
      const bReg = /\(regular\)/i.test(b.name) ? 1 : 0;
      if (aReg !== bReg) return bReg - aReg;
      return (b.rating ?? 0) - (a.rating ?? 0);
    });
    return { status: "EXACT", dish: sorted[0]! };
  }

  // 3. All-token containment match (handles "Paneer Butter Masala" vs "Paneer Butter Masala (Special)")
  const tokenMatches = candidates.filter((c) => {
    const cNorm = normalizeDishQuery(c.name);
    const cTokens = new Set(tokenizeDishQuery(c.name));
    return qTokens.every((t) => cTokens.has(t) || cNorm.includes(t));
  });

  if (tokenMatches.length > 0) {
    // Distinguish whether multiple genuinely DIFFERENT dish families matched (e.g. "Dosa" -> Masala Dosa & Plain Dosa)
    const distinctBaseNames = new Set(
      tokenMatches.map((m) => normalizeDishQuery(m.name)),
    );
    if (distinctBaseNames.size === 1 || qTokens.length >= 2) {
      const sorted = [...tokenMatches].sort((a, b) => {
        // Prefer closest base-name length, then Regular, then rating
        const lenDiff =
          Math.abs(normalizeDishQuery(a.name).length - qNorm.length) -
          Math.abs(normalizeDishQuery(b.name).length - qNorm.length);
        if (lenDiff !== 0) return lenDiff;
        const aReg = /\(regular\)/i.test(a.name) ? 1 : 0;
        const bReg = /\(regular\)/i.test(b.name) ? 1 : 0;
        if (aReg !== bReg) return bReg - aReg;
        return (b.rating ?? 0) - (a.rating ?? 0);
      });
      return { status: "EXACT", dish: sorted[0]! };
    }
    // Single broad token matched multiple distinct dishes (e.g. "Dosa" -> Masala Dosa vs Mysore Dosa)
    const uniqueByBase: T[] = [];
    const seen = new Set<string>();
    for (const m of tokenMatches) {
      const k = normalizeDishQuery(m.name);
      if (seen.has(k)) continue;
      seen.add(k);
      uniqueByBase.push(m);
      if (uniqueByBase.length >= 4) break;
    }
    return { status: "AMBIGUOUS", candidates: uniqueByBase };
  }

  return { status: "NOT_FOUND", candidates: [] };
}
