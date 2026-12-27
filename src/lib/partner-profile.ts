import { z } from "zod";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const UpdatePartnerProfileSchema = z
  .object({
    name: z.string().trim().min(3).max(120).optional(),
    description: z.string().trim().min(10).max(500).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s\-]{8,18}$/, "Invalid phone number format.")
      .optional(),
    address: z.string().trim().min(5).max(250).optional(),
    cuisine: z.string().trim().min(2).max(100).optional(),
    openHours: z
      .string()
      .trim()
      .regex(
        /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/,
        "openHours must use HH:MM-HH:MM 24-hour format.",
      )
      .optional(),
    isOpen: z.boolean().optional(),
    priceBand: z.number().int().min(1).max(4).optional(),
    expectedOpenHours: z.string().optional(),
    expectedIsOpen: z.boolean().optional(),
  })
  .strict();

export class PartnerProfileError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function getPartnerRestaurantProfile(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      id: true,
      name: true,
      city: true,
      cuisine: true,
      description: true,
      phone: true,
      address: true,
      openHours: true,
      isOpen: true,
      priceBand: true,
      rating: true,
      isDemo: true,
      isDemoTemplate: true,
    },
  });
  if (!restaurant) {
    throw new PartnerProfileError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }
  return restaurant;
}

export async function updatePartnerRestaurantProfile(
  restaurantId: string,
  rawInput: unknown,
) {
  const parsed = UpdatePartnerProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerProfileError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ??
        "Invalid or forbidden field in profile update.",
      400,
    );
  }
  const data = parsed.data;

  return prisma.$transaction(async (tx) => {
    const rest = await tx.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, isDemo: true, isDemoTemplate: true },
    });
    if (!rest) {
      throw new PartnerProfileError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
    }
    if (rest.isDemo || rest.isDemoTemplate) {
      throw new PartnerProfileError(
        "DEMO_TEMPLATE_IMMUTABLE",
        "Demo restaurant templates cannot be mutated.",
        403,
      );
    }

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = sanitizeDescription(data.name);
    if (data.description !== undefined) updateData.description = sanitizeDescription(data.description);
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.address !== undefined) updateData.address = sanitizeDescription(data.address);
    if (data.cuisine !== undefined) updateData.cuisine = sanitizeDescription(data.cuisine);
    if (data.openHours !== undefined) updateData.openHours = data.openHours;
    if (data.isOpen !== undefined) updateData.isOpen = data.isOpen;
    if (data.priceBand !== undefined) updateData.priceBand = data.priceBand;

    if (Object.keys(updateData).length === 0) {
      throw new PartnerProfileError("VALIDATION_ERROR", "No fields provided to update.", 400);
    }

    const cond = await tx.restaurant.updateMany({
      where: {
        id: restaurantId,
        ...(data.expectedOpenHours !== undefined
          ? { openHours: data.expectedOpenHours }
          : {}),
        ...(data.expectedIsOpen !== undefined
          ? { isOpen: data.expectedIsOpen }
          : {}),
      },
      data: updateData,
    });

    if (cond.count !== 1) {
      throw new PartnerProfileError(
        "CONCURRENT_PROFILE_CONFLICT",
        "Restaurant profile was modified concurrently. Refresh and try again.",
        409,
      );
    }

    return getPartnerRestaurantProfile(restaurantId);
  });
}
