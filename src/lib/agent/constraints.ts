import type { Diet, User } from "@prisma/client";
import type { StructuredIntent } from "./intent";
import { stricterDiet } from "./planner";
import type { AgentSessionState } from "./state";

export type BudgetScope = "saved_default" | "meal" | "cart" | "daily" | "group";

export interface EffectiveConstraints {
  savedDefaultBudgetInr: number;
  effectiveBudgetInr: number;
  budgetScope: BudgetScope;
  strictBudget: boolean;
  diet: Diet;
  persistentAllergens: string[];
  tempAllergens: string[];
  effectiveAllergens: string[];
  cuisine?: string;
  avoidOily?: boolean;
  maxSpiceLevel?: number;
  maxEtaMinutes?: number;
  nutritionGoal?: "high_protein" | "calorie_deficit" | "balanced";
}

/**
 * Detects whether the user explicitly asked to change their PERMANENT saved
 * profile preference (versus a temporary meal/daily/conversation budget).
 */
export function isExplicitPermanentPreferenceRequest(rawText: string): boolean {
  const t = (rawText ?? "").trim();
  if (!t) return false;
  if (/\b(don'?t|do not|never)\s+(?:permanently\s+)?change\b|permanently\s+change\s+my\s+usual/i.test(t)) {
    return false;
  }
  return /\b(always|permanently|default|save(?:\s+this)?\s+(?:in|to)\s+my\s+profile|update\s+my\s+profile|from\s+now\s+on|usual\s+budget|increase\s+my\s+budget|lower\s+my\s+budget|my\s+permanent)\b|हमेशा\s+के\s+लिए/i.test(
    t,
  );
}

/**
 * Detects budget-only constraint statements ("Keep it under ₹300, including delivery")
 * which MUST NOT trigger cart mutations or permanent profile updates.
 */
export function isBudgetOnlyConstraintText(rawText: string): boolean {
  const t = (rawText ?? "").trim();
  if (!t) return false;
  if (/\b(add|put|cart\s+mein|daal|order\s+it|place\s+order|checkout|plan\s+(?:dinner|lunch|breakfast|meals?)|show\s+me)\b/i.test(t)) {
    return false;
  }
  return /(?:keep\s+it|stay|budget|limit|max(?:imum)?|under|below|andar)\s+(?:strictly\s+)?(?:under|below|within|at|to)?\s*[₹rs.]*\s*\d{2,6}/i.test(
    t,
  );
}

/**
 * Detects non-oily preference statements ("don't want anything oily", "less oil").
 */
export function detectsAvoidOily(rawText: string): boolean {
  return /\b(not\s+oily|non-?oily|no\s+oil|less\s+oil|avoid\s+oily|anything\s+oily|don'?t\s+want.*oily|kam\s+tel|bina\s+tel)\b/i.test(
    rawText ?? "",
  );
}

/**
 * Updates authoritative session constraints BEFORE invoking the LLM so valid
 * conversation budgets, temporary allergies, and oil/diet preferences persist
 * independently of provider timeouts or stream failures.
 */
export function applyTurnConstraintsToSession(
  state: AgentSessionState,
  intent: StructuredIntent,
  rawText: string,
  user: Pick<User, "diet" | "allergens" | "budget" | "city">,
): {
  newlyAddedTempAllergens: string[];
  budgetUpdated: boolean;
  budgetScope: BudgetScope;
} {
  let budgetUpdated = false;
  const newlyAddedTempAllergens: string[] = [];

  if (intent.cuisine) {
    state.activeConstraints.cuisine = intent.cuisine;
  }
  if (intent.deliveryPreferences.maxEtaMinutes !== undefined) {
    state.activeConstraints.maxEtaMinutes = intent.deliveryPreferences.maxEtaMinutes;
  }
  if (intent.nutritionGoals[0]) {
    state.activeConstraints.nutritionGoal = intent.nutritionGoals[0];
  }
  if (detectsAvoidOily(rawText)) {
    state.tempPreferences.avoidOily = true;
  }

  let budgetScope: BudgetScope =
    (state.activeConstraints.budgetScope as BudgetScope | undefined) ?? "saved_default";
  if (intent.budget) {
    const isDaily = /\b(daily|full\s+day|whole\s+day|per\s+day|day\s+budget)\b/i.test(rawText);
    const isGroup = /\b(friends?|people|group|persons?|diners?)\b/i.test(rawText);
    budgetScope = isDaily ? "daily" : isGroup ? "group" : "cart";
    state.activeConstraints.budgetInr = intent.budget.amountInr;
    state.activeConstraints.strictBudget =
      intent.budget.mode === "strict" ||
      /\b(strict|strictly|exact|exactly|under|below|max(?:imum)?|including\s+delivery|andar|se\s+zyada\s+nahi)\b/i.test(
        rawText,
      );
    state.activeConstraints.budgetScope = budgetScope;
    budgetUpdated = true;
  }

  // Record newly expressed allergies safely in session state immediately
  const existingTemp = new Set(
    (state.activeConstraints.tempAllergens ?? []).map((a) => a.toLowerCase()),
  );
  const permanentSet = new Set((user.allergens ?? []).map((a) => a.toLowerCase()));
  for (const a of intent.allergens) {
    const norm = a.trim().toLowerCase();
    if (!norm) continue;
    if (!existingTemp.has(norm) && !permanentSet.has(norm)) {
      newlyAddedTempAllergens.push(norm);
    }
    existingTemp.add(norm);
  }
  if (existingTemp.size > 0) {
    state.activeConstraints.tempAllergens = Array.from(existingTemp);
  }

  // Temporary stricter diet (never silently weakens saved user.diet)
  if (intent.dietaryRestrictions.length > 0 && !isExplicitPermanentPreferenceRequest(rawText)) {
    const strictest = intent.dietaryRestrictions.reduce<Diet>(
      (acc, d) => stricterDiet(acc, d),
      state.activeConstraints.tempDiet ?? user.diet,
    );
    if (strictest !== user.diet) {
      state.activeConstraints.tempDiet = strictest;
    }
  }

  return { newlyAddedTempAllergens, budgetUpdated, budgetScope };
}

/**
 * Single effective constraint resolver shared across fast paths, commerce
 * safety checks, optimizer, daily planner, and system prompt construction.
 * Never silently replaces an explicit conversation budget with User.budget.
 */
export function resolveEffectiveConstraints(
  user: Pick<User, "diet" | "allergens" | "budget" | "city">,
  state: AgentSessionState,
): EffectiveConstraints {
  const savedDefaultBudgetInr = user.budget;
  const effectiveBudgetInr =
    state.activeConstraints.budgetInr ?? savedDefaultBudgetInr;
  const budgetScope: BudgetScope = state.activeConstraints.budgetInr
    ? ((state.activeConstraints.budgetScope as BudgetScope | undefined) ?? "cart")
    : "saved_default";
  const strictBudget = Boolean(state.activeConstraints.strictBudget);
  const persistentAllergens = Array.from(
    new Set((user.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean)),
  );
  const tempAllergens = Array.from(
    new Set((state.activeConstraints.tempAllergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean)),
  );
  const effectiveAllergens = Array.from(
    new Set([...persistentAllergens, ...tempAllergens]),
  );
  const diet = state.activeConstraints.tempDiet
    ? stricterDiet(user.diet, state.activeConstraints.tempDiet)
    : user.diet;

  return {
    savedDefaultBudgetInr,
    effectiveBudgetInr,
    budgetScope,
    strictBudget,
    diet,
    persistentAllergens,
    tempAllergens,
    effectiveAllergens,
    cuisine: state.activeConstraints.cuisine,
    avoidOily: state.tempPreferences.avoidOily,
    maxSpiceLevel: state.tempPreferences.maxSpiceLevel,
    maxEtaMinutes: state.activeConstraints.maxEtaMinutes,
    nutritionGoal: state.activeConstraints.nutritionGoal,
  };
}

/**
 * Computes effective user view for downstream commerce/policy helpers so
 * temporary session allergies & stricter diets are strictly enforced even
 * without permanently mutating the User DB row.
 */
export function withEffectiveSafetyProfile(
  user: User,
  effective: EffectiveConstraints,
): User {
  return {
    ...user,
    diet: effective.diet,
    allergens: effective.effectiveAllergens,
    budget: effective.effectiveBudgetInr,
  };
}

export function formatEffectiveConstraintsForPrompt(
  eff: EffectiveConstraints,
  currentCartTotalInr: number,
): string {
  const lines = [
    `## Effective Session Constraints (Authoritative — DO NOT override with saved defaults)`,
    `- **Effective Maximum Budget:** ₹${eff.effectiveBudgetInr} (${eff.strictBudget ? "STRICT MAX incl. 5% GST + ₹30/kitchen delivery" : "flexible"}; scope: \`${eff.budgetScope}\`)`,
    `- Saved Default Profile Budget: ₹${eff.savedDefaultBudgetInr} (DO NOT revert to this if Effective Maximum differs)`,
    `- Effective Diet: **${eff.diet}**`,
    `- Persistent Allergens: ${eff.persistentAllergens.length ? eff.persistentAllergens.join(", ") : "none"}`,
    `- Conversation/Temp Allergens: ${eff.tempAllergens.length ? eff.tempAllergens.join(", ") : "none"}`,
    `- Effective Blocked Allergens: ${eff.effectiveAllergens.length ? eff.effectiveAllergens.join(", ") : "none"}`,
  ];
  if (eff.avoidOily) {
    lines.push(`- Oil Preference: **Avoid oily/deep-fried dishes** (do NOT claim unknown prep methods as verified oil-free).`);
  }
  if (currentCartTotalInr > eff.effectiveBudgetInr) {
    lines.push(
      `- **BUDGET CONFLICT ALERT:** Current cart payable is **₹${currentCartTotalInr}**, which is **₹${currentCartTotalInr - eff.effectiveBudgetInr} ABOVE** the effective ₹${eff.effectiveBudgetInr} maximum. Acknowledge this explicitly and clarify whether ₹${eff.effectiveBudgetInr} applies to a replacement/entire cart or a new meal — do NOT ignore the existing cart!`,
    );
  }
  return lines.join("\n");
}
