import type { Prisma } from "@prisma/client";

/**
 * Single authoritative visibility policy for customer-facing restaurant & dish
 * discovery across search, menus, contextual recommendations, meal optimizer,
 * daily planner, comparisons, and group orders.
 *
 * Excludes demo sandboxes, immutable templates, suspended kitchens, and
 * staging test fixtures without modifying or deleting staging database rows.
 */
export const PUBLIC_CATALOG_RESTAURANT_WHERE: Prisma.RestaurantWhereInput = {
  isDemo: false,
  isDemoTemplate: false,
  isSuspended: false,
  NOT: {
    name: {
      startsWith: "Staging ",
      mode: "insensitive",
    },
  },
};

export function isPublicCatalogRestaurant(r: {
  name?: string | null;
  isDemo?: boolean | null;
  isDemoTemplate?: boolean | null;
  isSuspended?: boolean | null;
}): boolean {
  if (!r) return false;
  if (r.isDemo || r.isDemoTemplate || r.isSuspended) return false;
  const name = (r.name ?? "").trim().toLowerCase();
  if (name.startsWith("staging ")) return false;
  return true;
}
