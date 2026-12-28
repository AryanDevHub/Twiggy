import { z } from "zod";
import { detectLanguage, type DetectedLanguage } from "@/lib/intelligence";
import {
  normalizeDevanagariDigits,
  parseSpokenAmountInr,
} from "@/lib/multilingual-voice";

export const AgentIntentTypeSchema = z.enum([
  "SEARCH_FOOD",
  "GET_MENU",
  "ADD_TO_CART",
  "UPDATE_QTY",
  "REMOVE_FROM_CART",
  "VIEW_CART",
  "CALCULATE_TOTAL",
  "PREVIEW_ORDER",
  "PLACE_ORDER",
  "TRACK_ORDER",
  "CANCEL_ORDER",
  "CHECK_AVAILABILITY",
  "UPDATE_BUDGET",
  "CHANGE_DIETARY_PREFERENCE",
  "SET_NUTRITION_GOAL",
  "PLAN_MEAL_COMBO",
  "GROUP_PLAN",
  "REORDER_PREVIOUS",
  "COMPARE_DISHES",
  "NUTRITION_DISH",
  "NUTRITION_COMPARE",
  "NUTRITION_CART",
  "NUTRITION_GENERAL",
  "NAVIGATE_APP",
  "CLARIFICATION_NEEDED",
  "GENERAL_CONVERSATION",
]);

export type AgentIntentType = z.infer<typeof AgentIntentTypeSchema>;

export const BudgetConstraintSchema = z.object({
  amountInr: z.number().int().positive().max(100000),
  mode: z.enum(["strict", "flexible"]).default("flexible"),
});

export const GroupParticipantConstraintSchema = z.object({
  name: z.string().trim().min(1).max(60),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).default("veg"),
  allergens: z.array(z.string().trim().toLowerCase()).default([]),
});

export const StructuredIntentSchema = z.object({
  intentType: AgentIntentTypeSchema,
  city: z.string().trim().min(1).max(60).optional(),
  budget: BudgetConstraintSchema.optional(),
  dietaryRestrictions: z
    .array(z.enum(["veg", "jain", "eggetarian", "nonveg"]))
    .default([]),
  allergens: z.array(z.string().trim().toLowerCase()).default([]),
  cuisine: z.string().trim().min(1).max(60).optional(),
  dishReferences: z.array(z.string().trim().min(1).max(120)).default([]),
  restaurantReferences: z.array(z.string().trim().min(1).max(120)).default([]),
  ordinalReference: z.number().int().min(1).max(20).optional(),
  relativeReference: z
    .enum([
      "that_one",
      "cheaper",
      "less_spicy",
      "switch_restaurant",
      "same_as_yesterday",
      "add_more",
    ])
    .optional(),
  quantity: z.number().int().min(1).max(20).optional(),
  nutritionGoals: z
    .array(z.enum(["high_protein", "calorie_deficit", "balanced"]))
    .default([]),
  deliveryPreferences: z
    .object({
      maxEtaMinutes: z.number().int().min(5).max(180).optional(),
      address: z.string().trim().min(3).max(300).optional(),
    })
    .default({}),
  groupParticipants: z.array(GroupParticipantConstraintSchema).default([]),
  requestedMutations: z.array(z.string()).default([]),
  preferenceScope: z.enum(["temporary", "permanent"]).default("temporary"),
  isNegatedCommand: z.boolean().default(false),
  orderIdReference: z.string().trim().min(3).max(80).optional(),
  language: z.enum(["en", "hinglish", "hi"]).default("en"),
  ambiguity: z.object({
    isAmbiguous: z.boolean().default(false),
    reasons: z.array(z.string()).default([]),
    missingFields: z.array(z.string()).default([]),
  }),
  confidence: z.number().min(0).max(1),
});

export type StructuredIntent = z.infer<typeof StructuredIntentSchema>;

const SUPPORTED_CITIES = [
  "Bengaluru",
  "Bangalore",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
];

const CUISINE_KEYWORDS = [
  "North Indian",
  "South Indian",
  "Biryani",
  "Chinese",
  "Italian",
  "Continental",
  "Mughlai",
  "Healthy",
  "Street Food",
  "Desserts",
  "Bakery",
  "Seafood",
  "Asian",
  "Mexican",
  "Tandoor",
];

const KNOWN_ALLERGENS: Array<{ canonical: string; patterns: RegExp[] }> = [
  { canonical: "peanut", patterns: [/\bpeanuts?\b/i, /मूंगफली/] },
  { canonical: "tree_nut", patterns: [/\btree[\s_-]?nuts?\b/i, /\balmonds?\b/i, /\bcashews?\b/i, /\bwalnuts?\b/i, /काजू|बादाम/] },
  { canonical: "dairy", patterns: [/\bdairy\b/i, /\bmilk\b/i, /\blactose\b/i, /दूध/] },
  { canonical: "gluten", patterns: [/\bgluten\b/i, /\bwheat\b/i, /ग्लूटेन/] },
  { canonical: "soy", patterns: [/\bsoy(?:a|bean)?\b/i, /सोया/] },
  { canonical: "egg", patterns: [/\beggs?\b/i, /\banda\b/i, /अंडा|अंडे/] },
  { canonical: "shellfish", patterns: [/\bshellfish\b/i, /\bprawns?\b/i, /\bshrimp\b/i, /\bcrab\b/i] },
];

const ORDINAL_MAP: Array<{ pattern: RegExp; index: number }> = [
  { pattern: /\b(first|1st|pehla|pehle|pahla)\b|पहला|पहले/i, index: 1 },
  { pattern: /\b(second|2nd|dusra|doosra)\b|दूसरा|दूसरे/i, index: 2 },
  { pattern: /\b(third|3rd|teesra|tisra)\b|तीसरा/i, index: 3 },
  { pattern: /\b(fourth|4th|chautha)\b|चौथा/i, index: 4 },
  { pattern: /\b(fifth|5th|paanchwa|panchwa)\b/i, index: 5 },
];

const WORD_QTY_MAP: Record<string, number> = {
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  double: 2,
  do: 2,
  दो: 2,
  three: 3,
  teen: 3,
  तीन: 3,
  four: 4,
  chaar: 4,
  char: 4,
  चार: 4,
  five: 5,
  paanch: 5,
  पांच: 5,
  पाँच: 5,
};

function extractCity(text: string): string | undefined {
  for (const city of SUPPORTED_CITIES) {
    if (new RegExp(`\\b${city}\\b`, "i").test(text)) {
      return city.toLowerCase() === "bangalore" ? "Bengaluru" : city;
    }
  }
  return undefined;
}

function extractCuisine(text: string): string | undefined {
  for (const c of CUISINE_KEYWORDS) {
    if (new RegExp(`\\b${c}\\b`, "i").test(text)) return c;
  }
  return undefined;
}

function extractAllergens(text: string): string[] {
  const found = new Set<string>();
  const negated =
    /\b(no|without|free|avoid|allergic|allergy|nahi|mat|bina)\b|नहीं|मत|बिना|एलर्जी/i.test(
      text,
    );
  for (const entry of KNOWN_ALLERGENS) {
    if (entry.patterns.some((re) => re.test(text))) {
      // Capture both explicit avoidance and direct allergen mentions so caller can check conflicts
      if (negated || entry.canonical !== "egg" || /allerg/i.test(text)) {
        found.add(entry.canonical);
      } else {
        found.add(entry.canonical);
      }
    }
  }
  return Array.from(found);
}

function extractQuantity(text: string): number | undefined {
  const s = normalizeDevanagariDigits(text);
  const explicitMatch = s.match(
    /(?:make it|qty|quantity|set to|change to|order|want|give me|add)\s+(\d{1,2}|one|two|three|four|five|double|ek|do|teen|chaar|char|paanch|एक|दो|तीन|चार|पांच|पाँच)\b/i,
  );
  if (explicitMatch) {
    const raw = explicitMatch[1]!.toLowerCase();
    if (/^\d+$/.test(raw)) {
      const n = Number(raw);
      if (n >= 1 && n <= 20) return n;
    }
    return WORD_QTY_MAP[raw];
  }
  const trailingCount = s.match(/\b(\d{1,2})\s*(?:plates?|bowls?|pcs?|pieces?|naan|roti|dosa|idli|biryani|items?)\b/i);
  if (trailingCount) {
    const n = Number(trailingCount[1]);
    if (n >= 1 && n <= 20) return n;
  }
  return undefined;
}

function extractOrderId(text: string): string | undefined {
  const m = text.match(/\b(c[a-z0-9]{18,30}|ord_[a-zA-Z0-9_-]{4,}|TG\d{3,})\b/);
  return m ? m[1] : undefined;
}

function extractRestaurantIds(text: string): string[] {
  const matches = text.match(/\bR\d{3}\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function extractDishIds(text: string): string[] {
  const matches = text.match(/\bD\d{4}\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Deterministic, validated structured intent extraction across English, Hindi,
 * and Hinglish. All outputs are validated with `StructuredIntentSchema` and
 * MUST be treated as untrusted until checked against server-side policy.
 */
export function extractStructuredIntent(
  rawText: string,
  recentMessages: Array<{ role?: string; content?: string }> = [],
): StructuredIntent {
  const text = normalizeDevanagariDigits((rawText ?? "").trim());
  // Strip quoted literal passages so e.g. `he said "cancel my order"` or
  // `I'm quoting: 'Cancel my order immediately.'` never triggers a mutation.
  // Avoid matching contraction apostrophes (`I'm`, `don't`) as opening quotes.
  const unquotedText = text
    .replace(/"[^"\n]{1,160}"|“[^”\n]{1,160}”|‘[^’\n]{1,160}’/g, " ")
    .replace(/(^|[\s:,(])'[^'\n]{1,160}'(?=$|[\s.,!?;:)])/g, "$1 ");
  const lower = unquotedText.toLowerCase();
  const language: DetectedLanguage = detectLanguage(text);
  const recentText = normalizeDevanagariDigits(
    recentMessages
      .slice(-4)
      .map((m) => m.content ?? "")
      .join(" ")
      .toLowerCase(),
  );

  // Detect negated imperative instructions ("don't cancel", "don't actually cancel", "cancel mat karo")
  const isNegatedCommand =
    /\b(?:don'?t|do not|never|avoid|stop|mat|nahi)\s+(?:(?:actually|really|ever|even|just|please)\s+)?(?:cancel|remove|delete|drop|add|order|place|clear|hata|hatao|karo)\b|\b(?:cancel|remove|delete|add|order)\s+(?:mat|nahi)\b|कैंसल\s*मत|हटाना\s*मत/i.test(
      unquotedText,
    );

  // Distinguish temporary request scope vs permanent account update
  const preferenceScope: "temporary" | "permanent" =
    /\b(always|permanently|forever|update my profile|save (?:to|in) (?:my )?profile|from now on|hamesha|profile mein)\b|हमेशा|प्रोफाइल में/i.test(
      unquotedText,
    )
      ? "permanent"
      : /\b(just for today|for this order|this time|right now|tonight|temporary|aaj ke liye|sirf abhi)\b|आज के लिए/i.test(
            unquotedText,
          )
        ? "temporary"
        : /\b(budget|diet)\b|बजट|डाइट/i.test(unquotedText) &&
            /\b(increase|raise|set|update|change|decrease|reduce|badha|badhao)\b|बढ़ा|सेट|बदल/i.test(
              unquotedText,
            )
          ? "permanent"
          : "temporary";

  const city = extractCity(unquotedText);
  const cuisine = extractCuisine(unquotedText);
  const allergens = extractAllergens(unquotedText);
  // Strip currency phrases like "under 400" before extracting item quantity so budgets never become quantities
  const textWithoutBudgets = unquotedText.replace(
    /(?:under|below|within|max|maximum|budget|₹|rs\.?|inr)\s*\d[\d,]*/gi,
    " ",
  );
  const quantity = extractQuantity(textWithoutBudgets);
  const orderIdReference = extractOrderId(text);
  const restaurantReferences = extractRestaurantIds(text);
  const dishReferences = extractDishIds(text);

  // Dietary restrictions mentioned
  const dietaryRestrictions: Array<"veg" | "jain" | "eggetarian" | "nonveg"> = [];
  if (/\bjain\b|जैन/i.test(text)) dietaryRestrictions.push("jain");
  else if (/\bnon[\s-]?veg\b|नॉन[\s-]?वेज/i.test(text)) dietaryRestrictions.push("nonveg");
  else if (/\beggetarian\b|\begg\s*only\b|अंडा\s*ओनली/i.test(text)) dietaryRestrictions.push("eggetarian");
  else if (/\b(pure\s+)?veg(?:etarian)?\b|शाकाहारी|वेज/i.test(text)) dietaryRestrictions.push("veg");

  // Nutrition goals
  const nutritionGoals: Array<"high_protein" | "calorie_deficit" | "balanced"> = [];
  if (/high[\s-]?protein|protein[\s-]?rich|muscle|post[\s-]?workout|प्रोटीन/i.test(text)) {
    nutritionGoals.push("high_protein");
  } else if (/low[\s-]?cal|calorie\s*deficit|light\s*meal|diet\s*food|weight\s*loss|हल्का/i.test(text)) {
    nutritionGoals.push("calorie_deficit");
  } else if (/\bbalanced\b/i.test(text)) {
    nutritionGoals.push("balanced");
  }

  // Delivery ETA deadline
  const etaMatch = text.match(/(?:within|under|in|less than|kam)\s+(\d{1,3})\s*(?:min|mins|minutes|मिनट)\b/i);
  const maxEtaMinutes = etaMatch ? Math.min(180, Math.max(5, Number(etaMatch[1]))) : undefined;

  // Budget extraction & strict vs flexible mode
  // Strip IDs, delivery durations ("within 30 minutes"), and explicit quantities so they NEVER parse as ₹ amounts!
  const textWithoutIds = unquotedText
    .replace(/\b(?:c[a-z0-9]{18,30}|ord_[a-zA-Z0-9_-]{4,}|TG\d{3,}|R\d{3}|D\d{4})\b/g, " ")
    .replace(/\b\d{1,3}\s*(?:min|mins|minutes|hr|hrs|hours|मिनट|घंटे)\b/gi, " ")
    .replace(/\b(?:order|add|want|qty|quantity|make it)\s+(\d{1,2})\b/gi, " ");
  const amount = parseSpokenAmountInr(textWithoutIds);
  const hasStrictWord =
    /\b(strict|strictly|max|maximum|under|below|within|at most|not more than|no more than|se kam|ke andar)\b|से कम|अधिकतम|के अंदर/i.test(
      unquotedText,
    ) && !/\bnot\s+under\b/i.test(unquotedText);
  const budget =
    amount !== null && amount >= 20 && amount <= 100000
      ? { amountInr: amount, mode: hasStrictWord ? ("strict" as const) : ("flexible" as const) }
      : undefined;

  // Ordinal reference ("the first one", "dusra wala", etc.)
  let ordinalReference: number | undefined;
  for (const entry of ORDINAL_MAP) {
    if (entry.pattern.test(text)) {
      ordinalReference = entry.index;
      break;
    }
  }

  // Relative conversational references
  let relativeReference: StructuredIntent["relativeReference"];
  if (/same as yesterday|repeat last|order again|my usual|wahi wala|pichla wala|कल वाला/i.test(text)) {
    relativeReference = "same_as_yesterday";
  } else if (/cheaper|sasta|less expensive|lower price|सस्ता/i.test(text)) {
    relativeReference = "cheaper";
  } else if (/less spicy|mild|kam teekha|not spicy|कम तीखा/i.test(text)) {
    relativeReference = "less_spicy";
  } else if (/switch (?:the )?restaurant|different restaurant|another kitchen|restaurant badlo/i.test(text)) {
    relativeReference = "switch_restaurant";
  } else if (/add another|one more|aur ek|ek aur|एक और/i.test(text)) {
    relativeReference = "add_more";
  } else if (/\b(that one|this one|remove that|isko|usse|ye wala|wo wala|यह वाला|वह वाला)\b/i.test(text)) {
    relativeReference = "that_one";
  }

  // Detect group participants count / dietary mixes (e.g., "for 3 people: 1 jain, 1 veg, 1 nonveg")
  const groupParticipants: Array<{
    name: string;
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
  }> = [];
  const peopleCountMatch = text.match(/(?:for|group of)\s+(\d{1,2})\s+(?:people|friends|persons|log|dost)/i);
  if (peopleCountMatch) {
    const count = Math.min(8, Math.max(2, Number(peopleCountMatch[1])));
    for (let i = 1; i <= count; i++) {
      groupParticipants.push({
        name: `Guest ${i}`,
        diet: dietaryRestrictions[0] ?? "veg",
        allergens: [],
      });
    }
  }

  // Intent routing classification
  let intentType: AgentIntentType = "GENERAL_CONVERSATION";
  let confidence = 0.5;
  const requestedMutations: string[] = [];
  const ambiguityReasons: string[] = [];
  const missingFields: string[] = [];

  const isBudgetUpdate =
    (/\b(budget|limit|spend|kharch)\b|बजट|लिमिट/i.test(unquotedText) &&
      (/\b(increase|raise|set|make|update|change|decrease|reduce|lower|badha|badhao|kar|karo|rakh|rakho)\b|बढ़ा|सेट|कर|रख|रुपये/i.test(
        unquotedText,
      ) ||
        amount !== null)) ||
    (amount !== null &&
      /\b(ka|rupees?|rs\.?|inr)\b|का|रुपये|रुपए/i.test(unquotedText) &&
      /\b(budget|limit|500|5000)\b|बजट|लिमिट/i.test(recentText) &&
      !/\b(order|cart|add|dish|biryani|paneer)\b|ऑर्डर|कार्ट/i.test(lower));

  if (isNegatedCommand) {
    intentType = "GENERAL_CONVERSATION";
    confidence = 0.85;
  } else if (/\b(view|show|open|check|what(?:'s| is) in)\s+(?:my\s+)?cart\b|\bcart dikhao\b|कार्ट दिखाओ/i.test(unquotedText)) {
    intentType = "VIEW_CART";
    confidence = 0.95;
  } else if (
    /\b(my cart|cart(?:'s| ka)? total|how much(?: am i paying| is(?: my| the)?(?: cart| bill| order| total)?)?|kitna hua|total batao|calculate(?: my)?(?: cart)? total|(?:show|give)(?: me)?(?: the)?(?:\s+(?:final|full|itemized|total))*\s+bill|pura bill)\b|टोटल बताओ|कुल राशि|कितना हुआ/i.test(unquotedText) &&
    !/\b(plan|combo|compare|find|suggest|recommend|add|total\s+price|meals?|under\s*(?:₹|rs\.?)?\s*\d+|for\s+\d+|dinner|lunch|breakfast|including\s+tax|nutrition|nutritional|macro|macros|calories?|kcal|protein|carbs?|carbohydrates?|fat|fiber|fibre)\b/i.test(unquotedText)
  ) {
    intentType = "CALCULATE_TOTAL";
    confidence = 0.92;
  } else if (/\b(track|status|where is|eta|kahan pahucha)\b.*\b(order|delivery|rider)\b|ऑर्डर कहाँ/i.test(unquotedText) || Boolean(orderIdReference && !/cancel/i.test(unquotedText))) {
    intentType = "TRACK_ORDER";
    confidence = orderIdReference ? 0.96 : 0.86;
  } else if (/\b(cancel)\b.*order|ऑर्डर कैंसल/i.test(unquotedText)) {
    intentType = "CANCEL_ORDER";
    requestedMutations.push("cancel_order");
    confidence = orderIdReference ? 0.92 : 0.72;
    if (!orderIdReference) missingFields.push("orderId");
  } else if (/\b(is|are)\b.+\b(open|closed)\b|\bopen right now\b|\bkhula hai\b|खुला है/i.test(unquotedText)) {
    intentType = "CHECK_AVAILABILITY";
    confidence = restaurantReferences.length > 0 ? 0.92 : 0.75;
  } else if (isBudgetUpdate) {
    intentType = "UPDATE_BUDGET";
    requestedMutations.push("update_user_preferences");
    confidence = budget ? 0.93 : 0.65;
    if (!budget) {
      ambiguityReasons.push("Budget amount missing");
      missingFields.push("budget.amountInr");
    }
  } else if (/\b(change|switch|update|make me|set)\b.*\b(diet|veg|jain|non[\s-]?veg|eggetarian)\b|डाइट बदलो/i.test(unquotedText)) {
    intentType = "CHANGE_DIETARY_PREFERENCE";
    requestedMutations.push("update_user_preferences");
    confidence = dietaryRestrictions.length > 0 ? 0.88 : 0.6;
  } else if (
    /\b(remove|delete|drop|hata|hatao)\b|हटाओ/i.test(unquotedText) &&
    !/\b(after cooking|from cooking|from the recipe|peanuts?|nuts?|onion|garlic|mushrooms?|cheese|dairy|allergen|oil|spice)\b/i.test(unquotedText)
  ) {
    intentType = "REMOVE_FROM_CART";
    requestedMutations.push("remove_from_cart");
    confidence = dishReferences.length > 0 || ordinalReference || relativeReference === "that_one" ? 0.86 : 0.55;
  } else if (/^(?:make it|change quantity to|update quantity to|set qty to)\b/i.test(unquotedText) && quantity !== undefined) {
    intentType = "UPDATE_QTY";
    requestedMutations.push("update_qty");
    confidence = dishReferences.length > 0 || ordinalReference || relativeReference === "that_one" ? 0.88 : 0.55;
  } else if (relativeReference === "same_as_yesterday") {
    intentType = "REORDER_PREVIOUS";
    confidence = 0.82;
  } else if (/\b(compare|vs\.?|versus|better between)\b/i.test(unquotedText)) {
    intentType = /(nutrition|macro|calorie|kcal|protein|carb|fat|fiber|healthier)/i.test(unquotedText)
      ? "NUTRITION_COMPARE"
      : "COMPARE_DISHES";
    confidence = 0.88;
  } else if (
    /(nutrition|nutritional|macro|macros|calorie|calories|kcal|kitna\s+protein|kitni\s+calorie|protein\s+content|carbs?|carbohydrates?|fat\s+content|fiber|fibre|कैलोरी|प्रोटीन|पोषण)/i.test(
      unquotedText,
    ) &&
    !/\b(find|suggest|recommend|order|add\s+to\s+cart|buy|show\s+me.*meals?|high[\s-]?protein\s+(?:meals?|options?|combo|dinner|lunch|breakfast|veg|non[\s-]?veg)|weight[\s-]?loss\s+(?:meals?|plan|options?))\b/i.test(
      unquotedText,
    )
  ) {
    if (/\b(my\s+cart|in\s+my\s+cart|cart\s+ka|mera\s+cart|cart\s+calories|cart\s+nutrition)\b/i.test(unquotedText)) {
      intentType = "NUTRITION_CART";
      confidence = 0.92;
    } else if (/\b(how much|what is|tell me|give me|of|for|about|mein|ki|ka)\b|बताओ|कितन/i.test(unquotedText) || dishReferences.length > 0) {
      intentType = "NUTRITION_DISH";
      confidence = 0.88;
    } else {
      intentType = "NUTRITION_GENERAL";
      confidence = 0.82;
    }
  } else if (/\b(group|party|office lunch|friends|together)\b/i.test(unquotedText) && (groupParticipants.length > 0 || /plan|order|combo/i.test(unquotedText))) {
    intentType = "GROUP_PLAN";
    confidence = 0.8;
  } else if (/\b(plan my day|full day|whole day|meal plan|combo|dinner plan|lunch plan)\b|डाइट प्लान/i.test(unquotedText)) {
    intentType = "PLAN_MEAL_COMBO";
    confidence = 0.84;
  } else if (/\b(preview|lock bill|checkout summary)\b/i.test(unquotedText)) {
    intentType = "PREVIEW_ORDER";
    requestedMutations.push("preview_order");
    confidence = 0.86;
  } else if (/\b(place (?:the )?order|confirm (?:the )?order|yes place|checkout now)\b/i.test(unquotedText)) {
    intentType = "PLACE_ORDER";
    requestedMutations.push("place_order");
    confidence = 0.82;
  } else if (/\b(get menu|show menu|menu of|menu for)\b/i.test(unquotedText) || (restaurantReferences.length > 0 && /menu/i.test(unquotedText))) {
    intentType = "GET_MENU";
    confidence = restaurantReferences.length > 0 ? 0.94 : 0.72;
  } else if (/\b(add|daal|daalo)\b|डालो|जोड़ो/i.test(unquotedText)) {
    intentType = "ADD_TO_CART";
    requestedMutations.push("add_to_cart");
    confidence = dishReferences.length > 0 || ordinalReference ? 0.85 : 0.65;
  } else if (/\b(open|go to|navigate|take me to)\b.*\b(analytics|orders|profile|wallet|grocery|checkout|home|menu|reviews)\b/i.test(unquotedText)) {
    intentType = "NAVIGATE_APP";
    confidence = 0.88;
  } else if (
    cuisine ||
    budget ||
    nutritionGoals.length > 0 ||
    relativeReference === "cheaper" ||
    relativeReference === "less_spicy" ||
    /\b(find|search|suggest|recommend|show me|craving|hungry|eat|khana|bhook|dikhao|batao)\b|भूख|खाना|दिखाओ|बताओ/i.test(
      unquotedText,
    )
  ) {
    intentType = "SEARCH_FOOD";
    confidence = 0.78;
  }

  // Flag genuine ambiguity (e.g. "something nice", "make it two" with no target)
  if (/^\s*(?:something\s+(?:nice|good|tasty|yummy)|kuch\s+accha)\s*$/i.test(text)) {
    ambiguityReasons.push("Broad food request without cuisine, budget, or mood cue");
    missingFields.push("cuisine_or_mood");
  }
  if ((intentType === "UPDATE_QTY" || intentType === "REMOVE_FROM_CART") && dishReferences.length === 0 && !ordinalReference && !relativeReference) {
    ambiguityReasons.push("No unambiguous dish target specified");
    missingFields.push("dishReference");
  }

  const candidate: StructuredIntent = {
    intentType,
    city,
    budget,
    dietaryRestrictions,
    allergens,
    cuisine,
    dishReferences,
    restaurantReferences,
    ordinalReference,
    relativeReference,
    quantity,
    nutritionGoals,
    deliveryPreferences: {
      ...(maxEtaMinutes ? { maxEtaMinutes } : {}),
    },
    groupParticipants,
    requestedMutations,
    preferenceScope,
    isNegatedCommand,
    orderIdReference,
    language,
    ambiguity: {
      isAmbiguous: ambiguityReasons.length > 0,
      reasons: ambiguityReasons,
      missingFields,
    },
    confidence,
  };

  return StructuredIntentSchema.parse(candidate);
}

/**
 * Merges untrusted extracted constraints with the authenticated user's persistent
 * safety profile. HARD RULE: persistent allergies and stricter persistent diets
 * can NEVER be silently dropped or weakened by intent extraction.
 */
export function mergeSafeConstraints(
  intent: StructuredIntent,
  userProfile: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    city: string;
    budget: number;
  },
) {
  const persistentAllergens = userProfile.allergens.map((a) => a.trim().toLowerCase());
  const combinedAllergens = Array.from(
    new Set([...persistentAllergens, ...intent.allergens.map((a) => a.toLowerCase())]),
  );

  // Detect if user requested a dish that mentions one of their persistent avoided allergens
  const conflictingAllergens = persistentAllergens.filter((a) =>
    intent.allergens.includes(a),
  );

  // Diet changes only take effect through explicit `CHANGE_DIETARY_PREFERENCE` mutation
  const effectiveDiet = userProfile.diet;
  const effectiveBudget =
    intent.budget?.amountInr ?? userProfile.budget;
  const strictBudget = intent.budget?.mode === "strict";

  return {
    city: intent.city ?? userProfile.city,
    diet: effectiveDiet,
    allergens: combinedAllergens,
    persistentAllergens,
    conflictingAllergens,
    budgetInr: effectiveBudget,
    strictBudget,
  };
}
