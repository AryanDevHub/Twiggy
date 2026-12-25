import { generateText } from "ai";
import { z } from "zod";
import {
  createGeminiModel,
  getOrderedGeminiKeys,
  isQuotaOrKeyExhaustedError,
  markGeminiKeyCooldown,
} from "./gemini";
import { stripJsonFences } from "./vision";
import { searchVerifiedCookingVideos } from "./youtube";

export const RecipeIngredientSchema = z.object({
  name: z.string().min(1).max(80),
  quantity: z.string().min(1).max(40),
  unit: z.string().max(30).default(""),
  optional: z.boolean().default(false),
});

export const RecipeSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(240).default(""),
  servings: z.number().int().min(1).max(12).default(2),
  prepMinutes: z.number().int().min(1).max(240),
  cookMinutes: z.number().int().min(1).max(360),
  difficulty: z.enum(["easy", "medium", "hard"]).default("easy"),
  ingredients: z.array(RecipeIngredientSchema).min(2).max(25),
  steps: z.array(z.string().min(4).max(400)).min(2).max(18),
  estimatedNutritionPerServing: z
    .object({
      kcalMin: z.number().int().min(0).max(3000),
      kcalMax: z.number().int().min(0).max(3500),
      proteinGramsMin: z.number().int().min(0).max(200),
      proteinGramsMax: z.number().int().min(0).max(250),
      carbsGramsMin: z.number().int().min(0).max(400),
      carbsGramsMax: z.number().int().min(0).max(450),
      fatGramsMin: z.number().int().min(0).max(200),
      fatGramsMax: z.number().int().min(0).max(250),
      source: z.literal("model_estimate").default("model_estimate"),
      disclaimer: z
        .string()
        .default("Illustrative estimate only — depends on exact ingredient brands, oils, and portions."),
    })
    .nullable()
    .default(null),
  safetyNote: z
    .string()
    .default(
      "Always verify packaged ingredient labels against your personal allergies and dietary requirements before cooking.",
    ),
});

export type GeneratedRecipe = z.infer<typeof RecipeSchema>;

export interface RecipeWithResources extends GeneratedRecipe {
  youtubeSearchUrl: string;
  youtubeVerifiedVideos: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    url: string;
  }>;
  groceryChecklist: GroceryChecklistItem[];
}

export interface GroceryChecklistItem {
  id: string;
  name: string;
  quantityLabel: string;
  inPantry: boolean;
  optional: boolean;
  source: "recipe_checklist";
}

/**
 * Legitimate YouTube search URL fallback — never fabricates a specific video ID.
 */
export function buildYouTubeSearchUrl(dishTitle: string, diet?: string): string {
  const cleanTitle = dishTitle.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim();
  const suffix = diet === "jain" ? "jain recipe" : diet === "veg" ? "veg recipe" : "recipe tutorial";
  const query = `${cleanTitle} ${suffix}`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

/**
 * Option A Grocery module: honest Ingredient Checklist + Pantry Toggles.
 * Zero invented inventory, prices, stock, or 10-minute delivery claims.
 */
export function buildGroceryChecklistFromRecipe(
  recipe: Pick<GeneratedRecipe, "ingredients">,
  existingPantryNames: string[] = [],
): GroceryChecklistItem[] {
  const pantrySet = new Set(
    existingPantryNames.map((n) => n.trim().toLowerCase()).filter(Boolean),
  );

  return recipe.ingredients.map((ing, idx) => {
    const qty = [ing.quantity, ing.unit].filter(Boolean).join(" ").trim();
    const key = ing.name.trim().toLowerCase();
    return {
      id: `ing-${idx + 1}-${key.replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`,
      name: ing.name.trim(),
      quantityLabel: qty || "as needed",
      inPantry: pantrySet.has(key),
      optional: Boolean(ing.optional),
      source: "recipe_checklist",
    };
  });
}

export function formatRecipeShoppingListText(
  recipeTitle: string,
  checklist: GroceryChecklistItem[],
): string {
  const missing = checklist.filter((i) => !i.inPantry);
  if (missing.length === 0) {
    return `${recipeTitle} — all ingredients marked in pantry!`;
  }
  const lines = missing.map(
    (i) => `- ${i.name} (${i.quantityLabel})${i.optional ? " [optional]" : ""}`,
  );
  return [`Shopping checklist for ${recipeTitle}:`, ...lines].join("\n");
}

export async function generateStructuredRecipe(params: {
  dishName: string;
  diet: string;
  allergens: string[];
  servings?: number;
  notes?: string;
}): Promise<RecipeWithResources> {
  const keys = getOrderedGeminiKeys();
  if (keys.length === 0) {
    throw new Error("No Gemini API key configured for recipe generation.");
  }

  const allergenRule =
    params.allergens.length > 0
      ? `MUST strictly exclude these allergens (do not include them even as optional): ${params.allergens.join(", ")}.`
      : "No declared allergens.";

  const prompt = `Generate a clear, practical, authentic home recipe for "${params.dishName}".
User diet: ${params.diet}.
${allergenRule}
Servings: ${params.servings ?? 2}.
${params.notes ? `Additional preferences: ${params.notes}` : ""}

Return ONLY valid JSON matching this exact structure (no markdown fences, no commentary):
{
  "title": "string",
  "description": "short 1-line summary",
  "servings": 2,
  "prepMinutes": 15,
  "cookMinutes": 25,
  "difficulty": "easy" | "medium" | "hard",
  "ingredients": [{ "name": "string", "quantity": "string", "unit": "string", "optional": false }],
  "steps": ["Step 1...", "Step 2..."],
  "estimatedNutritionPerServing": {
    "kcalMin": 250,
    "kcalMax": 380,
    "proteinGramsMin": 8,
    "proteinGramsMax": 14,
    "carbsGramsMin": 30,
    "carbsGramsMax": 45,
    "fatGramsMin": 8,
    "fatGramsMax": 14,
    "source": "model_estimate",
    "disclaimer": "Illustrative estimate only — depends on exact ingredient brands, oils, and portions."
  },
  "safetyNote": "Always verify packaged ingredient labels against your personal allergies and dietary requirements before cooking."
}`;

  let lastErr: unknown = null;
  for (const entry of keys) {
    try {
      const res = await generateText({
        model: createGeminiModel(entry.key),
        prompt,
        providerOptions: {
          google: { thinkingConfig: { thinkingBudget: 0 } },
        },
      });
      const jsonStr = stripJsonFences(res.text);
      const parsed = RecipeSchema.parse(JSON.parse(jsonStr));
      const youtubeVerifiedVideos = await searchVerifiedCookingVideos(
        parsed.title,
        params.diet,
        2,
      );
      return {
        ...parsed,
        youtubeSearchUrl: buildYouTubeSearchUrl(parsed.title, params.diet),
        youtubeVerifiedVideos,
        groceryChecklist: buildGroceryChecklistFromRecipe(parsed),
      };
    } catch (err) {
      lastErr = err;
      const check = isQuotaOrKeyExhaustedError(err);
      if (check.switchKey) {
        markGeminiKeyCooldown(entry.key, check.cooldownMs);
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Failed to generate recipe across all Gemini keys.");
}
