import { Diet, VegType } from "@prisma/client";

export const ALLOWED_DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type AllowedDiet = (typeof ALLOWED_DIETS)[number];

/**
 * Normalizes incoming dietary strings (e.g. "egg", "eggetarian", "vegetarian", "non-veg")
 * to our canonical Prisma `Diet` enum values.
 */
export function normalizeDiet(input: string): Diet {
  const v = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  switch (v) {
    case "veg":
    case "vegetarian":
      return "veg";
    case "jain":
      return "jain";
    case "egg":
    case "eggetarian":
    case "ovo":
    case "ovovegetarian":
      return "eggetarian";
    case "nonveg":
    case "nonvegetarian":
      return "nonveg";
    default:
      throw new Error(
        `Unsupported diet value "${input}". Expected one of: veg, jain, eggetarian, nonveg.`,
      );
  }
}

/**
 * Returns the VegType values permitted for a given user Diet.
 * Note: "jain" additionally requires `dish.jainFriendly === true`.
 */
export function allowedVegTypesForDiet(diet: Diet): VegType[] {
  switch (diet) {
    case "veg":
    case "jain":
      return ["veg"];
    case "eggetarian":
      return ["veg", "egg"];
    case "nonveg":
      return ["veg", "egg", "nonveg"];
  }
}

/**
 * Deterministic check for whether a dish satisfies a user's dietary profile.
 */
export function isDishAllowedForDiet(
  dish: { vegType: VegType; jainFriendly: boolean },
  diet: Diet,
): { allowed: boolean; reason?: string } {
  if (diet === "jain") {
    if (dish.vegType !== "veg" || !dish.jainFriendly) {
      return {
        allowed: false,
        reason: `Dish is not Jain-friendly (veg_type=${dish.vegType}, jain_friendly=${dish.jainFriendly}).`,
      };
    }
    return { allowed: true };
  }

  const permitted = allowedVegTypesForDiet(diet);
  if (!permitted.includes(dish.vegType)) {
    return {
      allowed: false,
      reason: `Dish veg_type "${dish.vegType}" violates user diet "${diet}".`,
    };
  }

  return { allowed: true };
}
