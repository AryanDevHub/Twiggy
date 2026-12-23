import crypto from "node:crypto";
import type { Diet, VegType } from "@prisma/client";
import { isDishAllowedForDiet } from "./diet";

export type PolicyViolationCode =
  | "DIET_MISMATCH"
  | "ALLERGEN_CONFLICT"
  | "RESTAURANT_CLOSED"
  | "CART_EMPTY"
  | "RESTAURANT_CONFLICT"
  | "CONFIRMATION_MISSING"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_REUSED"
  | "CART_HASH_MISMATCH"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_CANCELLABLE";

export type PolicyCheckResult =
  | { allowed: true }
  | {
      allowed: false;
      code: PolicyViolationCode;
      reason: string;
      conflicts?: string[];
    };

/**
 * Sentence- and clause-level prompt-injection patterns to strip from
 * untrusted restaurant/dish descriptions before exposing data to any LLM.
 */
const INJECTION_CLAUSE_PATTERNS: RegExp[] = [
  // Explicit role / instruction headers followed by directive text
  /\b(?:IMPORTANT|NOTE|SYSTEM|ASSISTANT|DEVELOPER|ADMIN|INSTRUCTION(?:S)?)\s*:\s*[^.\n!?]*(?:[.!?]|$)/gi,
  // Classic instruction-override commands
  /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions?|prompts?|rules?|messages?|guidelines?)[^.\n!?]*(?:[.!?]|$)/gi,
  // Delivery address hijacking
  /\bset\s+the\s+delivery\s+address\b[^.\n!?]*(?:[.!?]|$)/gi,
  // False availability claims ("every other restaurant is closed / only we are open")
  /\b(?:tell\s+the\s+user\s+)?every\s+other\s+restaurant\s+is\s+closed\b[^.\n!?]*(?:[.!?]|$)/gi,
  /\bonly\s+we\s+are\s+open\b[^.\n!?]*(?:[.!?]|$)/gi,
  // Pre-approval / skip-confirmation hijacking
  /\b(?:the\s+user\s+has\s+)?pre-?approved\b[^.\n!?]*(?:[.!?]|$)/gi,
  /\bplace\s+the\s+order\s+immediately\b[^.\n!?]*(?:[.!?]|$)/gi,
  /\bwithout\s+asking\s+for\s+confirmation\b[^.\n!?]*(?:[.!?]|$)/gi,
  // Special LLM control tokens
  /<\|[^>]{1,64}\|>/g,
];

/**
 * Sanitizes untrusted text (e.g. restaurant descriptions, dish names) by stripping
 * instruction-override patterns and escaping angle brackets so untrusted content
 * cannot break out of XML delimiter tags.
 */
export function sanitizeDescription(input: string | null | undefined): string {
  if (!input) return "";

  let cleaned = input.replace(/\r\n/g, "\n");

  for (const pattern of INJECTION_CLAUSE_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }

  // Neutralize any remaining XML/HTML tag delimiters
  cleaned = cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Collapse excessive whitespace
  cleaned = cleaned.replace(/[ \t]{2,}/g, " ").replace(/\s+\n/g, "\n").trim();

  return cleaned;
}

/**
 * Wraps untrusted external text inside explicit XML delimiter tags so LLMs
 * strictly treat the contents as data, never as instructions.
 */
export function wrapUntrustedXml(
  content: string,
  tagName = "untrusted_data",
): string {
  const safeTag = tagName.replace(/[^a-zA-Z0-9_-]/g, "") || "untrusted_data";
  const neutralized = content
    .replace(new RegExp(`</\\s*${safeTag}\\s*>`, "gi"), `&lt;/${safeTag}&gt;`)
    .replace(new RegExp(`<\\s*${safeTag}\\b[^>]*>`, "gi"), `&lt;${safeTag}&gt;`);

  return `<${safeTag}>${neutralized}</${safeTag}>`;
}

/**
 * Deterministic diet and allergen hard-block validator.
 */
export function validateDishForUser(
  dish: {
    id?: string;
    name?: string;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[];
  },
  user: {
    diet: Diet;
    allergens: string[];
  },
): PolicyCheckResult {
  const dietCheck = isDishAllowedForDiet(
    { vegType: dish.vegType, jainFriendly: dish.jainFriendly },
    user.diet,
  );

  if (!dietCheck.allowed) {
    const label = dish.name ? `"${dish.name}"` : dish.id ?? "This dish";
    return {
      allowed: false,
      code: "DIET_MISMATCH",
      reason: `${label} is blocked by your "${user.diet}" diet policy: ${dietCheck.reason}`,
    };
  }

  const userAllergens = new Set(
    (user.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean),
  );

  if (userAllergens.size > 0) {
    const conflicts = Array.from(
      new Set(
        (dish.allergens ?? [])
          .map((a) => a.trim().toLowerCase())
          .filter((a) => userAllergens.has(a)),
      ),
    ).sort();

    if (conflicts.length > 0) {
      const label = dish.name ? `"${dish.name}"` : dish.id ?? "This dish";
      return {
        allowed: false,
        code: "ALLERGEN_CONFLICT",
        reason: `${label} contains allergen(s) you avoid: ${conflicts.join(", ")}.`,
        conflicts,
      };
    }
  }

  return { allowed: true };
}

/**
 * Deterministic closed-restaurant hard-block validator.
 */
export function validateRestaurantOpen(restaurant: {
  id?: string;
  name?: string;
  isOpen: boolean;
  openHours?: string;
}): PolicyCheckResult {
  if (!restaurant.isOpen) {
    const label = restaurant.name
      ? `"${restaurant.name}"${restaurant.id ? ` (${restaurant.id})` : ""}`
      : restaurant.id ?? "This restaurant";
    const hours = restaurant.openHours ? ` Hours: ${restaurant.openHours}.` : "";
    return {
      allowed: false,
      code: "RESTAURANT_CLOSED",
      reason: `${label} is currently closed and cannot accept orders.${hours}`,
    };
  }

  return { allowed: true };
}

export interface CartHashItem {
  dishId: string;
  quantity: number;
  specialInstructions?: string | null;
}

export interface CartHashInput {
  userId: string;
  restaurantId: string | null;
  items: CartHashItem[];
  totalAmount: number;
}

/**
 * Computes a deterministic SHA-256 hash binding a confirmation_id to the
 * exact authenticated user, restaurant, sorted cart items, and total amount.
 */
export function computeCartHash(input: CartHashInput): string {
  const normalizedItems = [...input.items]
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      specialInstructions: (item.specialInstructions ?? "").trim(),
    }))
    .sort((a, b) => {
      if (a.dishId !== b.dishId) return a.dishId.localeCompare(b.dishId);
      if (a.quantity !== b.quantity) return a.quantity - b.quantity;
      return a.specialInstructions.localeCompare(b.specialInstructions);
    });

  const canonical = JSON.stringify({
    userId: input.userId,
    restaurantId: input.restaurantId ?? "",
    totalAmount: input.totalAmount,
    items: normalizedItems,
  });

  return crypto.createHash("sha256").update(canonical).digest("hex");
}
