export type VoiceIntentType =
  | "UPDATE_BUDGET"
  | "GET_MEAL_PLAN"
  | "CHANGE_DIETARY_PREFERENCE"
  | "SET_NUTRITION_GOAL"
  | "SEARCH_FOOD"
  | "ADD_TO_CART"
  | "VIEW_CART"
  | "PLACE_ORDER"
  | "NAVIGATE_APP"
  | "QUERY_ORDER"
  | "GENERAL_CONVERSATION";

export interface ResolvedVoiceIntent {
  intent: VoiceIntentType;
  amountInr?: number;
  goal?: "high_protein" | "calorie_deficit" | "balanced";
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  confidence: "high" | "medium" | "low";
  needsClarification?: boolean;
}

const ENGLISH_ONES: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};

const HINDI_UNITS: Record<string, number> = {
  ek: 1,
  एक: 1,
  do: 2,
  दो: 2,
  teen: 3,
  तीन: 3,
  chaar: 4,
  char: 4,
  चार: 4,
  paanch: 5,
  panch: 5,
  पांच: 5,
  पाँच: 5,
  chhe: 6,
  छह: 6,
  saat: 7,
  सात: 7,
  aath: 8,
  आठ: 8,
  nau: 9,
  नौ: 9,
  das: 10,
  दस: 10,
};

/**
 * Extracts a spoken/written rupee amount from digits, English number words,
 * or Hindi/Hinglish number words (e.g. "5000", "five thousand", "paanch hazaar", "पांच हजार").
 */
export function parseSpokenAmountInr(rawText: string): number | null {
  const s = (rawText ?? "").trim();
  if (!s) return null;

  // 1. Explicit digits (supports ₹5,000 or 5000 or 5k)
  const kMatch = s.match(/\b(\d{1,3}(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    const val = Math.round(Number(kMatch[1]) * 1000);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const digitMatch = s.replace(/,/g, "").match(/(?:₹|rs\.?|inr)?\s*(\d{2,6})/i);
  if (digitMatch) {
    const val = Number(digitMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }

  const lower = s.toLowerCase();

  // 2. Hindi/Hinglish number phrases ("paanch hazaar", "do sau", "पांच हजार")
  const hindiThousand = lower.match(
    /\b(ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das)\s+(?:hazaar|hazar)\b/i,
  );
  if (hindiThousand) {
    const base = HINDI_UNITS[hindiThousand[1].toLowerCase()];
    if (base) return base * 1000;
  }
  const devanagariThousand = s.match(
    /(एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस)\s*(?:हजार|हज़ार)/,
  );
  if (devanagariThousand) {
    const base = HINDI_UNITS[devanagariThousand[1]];
    if (base) return base * 1000;
  }

  const hindiHundred = lower.match(
    /\b(ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das)\s+sau\b/i,
  );
  if (hindiHundred) {
    const base = HINDI_UNITS[hindiHundred[1].toLowerCase()];
    if (base) return base * 100;
  }
  const devanagariHundred = s.match(
    /(एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस)\s*सौ/,
  );
  if (devanagariHundred) {
    const base = HINDI_UNITS[devanagariHundred[1]];
    if (base) return base * 100;
  }

  // 3. English number words ("five thousand", "three hundred")
  const engThousand = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\s+thousand\b/i,
  );
  if (engThousand) {
    const base = ENGLISH_ONES[engThousand[1].toLowerCase()];
    if (base) return base * 1000;
  }
  const engHundred = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+hundred\b/i,
  );
  if (engHundred) {
    const base = ENGLISH_ONES[engHundred[1].toLowerCase()];
    if (base) return base * 100;
  }

  return null;
}

/**
 * Classifies multilingual (English, Hindi, Hinglish) user utterances into canonical
 * application intents using both the current utterance and recent conversation context.
 */
export function resolveMultilingualVoiceIntent(
  utterance: string,
  recentMessages: Array<{ role?: string; content?: string }> = [],
): ResolvedVoiceIntent {
  const s = (utterance ?? "").trim();
  const lower = s.toLowerCase();
  const amount = parseSpokenAmountInr(s);
  const recentText = recentMessages
    .slice(-4)
    .map((m) => m.content ?? "")
    .join(" ")
    .toLowerCase();

  // Budget updates (explicit or contextual "5000 ka")
  const explicitBudgetSignal =
    /\b(budget|बजट|limit|kharch|spend)\b/i.test(s) &&
    (/\b(increase|raise|set|make|update|change|badha|badhao|kar|karo|karna|rakh|rakho|बढ़ा|सेट|कर)\b/i.test(
      s,
    ) ||
      amount !== null);
  const contextualBudgetShortcut =
    amount !== null &&
    /\b(ka|rupees?|rs\.?|inr|का|रुपये)\b/i.test(s) &&
    /\b(budget|बजट|limit|500|5000)\b/i.test(recentText) &&
    !/\b(order|cart|add|dish|biryani|paneer)\b/i.test(lower);

  if (explicitBudgetSignal || contextualBudgetShortcut) {
    return {
      intent: "UPDATE_BUDGET",
      amountInr: amount ?? undefined,
      confidence: amount ? "high" : "medium",
      needsClarification: amount === null,
    };
  }

  if (/\b(meal plan|plan my day|full day|pure din|दिन का प्लान|डाइट प्लान)\b/i.test(s)) {
    const goal = /\b(protein|प्रोटीन|high[- ]protein)\b/i.test(s)
      ? "high_protein"
      : /\b(deficit|weight loss|low cal|kam calorie)\b/i.test(s)
        ? "calorie_deficit"
        : undefined;
    return {
      intent: "GET_MEAL_PLAN",
      amountInr: amount ?? undefined,
      goal,
      confidence: "high",
    };
  }

  if (/\b(veg|jain|eggetarian|non[- ]?veg|pure veg|शाकाहारी|जैन)\b/i.test(s) &&
      /\b(change|switch|make me|set|diet|preference|kar do|बदल)\b/i.test(s)) {
    const diet = /\bjain|जैन\b/i.test(s)
      ? "jain"
      : /\bnon[- ]?veg\b/i.test(s)
        ? "nonveg"
        : /\begg/i.test(s)
          ? "eggetarian"
          : "veg";
    return { intent: "CHANGE_DIETARY_PREFERENCE", diet, confidence: "high" };
  }

  if (/\b(high[- ]protein|protein|calorie deficit|balanced|प्रोटीन)\b/i.test(s) &&
      /\b(goal|mode|priorit|focus|target|rakho|set|चाहिए)\b/i.test(s)) {
    const goal = /\b(protein|प्रोटीन)\b/i.test(s)
      ? "high_protein"
      : /\b(deficit|weight loss)\b/i.test(s)
        ? "calorie_deficit"
        : "balanced";
    return { intent: "SET_NUTRITION_GOAL", goal, confidence: "high" };
  }

  if (/\b(place order|checkout|confirm order|order kar|ऑर्डर कर)\b/i.test(s)) {
    return { intent: "PLACE_ORDER", confidence: "high" };
  }

  if (/\b(view cart|show cart|my cart|open cart|cart dikhao|कार्ट)\b/i.test(s)) {
    return { intent: "VIEW_CART", confidence: "high" };
  }

  if (/\b(add|daal|daalo|डालो|जोड़ो)\b/i.test(s) &&
      (/\b(cart|second|first|third|last|dusra|pehla|wahi|this|that|option|वाला)\b/i.test(s) ||
        /\b(paneer|dosa|biryani|dal|roti)\b/i.test(s))) {
    return { intent: "ADD_TO_CART", confidence: "high" };
  }

  if (/\b(track|status|latest order|pichla order|kahan|कहाँ|ऑर्डर स्टेटस)\b/i.test(s)) {
    return { intent: "QUERY_ORDER", confidence: "high" };
  }

  if (/\b(open|go to|navigate|switch to|kholo|दिखाओ|खोलो)\b/i.test(s) &&
      /\b(analytics|orders|menu|earnings|settlements|reviews|profile|grocery|home|settings|डैशबोर्ड|प्रोफ़ाइल|एनालिटिक्स)\b/i.test(
        s,
      )) {
    return { intent: "NAVIGATE_APP", confidence: "high" };
  }

  if (/\b(find|search|show|dikhao|chahiye|under|sasta|cheaper|protein|paneer|restaurants?|खोजो|दिखाओ)\b/i.test(
    s,
  )) {
    return {
      intent: "SEARCH_FOOD",
      amountInr: amount ?? undefined,
      confidence: "high",
    };
  }

  return { intent: "GENERAL_CONVERSATION", confidence: "medium" };
}
