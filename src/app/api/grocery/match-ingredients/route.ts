import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { matchRecipeIngredientsToCatalog } from "@/lib/grocery";

export const runtime = "nodejs";

const matchSchema = z.object({
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        quantityLabel: z.string().max(60).optional(),
        inPantry: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(30),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = matchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "Provide a non-empty ingredients array." },
        { status: 400 },
      );
    }

    const matches = await matchRecipeIngredientsToCatalog(parsed.data.ingredients);
    const availableCount = matches.filter((m) => m.matched?.isAvailable && !m.inPantry).length;
    return NextResponse.json({ matches, availableCount });
  } catch (err) {
    console.error("POST /api/grocery/match-ingredients failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to match ingredients." },
      { status: 500 },
    );
  }
}
