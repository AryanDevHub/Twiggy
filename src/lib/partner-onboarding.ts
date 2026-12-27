import crypto from "node:crypto";
import { z } from "zod";
import { getCityCenter, normalizeCityName } from "@/lib/city-coords";
import { sanitizeDescription } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

export const InitialDishInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60).default("Mains"),
  description: z.string().trim().max(300).optional().default(""),
  vegType: z.enum(["veg", "egg", "nonveg"]),
  jainFriendly: z.boolean().default(false),
  spiceLevel: z.number().int().min(0).max(5).default(2),
  allergens: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  price: z.number().int().min(20).max(50000),
  prepMinutes: z.number().int().min(5).max(120).default(20),
});

export const RestaurantApplicationInputSchema = z.object({
  restaurantName: z.string().trim().min(3).max(120),
  ownerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  city: z.string().trim().min(2).max(60),
  address: z.string().trim().min(5).max(250),
  cuisine: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(500),
  openHours: z.string().trim().min(5).max(40).default("09:00-23:00"),
  fssaiNumber: z
    .string()
    .trim()
    .regex(/^\d{14}$/, "FSSAI license number must be exactly 14 digits."),
  initialMenu: z.array(InitialDishInputSchema).min(1).max(20),
});

export const AdminReviewApplicationSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  reviewNote: z.string().trim().max(400).optional().default(""),
});

export type RestaurantApplicationInput = z.infer<
  typeof RestaurantApplicationInputSchema
>;

export class PartnerOnboardingError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const DEFAULT_DISH_IMAGE =
  "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80";

/**
 * Pure validation helper for onboarding eligibility.
 * Demo/guest accounts cannot submit real production partner applications.
 */
export function canSubmitPartnerApplication(user: {
  id: string;
  isDemo: boolean;
  isGuest: boolean;
}): { allowed: true } | { allowed: false; code: string; reason: string; status: number } {
  if (user.isDemo || user.isGuest) {
    return {
      allowed: false,
      code: "DEMO_PRODUCTION_ISOLATION",
      reason: "Demo and guest accounts cannot submit real restaurant applications. Use Partner Demo mode instead.",
      status: 403,
    };
  }
  return { allowed: true };
}

/**
 * Creates a PENDING RestaurantApplication for an authenticated non-demo user.
 * Pending and rejected applications never create Restaurant rows, keeping them hidden from customer search.
 */
export async function submitPartnerApplication(
  user: { id: string; isDemo: boolean; isGuest: boolean },
  rawInput: unknown,
) {
  const eligibility = canSubmitPartnerApplication(user);
  if (!eligibility.allowed) {
    throw new PartnerOnboardingError(
      eligibility.code,
      eligibility.reason,
      eligibility.status,
    );
  }

  const parsed = RestaurantApplicationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new PartnerOnboardingError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid restaurant application payload.",
      400,
    );
  }

  const data = parsed.data;
  const existingPending = await prisma.restaurantApplication.findFirst({
    where: { applicantUserId: user.id, status: "PENDING" },
    select: { id: true },
  });
  if (existingPending) {
    throw new PartnerOnboardingError(
      "APPLICATION_ALREADY_PENDING",
      "You already have a pending restaurant application under review.",
      409,
    );
  }

  const sanitizedMenu = data.initialMenu.map((item) => ({
    ...item,
    name: sanitizeDescription(item.name),
    description: sanitizeDescription(item.description),
    jainFriendly: item.vegType === "veg" ? item.jainFriendly : false,
  }));

  return prisma.restaurantApplication.create({
    data: {
      applicantUserId: user.id,
      restaurantName: sanitizeDescription(data.restaurantName),
      ownerName: sanitizeDescription(data.ownerName),
      phone: data.phone,
      city: normalizeCityName(data.city),
      address: sanitizeDescription(data.address),
      cuisine: sanitizeDescription(data.cuisine),
      description: sanitizeDescription(data.description),
      openHours: data.openHours,
      fssaiNumber: data.fssaiNumber,
      initialMenuJson: sanitizedMenu,
      status: "PENDING",
    },
  });
}

/**
 * Admin-only atomic approval/rejection transaction.
 * Approving creates the live Restaurant, initial Dishes, and OWNER RestaurantMember atomically.
 */
export async function reviewPartnerApplication(
  adminUserId: string,
  applicationId: string,
  rawDecision: unknown,
) {
  const parsed = AdminReviewApplicationSchema.safeParse(rawDecision);
  if (!parsed.success) {
    throw new PartnerOnboardingError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid review decision.",
      400,
    );
  }

  const { action, reviewNote } = parsed.data;

  return prisma.$transaction(async (tx) => {
    const targetStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    const defaultNote =
      action === "APPROVE"
        ? "Approved by platform admin."
        : "Application rejected by platform admin.";

    const claimed = await tx.restaurantApplication.updateMany({
      where: { id: applicationId, status: "PENDING" },
      data: {
        status: targetStatus,
        reviewedById: adminUserId,
        reviewNote: reviewNote || defaultNote,
      },
    });

    if (claimed.count !== 1) {
      const existing = await tx.restaurantApplication.findUnique({
        where: { id: applicationId },
        select: { status: true },
      });
      if (!existing) {
        throw new PartnerOnboardingError(
          "APPLICATION_NOT_FOUND",
          "Restaurant application not found.",
          404,
        );
      }
      throw new PartnerOnboardingError(
        "APPLICATION_ALREADY_REVIEWED",
        `Application is already ${existing.status}.`,
        409,
      );
    }

    const app = await tx.restaurantApplication.findUniqueOrThrow({
      where: { id: applicationId },
    });

    if (action === "REJECT") {
      return app;
    }

    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    const restaurantId = `R_P_${suffix}`;
    const center = getCityCenter(app.city);

    const restaurant = await tx.restaurant.create({
      data: {
        id: restaurantId,
        name: app.restaurantName,
        city: app.city,
        cuisine: app.cuisine,
        description: app.description,
        lat: center.lat,
        lng: center.lng,
        rating: 4.5,
        openHours: app.openHours,
        isOpen: true,
        priceBand: 2,
        phone: app.phone,
        address: app.address,
        commissionBps: 1800,
        isDemo: false,
        isDemoTemplate: false,
      },
    });

    const menuItems = Array.isArray(app.initialMenuJson)
      ? (app.initialMenuJson as Array<z.infer<typeof InitialDishInputSchema>>)
      : [];

    if (menuItems.length > 0) {
      await tx.dish.createMany({
        data: menuItems.map((item, idx) => ({
          id: `D_P_${suffix}_${String(idx + 1).padStart(2, "0")}`,
          restaurantId: restaurant.id,
          name: item.name,
          category: item.category || "Mains",
          description: item.description || "",
          vegType: item.vegType,
          jainFriendly: item.vegType === "veg" ? Boolean(item.jainFriendly) : false,
          spiceLevel: item.spiceLevel ?? 2,
          allergens: item.allergens ?? [],
          price: item.price,
          prepMinutes: item.prepMinutes ?? 20,
          rating: 4.5,
          imageUrl: DEFAULT_DISH_IMAGE,
          fitnessTags: item.jainFriendly ? ["jain_friendly"] : [],
          isAvailable: true,
        })),
      });
    }

    await tx.restaurantMember.create({
      data: {
        userId: app.applicantUserId,
        restaurantId: restaurant.id,
        role: "OWNER",
        isActive: true,
      },
    });

    return tx.restaurantApplication.update({
      where: { id: app.id },
      data: {
        approvedRestaurantId: restaurant.id,
      },
    });
  }, { maxWait: 10000, timeout: 15000 });
}
