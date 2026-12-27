import crypto from "node:crypto";
import { Prisma, type VegType } from "@prisma/client";
import { z } from "zod";
import { CustomizationGroupsSchema } from "@/lib/dish-variants";
import type { PartnerMemberRole } from "@/lib/partner-auth";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

const DEFAULT_DISH_IMAGE =
  "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80";

export const CreateDishInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(60).default("Mains"),
    description: z.string().trim().max(400).optional().default(""),
    vegType: z.enum(["veg", "egg", "nonveg"]),
    jainFriendly: z.boolean().default(false),
    spiceLevel: z.number().int().min(0).max(5).default(2),
    allergens: z
      .array(z.string().trim().min(1).max(30).transform((s) => s.toLowerCase()))
      .max(10)
      .default([]),
    price: z.number().int().min(10, "Price must be at least ₹10.").max(50000, "Price cannot exceed ₹50,000."),
    prepMinutes: z.number().int().min(5).max(180).default(20),
    imageUrl: z.string().trim().url().startsWith("https://").optional(),
    fitnessTags: z.array(z.string().trim().min(1).max(30)).max(6).optional(),
    isAvailable: z.boolean().default(true),
    customizationGroups: CustomizationGroupsSchema.optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.vegType !== "veg" && val.jainFriendly) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only veg dishes can be marked jainFriendly.",
        path: ["jainFriendly"],
      });
    }
  });

export const UpdateDishInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    category: z.string().trim().min(2).max(60).optional(),
    description: z.string().trim().max(400).optional(),
    vegType: z.enum(["veg", "egg", "nonveg"]).optional(),
    jainFriendly: z.boolean().optional(),
    spiceLevel: z.number().int().min(0).max(5).optional(),
    allergens: z
      .array(z.string().trim().min(1).max(30).transform((s) => s.toLowerCase()))
      .max(10)
      .optional(),
    price: z.number().int().min(10).max(50000).optional(),
    prepMinutes: z.number().int().min(5).max(180).optional(),
    imageUrl: z.string().trim().url().startsWith("https://").optional(),
    isAvailable: z.boolean().optional(),
    expectedIsAvailable: z.boolean().optional(),
    customizationGroups: CustomizationGroupsSchema.optional().nullable(),
  })
  .strict();

export class PartnerMenuError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * STAFF may toggle dish availability (`isAvailable` only); OWNER/MANAGER can edit all fields.
 */
export function canRoleMutateDishPayload(
  role: PartnerMemberRole,
  payload: z.infer<typeof UpdateDishInputSchema>,
): boolean {
  if (role === "OWNER" || role === "MANAGER") return true;
  const keys = Object.keys(payload).filter(
    (k) => payload[k as keyof typeof payload] !== undefined,
  );
  return (
    keys.length > 0 &&
    keys.every((k) => k === "isAvailable" || k === "expectedIsAvailable")
  );
}

export async function listPartnerDishes(restaurantId: string) {
  return prisma.dish.findMany({
    where: { restaurantId },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}

export async function createPartnerDish(restaurantId: string, rawInput: unknown) {
  const parsed = CreateDishInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerMenuError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid dish payload.",
      400,
    );
  }
  const data = parsed.data;
  const cleanName = sanitizeDescription(data.name);

  return prisma.$transaction(async (tx) => {
    const rest = await tx.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, isDemo: true, isDemoTemplate: true },
    });
    if (!rest) {
      throw new PartnerMenuError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
    }
    if (rest.isDemo || rest.isDemoTemplate) {
      throw new PartnerMenuError(
        "DEMO_TEMPLATE_IMMUTABLE",
        "Demo restaurant templates cannot be mutated.",
        403,
      );
    }

    const dup = await tx.dish.findFirst({
      where: {
        restaurantId,
        name: { equals: cleanName, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (dup) {
      throw new PartnerMenuError(
        "DUPLICATE_DISH_NAME",
        `A dish named "${cleanName}" already exists in this menu.`,
        409,
      );
    }

    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    return tx.dish.create({
      data: {
        id: `D_P_${suffix}`,
        restaurantId,
        name: cleanName,
        category: sanitizeDescription(data.category),
        description: sanitizeDescription(data.description),
        vegType: data.vegType as VegType,
        jainFriendly: data.jainFriendly,
        spiceLevel: data.spiceLevel,
        allergens: Array.from(new Set(data.allergens)),
        price: data.price,
        prepMinutes: data.prepMinutes,
        rating: 4.5,
        imageUrl: data.imageUrl ?? DEFAULT_DISH_IMAGE,
        fitnessTags:
          data.fitnessTags ?? (data.jainFriendly ? ["jain_friendly"] : []),
        isAvailable: data.isAvailable,
        ...(data.customizationGroups !== undefined
          ? {
              customizationGroups:
                data.customizationGroups === null
                  ? Prisma.JsonNull
                  : (data.customizationGroups as unknown as Prisma.InputJsonValue),
            }
          : {}),
      },
    });
  });
}

export async function updatePartnerDish(
  restaurantId: string,
  dishId: string,
  role: PartnerMemberRole,
  rawInput: unknown,
) {
  const parsed = UpdateDishInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerMenuError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid dish update payload.",
      400,
    );
  }
  const data = parsed.data;
  if (!canRoleMutateDishPayload(role, data)) {
    throw new PartnerMenuError(
      "FORBIDDEN_INSUFFICIENT_ROLE",
      "STAFF may only toggle dish availability.",
      403,
    );
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.dish.findFirst({
      where: { id: dishId, restaurantId },
      include: { restaurant: { select: { isDemo: true, isDemoTemplate: true } } },
    });
    if (!existing) {
      throw new PartnerMenuError("DISH_NOT_FOUND", "Dish not found for this restaurant.", 404);
    }
    if (existing.restaurant.isDemo || existing.restaurant.isDemoTemplate) {
      throw new PartnerMenuError(
        "DEMO_TEMPLATE_IMMUTABLE",
        "Demo restaurant templates cannot be mutated.",
        403,
      );
    }

    const nextVegType = (data.vegType ?? existing.vegType) as VegType;
    const nextJain = data.jainFriendly ?? existing.jainFriendly;
    if (nextVegType !== "veg" && nextJain) {
      throw new PartnerMenuError(
        "VALIDATION_ERROR",
        "Only veg dishes can be marked jainFriendly.",
        400,
      );
    }

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = sanitizeDescription(data.name);
    if (data.category !== undefined) updateData.category = sanitizeDescription(data.category);
    if (data.description !== undefined) updateData.description = sanitizeDescription(data.description);
    if (data.vegType !== undefined) updateData.vegType = data.vegType;
    if (data.jainFriendly !== undefined) updateData.jainFriendly = data.jainFriendly;
    if (data.spiceLevel !== undefined) updateData.spiceLevel = data.spiceLevel;
    if (data.allergens !== undefined) updateData.allergens = Array.from(new Set(data.allergens));
    if (data.customizationGroups !== undefined) {
      updateData.customizationGroups =
        data.customizationGroups === null
          ? Prisma.JsonNull
          : (data.customizationGroups as unknown as Prisma.InputJsonValue);
    }
    if (data.price !== undefined) updateData.price = data.price;
    if (data.prepMinutes !== undefined) updateData.prepMinutes = data.prepMinutes;
    if (data.imageUrl !== undefined) updateData.imageUrl = data.imageUrl;
    if (data.isAvailable !== undefined) updateData.isAvailable = data.isAvailable;

    if (Object.keys(updateData).length === 0) {
      throw new PartnerMenuError("VALIDATION_ERROR", "No fields provided to update.", 400);
    }

    const cond = await tx.dish.updateMany({
      where: {
        id: dishId,
        restaurantId,
        ...(data.expectedIsAvailable !== undefined
          ? { isAvailable: data.expectedIsAvailable }
          : {}),
      },
      data: updateData,
    });

    if (cond.count !== 1) {
      throw new PartnerMenuError(
        "STALE_DISH_STATE",
        "Dish state changed concurrently. Refresh and try again.",
        409,
      );
    }

    return tx.dish.findUniqueOrThrow({ where: { id: dishId } });
  });
}

export async function archiveOrDeletePartnerDish(
  restaurantId: string,
  dishId: string,
  mode: "archive" | "delete" = "archive",
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.dish.findFirst({
      where: { id: dishId, restaurantId },
      include: { restaurant: { select: { isDemo: true, isDemoTemplate: true } } },
    });
    if (!existing) {
      throw new PartnerMenuError("DISH_NOT_FOUND", "Dish not found for this restaurant.", 404);
    }
    if (existing.restaurant.isDemo || existing.restaurant.isDemoTemplate) {
      throw new PartnerMenuError(
        "DEMO_TEMPLATE_IMMUTABLE",
        "Demo restaurant templates cannot be mutated.",
        403,
      );
    }

    if (mode === "archive") {
      const archived = await tx.dish.update({
        where: { id: dishId },
        data: { isAvailable: false },
      });
      return { mode: "archive" as const, dish: archived };
    }

    await tx.dish.delete({ where: { id: dishId } });
    return { mode: "delete" as const, deletedDishId: dishId };
  });
}
