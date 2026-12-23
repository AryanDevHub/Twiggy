import { z } from "zod";
import { normalizeDiet } from "./diet";

const dietSchema = z
  .string()
  .trim()
  .min(1)
  .transform((val, ctx) => {
    try {
      return normalizeDiet(val);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Invalid diet. Must be one of: "veg", "jain", "eggetarian" (or "egg"), "nonveg".',
      });
      return z.NEVER;
    }
  });

const allergensSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .transform((s) => s.toLowerCase()),
  )
  .default([])
  .transform((arr) => Array.from(new Set(arr)));

const fitnessGoalSchema = z
  .enum(["high_protein", "calorie_deficit", "balanced"])
  .optional()
  .nullable();

export const evalTokenRequestSchema = z.object({
  diet: dietSchema.default("veg"),
  allergens: allergensSchema,
  city: z.string().trim().min(1, "city is required"),
  budget: z.coerce.number().int().positive().max(100000).default(500),
  name: z.string().trim().min(1).max(100).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  fitnessGoal: fitnessGoalSchema,
});

export const profileCreateOrUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email().optional().nullable(),
  diet: dietSchema.optional(),
  allergens: allergensSchema.optional(),
  city: z.string().trim().min(1).max(100).optional(),
  budget: z.coerce.number().int().positive().max(100000).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  fitnessGoal: fitnessGoalSchema,
});
