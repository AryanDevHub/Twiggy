import assert from "node:assert/strict";
import test from "node:test";
import { detectLanguage, estimateMacroRanges, resolveReplyLanguage } from "@/lib/intelligence";
import {
  parseSpokenAmountInr,
  resolveMultilingualVoiceIntent,
} from "@/lib/multilingual-voice";

test("parseSpokenAmountInr extracts digits, English words, and Hindi/Hinglish numbers", () => {
  assert.equal(parseSpokenAmountInr("Increase my budget to 5000"), 5000);
  assert.equal(parseSpokenAmountInr("₹5,000"), 5000);
  assert.equal(parseSpokenAmountInr("Mera budget five thousand kar do"), 5000);
  assert.equal(parseSpokenAmountInr("Budget paanch hazaar set karna"), 5000);
  assert.equal(parseSpokenAmountInr("पांच हजार रुपये"), 5000);
  assert.equal(parseSpokenAmountInr("three hundred"), 300);
  assert.equal(parseSpokenAmountInr("do sau"), 200);
});

test("resolveMultilingualVoiceIntent maps English, Hindi, Hinglish, and contextual shortcuts to canonical intents", () => {
  // Contextual "5000 ka" after budget discussion -> UPDATE_BUDGET
  const contextual = resolveMultilingualVoiceIntent("5000 ka", [
    { role: "user", content: "What is my budget?" },
    { role: "assistant", content: "Your current budget limit is 500 rupees." },
  ]);
  assert.equal(contextual.intent, "UPDATE_BUDGET");
  assert.equal(contextual.amountInr, 5000);

  const enBudget = resolveMultilingualVoiceIntent("Increase my budget to 5000");
  assert.equal(enBudget.intent, "UPDATE_BUDGET");
  assert.equal(enBudget.amountInr, 5000);

  const hiBudget = resolveMultilingualVoiceIntent("Budget paanch hazaar set karna");
  assert.equal(hiBudget.intent, "UPDATE_BUDGET");
  assert.equal(hiBudget.amountInr, 5000);

  assert.equal(
    resolveMultilingualVoiceIntent("Mujhe kuch high protein options dikhao").intent,
    "SEARCH_FOOD",
  );
  assert.equal(
    resolveMultilingualVoiceIntent("Dusra wala add karo").intent,
    "ADD_TO_CART",
  );
  assert.equal(
    resolveMultilingualVoiceIntent("Pichla order kahan tak pahucha?").intent,
    "QUERY_ORDER",
  );
  assert.equal(
    resolveMultilingualVoiceIntent("Analytics kholo aur last month se compare karo").intent,
    "NAVIGATE_APP",
  );
  assert.equal(
    resolveMultilingualVoiceIntent("Plan my day high protein").intent,
    "GET_MEAL_PLAN",
  );
});

test("resolveMultilingualVoiceIntent handles Devanagari digits, compound Hindi numbers, allergens, removal, and preview", () => {
  const devDigitBudget = resolveMultilingualVoiceIntent("मेरा बजट 1500 कर दो।");
  assert.equal(devDigitBudget.intent, "UPDATE_BUDGET");
  assert.equal(devDigitBudget.amountInr, 1500);

  const devNumeralBudget = resolveMultilingualVoiceIntent("मेरा बजट १५०० रुपये कर दो।");
  assert.equal(devNumeralBudget.intent, "UPDATE_BUDGET");
  assert.equal(devNumeralBudget.amountInr, 1500);

  const devWordsBudget = resolveMultilingualVoiceIntent("मेरा बजट पंद्रह सौ रुपये कर दो।");
  assert.equal(devWordsBudget.intent, "UPDATE_BUDGET");
  assert.equal(devWordsBudget.amountInr, 1500);

  const hinglishBudget = resolveMultilingualVoiceIntent("Bhai budget teen sau rakhna.");
  assert.equal(hinglishBudget.intent, "UPDATE_BUDGET");
  assert.equal(hinglishBudget.amountInr, 300);

  assert.equal(
    resolveMultilingualVoiceIntent("Ek paneer dish add karo.").intent,
    "ADD_TO_CART",
  );
  assert.equal(
    resolveMultilingualVoiceIntent("Do butter naan add kar do.").intent,
    "ADD_TO_CART",
  );

  const peanutAvoid = resolveMultilingualVoiceIntent("Peanut nahi hona chahiye.");
  assert.equal(peanutAvoid.avoidAllergen, "peanut");

  assert.equal(resolveMultilingualVoiceIntent("Isko hata do.").intent, "REMOVE_FROM_CART");
  assert.equal(
    resolveMultilingualVoiceIntent("Order confirm karne se pehle total batao.").intent,
    "VIEW_CART",
  );

  // Unseen phrasing equivalents
  const unseenBudget = resolveMultilingualVoiceIntent("Yaar kharch limit dhai hazaar set kar");
  assert.equal(unseenBudget.intent, "UPDATE_BUDGET");
  assert.equal(unseenBudget.amountInr, 2500);
});

test("detectLanguage and resolveReplyLanguage handle English, Devanagari Hindi, and Hinglish", () => {
  assert.equal(detectLanguage("Show me high protein paneer dishes"), "en");
  assert.equal(detectLanguage("मेरा बजट पांच हजार कर दो"), "hi");
  assert.equal(detectLanguage("Mera budget paanch hazaar kar do"), "hinglish");
  assert.equal(resolveReplyLanguage("auto", "Dusra wala add karo"), "hinglish");
  assert.equal(resolveReplyLanguage("hi", "Show me options"), "hi");
});

test("estimateMacroRanges ranks protein-rich dishes above low-protein desserts/snacks", () => {
  const paneer = estimateMacroRanges({ name: "Paneer Tikka", vegType: "veg", price: 240 });
  const custard = estimateMacroRanges({ name: "Fruit Custard", vegType: "veg", price: 100 });
  const paniPuri = estimateMacroRanges({ name: "Pani Puri", vegType: "veg", price: 80 });
  assert.ok(paneer.proteinGramsMax > custard.proteinGramsMax);
  assert.ok(paneer.proteinGramsMax > paniPuri.proteinGramsMax);
});
