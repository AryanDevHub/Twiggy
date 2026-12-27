export type VoiceIntentType =
  | "UPDATE_BUDGET"
  | "GET_MEAL_PLAN"
  | "CHANGE_DIETARY_PREFERENCE"
  | "SET_NUTRITION_GOAL"
  | "SEARCH_FOOD"
  | "ADD_TO_CART"
  | "REMOVE_FROM_CART"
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
  avoidAllergen?: string;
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
  eleven: 11,
  twelve: 12,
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
  gyarah: 11,
  ग्यारह: 11,
  barah: 12,
  बारह: 12,
  terah: 13,
  तेरह: 13,
  chaudah: 14,
  चौदह: 14,
  pandrah: 15,
  पंद्रह: 15,
  पन्द्रह: 15,
  solah: 16,
  सोलह: 16,
  satrah: 17,
  सत्रह: 17,
  atharah: 18,
  अठारह: 18,
  unnis: 19,
  उन्नीस: 19,
  bees: 20,
  बीस: 20,
  pachees: 25,
  पच्चीस: 25,
  pachas: 50,
  पचास: 50,
};

/** Converts Devanagari numerals (०-९) to ASCII digits (0-9). */
export function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x0966),
  );
}

function hasAnyKeyword(
  text: string,
  asciiWords: string[],
  devanagariTerms: string[] = [],
): boolean {
  if (asciiWords.length > 0) {
    const asciiRe = new RegExp(`\\b(?:${asciiWords.join("|")})\\b`, "i");
    if (asciiRe.test(text)) return true;
  }
  for (const term of devanagariTerms) {
    if (text.includes(term)) return true;
  }
  return false;
}

/**
 * Extracts a spoken/written rupee amount from ASCII/Devanagari digits,
 * English number words, or Hindi/Hinglish number phrases (e.g. "5000", "१५००",
 * "panch hazaar", "पांच हजार", "पंद्रह सौ रुपये", "teen sau").
 */
export function parseSpokenAmountInr(rawText: string): number | null {
  const s = normalizeDevanagariDigits((rawText ?? "").trim());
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

  // 2. Special fractional Hindi hundred expressions ("dedh sau", "dhai sau")
  if (/(?:dedh|डेढ़)\s*(?:sau|सौ)/i.test(s)) return 150;
  if (/(?:dhai|ढाई)\s*(?:sau|सौ)/i.test(s)) return 250;
  if (/(?:dedh|डेढ़)\s*(?:hazaar|hazar|हजार|हज़ार)/i.test(s)) return 1500;
  if (/(?:dhai|ढाई)\s*(?:hazaar|hazar|हजार|हज़ार)/i.test(s)) return 2500;

  // 3. Hindi/Hinglish number phrases ("paanch hazaar", "pandrah sau", "पंद्रह सौ")
  const hindiKeys = Object.keys(HINDI_UNITS).join("|");
  const hindiThousandRe = new RegExp(
    `(?:^|\\s)(${hindiKeys})\\s*(?:hazaar|hazar|हजार|हज़ार)`,
    "i",
  );
  const hindiThousand = lower.match(hindiThousandRe) ?? s.match(hindiThousandRe);
  if (hindiThousand) {
    const base = HINDI_UNITS[hindiThousand[1].toLowerCase()] ?? HINDI_UNITS[hindiThousand[1]];
    if (base) return base * 1000;
  }

  const hindiHundredRe = new RegExp(
    `(?:^|\\s)(${hindiKeys})\\s*(?:sau|सौ)`,
    "i",
  );
  const hindiHundred = lower.match(hindiHundredRe) ?? s.match(hindiHundredRe);
  if (hindiHundred) {
    const base = HINDI_UNITS[hindiHundred[1].toLowerCase()] ?? HINDI_UNITS[hindiHundred[1]];
    if (base) return base * 100;
  }

  // 4. English number words ("five thousand", "three hundred")
  const engThousand = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\s+thousand\b/i,
  );
  if (engThousand) {
    const base = ENGLISH_ONES[engThousand[1].toLowerCase()];
    if (base) return base * 1000;
  }
  const engHundred = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|fifteen)\s+hundred\b/i,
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
  const s = normalizeDevanagariDigits((utterance ?? "").trim());
  const lower = s.toLowerCase();
  const amount = parseSpokenAmountInr(s);
  const recentText = normalizeDevanagariDigits(
    recentMessages
      .slice(-4)
      .map((m) => m.content ?? "")
      .join(" ")
      .toLowerCase(),
  );

  // Allergen avoidance check ("Peanut nahi hona chahiye", "मूंगफली मत डालना")
  const allergenMatch = s.match(
    /(peanut|peanuts|dairy|milk|gluten|soy|egg|shellfish|tree_nut|मूंगफली|दूध|ग्लूटेन)\s+(?:nahi|mat|free|without|avoid|नहीं|मत)/i,
  );
  const avoidAllergen = allergenMatch ? allergenMatch[1].toLowerCase() : undefined;

  // Budget updates (explicit or contextual "5000 ka" / "मेरा बजट पंद्रह सौ रुपये कर दो")
  const hasBudgetWord = hasAnyKeyword(
    s,
    ["budget", "limit", "kharch", "spend"],
    ["बजट", "सीमा", "लिमिट", "खर्च"],
  );
  const hasBudgetVerb = hasAnyKeyword(
    s,
    ["increase", "raise", "set", "make", "update", "change", "badha", "badhao", "kar", "karo", "karna", "rakh", "rakho", "rakhna"],
    ["बढ़ा", "सेट", "कर", "रख", "रुपये", "रुपए"],
  );
  const explicitBudgetSignal = hasBudgetWord && (hasBudgetVerb || amount !== null);

  const contextualBudgetShortcut =
    amount !== null &&
    hasAnyKeyword(s, ["ka", "rupees?", "rs\\.?", "inr"], ["का", "रुपये", "रुपए"]) &&
    hasAnyKeyword(recentText, ["budget", "limit", "500", "5000"], ["बजट", "लिमिट"]) &&
    !hasAnyKeyword(lower, ["order", "cart", "add", "dish", "biryani", "paneer"], ["ऑर्डर", "कार्ट"]);

  if (explicitBudgetSignal || contextualBudgetShortcut) {
    return {
      intent: "UPDATE_BUDGET",
      amountInr: amount ?? undefined,
      avoidAllergen,
      confidence: amount ? "high" : "medium",
      needsClarification: amount === null,
    };
  }

  // Pre-confirmation cart/total preview ("Order confirm karne se pehle total batao")
  if (
    hasAnyKeyword(
      s,
      ["view cart", "show cart", "my cart", "open cart", "cart dikhao", "total batao", "preview", "se pehle total"],
      ["कार्ट", "टोटल बताओ", "कुल राशि"],
    )
  ) {
    return { intent: "VIEW_CART", avoidAllergen, confidence: "high" };
  }

  // Remove item from cart ("Isko hata do", "इसे हटा दो")
  if (
    hasAnyKeyword(s, ["remove", "delete", "hata", "hatao", "nikalo"], ["हटा", "निकालो"])
  ) {
    return { intent: "REMOVE_FROM_CART", avoidAllergen, confidence: "high" };
  }

  if (
    hasAnyKeyword(
      s,
      ["meal plan", "plan my day", "full day", "pure din"],
      ["दिन का प्लान", "डाइट प्लान", "मील प्लान"],
    )
  ) {
    const goal = hasAnyKeyword(s, ["protein", "high[- ]protein"], ["प्रोटीन"])
      ? "high_protein"
      : hasAnyKeyword(s, ["deficit", "weight loss", "low cal", "kam calorie"], ["वजन कम"])
        ? "calorie_deficit"
        : undefined;
    return {
      intent: "GET_MEAL_PLAN",
      amountInr: amount ?? undefined,
      goal,
      avoidAllergen,
      confidence: "high",
    };
  }

  if (
    hasAnyKeyword(s, ["veg", "jain", "eggetarian", "non[- ]?veg", "pure veg"], ["शाकाहारी", "जैन"]) &&
    hasAnyKeyword(s, ["change", "switch", "make me", "set", "diet", "preference", "kar do"], ["बदल", "कर दो"])
  ) {
    const diet = /jain|जैन/i.test(s)
      ? "jain"
      : /non[- ]?veg/i.test(s)
        ? "nonveg"
        : /egg/i.test(s)
          ? "eggetarian"
          : "veg";
    return { intent: "CHANGE_DIETARY_PREFERENCE", diet, avoidAllergen, confidence: "high" };
  }

  if (
    hasAnyKeyword(s, ["high[- ]protein", "protein", "calorie deficit", "balanced"], ["प्रोटीन"]) &&
    hasAnyKeyword(s, ["goal", "mode", "priorit", "focus", "target", "rakho", "set"], ["चाहिए", "रखो"])
  ) {
    const goal = hasAnyKeyword(s, ["protein"], ["प्रोटीन"])
      ? "high_protein"
      : /deficit|weight loss/i.test(s)
        ? "calorie_deficit"
        : "balanced";
    return { intent: "SET_NUTRITION_GOAL", goal, avoidAllergen, confidence: "high" };
  }

  if (
    hasAnyKeyword(
      s,
      ["place order", "checkout", "confirm order", "order kar", "order place"],
      ["ऑर्डर कर", "ऑर्डर कन्फर्म"],
    )
  ) {
    return { intent: "PLACE_ORDER", avoidAllergen, confidence: "high" };
  }

  if (
    hasAnyKeyword(s, ["add", "daal", "daalo", "order"], ["डालो", "जोड़ो", "मंगाओ"]) &&
    (hasAnyKeyword(
      s,
      ["cart", "second", "first", "third", "last", "dusra", "pehla", "wahi", "this", "that", "option"],
      ["वाला", "कार्ट"],
    ) ||
      hasAnyKeyword(
        s,
        ["paneer", "dosa", "biryani", "dal", "roti", "naan", "thali", "dish"],
        ["पनीर", "डोसा", "बिरयानी", "दाल", "रोटी", "नान"],
      ))
  ) {
    return { intent: "ADD_TO_CART", avoidAllergen, confidence: "high" };
  }

  if (
    hasAnyKeyword(
      s,
      ["track", "status", "latest order", "pichla order", "kahan"],
      ["कहाँ", "ऑर्डर स्टेटस"],
    )
  ) {
    return { intent: "QUERY_ORDER", confidence: "high" };
  }

  if (
    hasAnyKeyword(s, ["open", "go to", "navigate", "switch to", "kholo"], ["दिखाओ", "खोलो"]) &&
    hasAnyKeyword(
      s,
      ["analytics", "orders", "menu", "earnings", "settlements", "reviews", "profile", "grocery", "home", "settings"],
      ["डैशबोर्ड", "प्रोफ़ाइल", "एनालिटिक्स"],
    )
  ) {
    return { intent: "NAVIGATE_APP", confidence: "high" };
  }

  if (
    hasAnyKeyword(
      s,
      ["find", "search", "show", "dikhao", "chahiye", "under", "sasta", "cheaper", "protein", "paneer", "restaurants?"],
      ["खोजो", "दिखाओ", "चाहिए"],
    ) ||
    Boolean(avoidAllergen)
  ) {
    return {
      intent: "SEARCH_FOOD",
      amountInr: amount ?? undefined,
      avoidAllergen,
      confidence: "high",
    };
  }

  return { intent: "GENERAL_CONVERSATION", avoidAllergen, confidence: "medium" };
}
