import type { DishCustomizationGroup } from "@/lib/dish-variants";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";
export type FitnessGoal = "high_protein" | "calorie_deficit" | "balanced";
export type OrderStatus =
  | "PLACED"
  | "CONFIRMED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export const ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export interface UserProfile {
  id: string;
  name: string;
  email: string | null;
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  lat: number;
  lng: number;
  fitnessGoal: FitnessGoal | null;
  isGuest?: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  travelMinutes?: number;
  estimatedEtaMinutes?: number;
  avgPrepMinutes?: number;
  compatibleDishCount?: number;
  minDishPrice?: number;
}

export interface DishItem {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  estimatedEtaMinutes?: number;
  rating: number;
  imageUrl: string;
  fitnessTags: string[];
  customizationGroups?: DishCustomizationGroup[] | null;
  safeForUser?: boolean;
  safetyWarning?: {
    code: string;
    reason: string;
    conflicts: string[];
  } | null;
}

export interface CartItemView {
  dishId: string;
  restaurantId?: string;
  restaurantName?: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
  imageUrl: string;
  specialInstructions: string;
}

export interface CartRestaurantGroup {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  isOpen: boolean;
  openHours: string;
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  estimatedEtaMinutes: number;
  items: CartItemView[];
}

export interface CartState {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
  } | null;
  restaurants?: CartRestaurantGroup[];
  isMultiRestaurant?: boolean;
  items: CartItemView[];
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  estimatedEtaMinutes: number | null;
  budget: {
    userBudget: number;
    withinBudget: boolean;
    delta: number;
  };
}

export interface PreviewState {
  confirmation_id: string;
  cart_hash: string;
  expires_at: string;
  ttl_seconds: number;
  requiresExplicitBudgetApproval: boolean;
  warnings: string[];
  summary: {
    restaurant: NonNullable<CartState["restaurant"]>;
    restaurants?: CartRestaurantGroup[];
    isMultiRestaurant?: boolean;
    deliveryAddress: string;
    items: CartItemView[];
    subtotal: number;
    taxAmount: number;
    deliveryFee: number;
    totalAmount: number;
    estimatedEtaMinutes: number | null;
    budget: CartState["budget"];
  };
}

export interface OrderRecord {
  order_id: string;
  status: OrderStatus;
  restaurant: {
    id: string;
    name: string;
  };
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  remainingEtaMinutes: number;
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    specialInstructions?: string;
  }>;
  createdAt: string;
  updatedAt?: string;
}

export interface TraceEntry {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "ok" | "blocked" | "sanitized" | "error";
  code?: string;
  summary: string;
  latencyMs?: number;
  timestamp: string;
}
