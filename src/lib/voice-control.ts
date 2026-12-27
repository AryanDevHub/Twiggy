export type VoiceUiAction =
  | { type: "NAVIGATE"; route: string; tab?: string; label: string }
  | { type: "SWITCH_PARTNER_TAB"; tab: string; label: string }
  | {
      type: "ANALYTICS_CONTROL";
      period?: "today" | "7d" | "30d" | "90d";
      chartFocus?: "revenue_line" | "orders_donut" | "top_dishes" | "peak_hours" | "table";
      exportCsv?: boolean;
    }
  | {
      type: "CUSTOMER_FILTERS";
      query?: string;
      vegOnly?: boolean;
      openOnly?: boolean;
    }
  | { type: "OPEN_CART" }
  | { type: "OPEN_ORDERS" }
  | { type: "REFRESH_PARTNER" }
  | { type: "REFRESH_PROFILE" };

export const VOICE_CONTROL_EVENT = "twiggy:voice-control";

export interface SemanticNavTarget {
  id: string;
  route: string;
  tab?: string;
  label: string;
  scope: "customer" | "partner" | "shared";
  aliases: string[];
}

export const VOICE_NAV_REGISTRY: SemanticNavTarget[] = [
  { id: "home", route: "/", label: "Storefront Home", scope: "customer", aliases: ["home", "storefront", "marketplace", "restaurants"] },
  { id: "grocery", route: "/grocery", label: "Genie Grocery", scope: "customer", aliases: ["grocery", "groceries", "pantry"] },
  { id: "checkout", route: "/checkout", label: "Checkout", scope: "customer", aliases: ["checkout", "payment", "pay"] },
  { id: "profile", route: "/profile", label: "Taste DNA & Profile", scope: "customer", aliases: ["profile", "taste dna", "preferences", "allergies"] },
  { id: "cart", route: "/", tab: "cart", label: "Cart", scope: "customer", aliases: ["cart", "bag", "basket"] },
  { id: "customer_orders", route: "/", tab: "orders", label: "Order History", scope: "customer", aliases: ["order history", "my orders", "track orders"] },
  { id: "partner_overview", route: "/partner", tab: "overview", label: "Partner Overview", scope: "partner", aliases: ["dashboard", "overview", "partner home"] },
  { id: "partner_orders", route: "/partner", tab: "orders", label: "Partner Orders", scope: "partner", aliases: ["orders", "kitchen orders", "order queue"] },
  { id: "partner_menu", route: "/partner", tab: "menu", label: "Menu Management", scope: "partner", aliases: ["menu", "menu management", "dishes"] },
  { id: "partner_analytics", route: "/partner", tab: "analytics", label: "Kitchen Analytics", scope: "partner", aliases: ["analytics", "reports", "insights", "charts"] },
  { id: "partner_reviews", route: "/partner", tab: "reviews", label: "Customer Reviews", scope: "partner", aliases: ["reviews", "feedback", "ratings"] },
  { id: "partner_earnings", route: "/partner", tab: "earnings", label: "Earnings & Settlements", scope: "partner", aliases: ["earnings", "settlements", "payouts", "withdraw"] },
  { id: "partner_profile", route: "/partner", tab: "profile", label: "Restaurant Profile", scope: "partner", aliases: ["restaurant profile", "hours", "kitchen profile"] },
  { id: "partner_settings", route: "/partner", tab: "settings", label: "Console Settings", scope: "partner", aliases: ["settings", "preferences", "configuration"] },
];

export type VoiceActionSafetyCategory = "A_READ_ONLY" | "B_REVERSIBLE" | "C_CONSEQUENTIAL";

const ACTION_SAFETY_MAP: Record<string, VoiceActionSafetyCategory> = {
  navigate_app: "A_READ_ONLY",
  get_partner_analytics: "A_READ_ONLY",
  get_partner_orders: "A_READ_ONLY",
  search_restaurants: "A_READ_ONLY",
  get_menu: "A_READ_ONLY",
  view_cart: "A_READ_ONLY",
  track_order: "A_READ_ONLY",
  apply_customer_filters: "B_REVERSIBLE",
  control_analytics_view: "B_REVERSIBLE",
  add_to_cart: "B_REVERSIBLE",
  partner_toggle_dish_availability: "B_REVERSIBLE",
  place_order: "C_CONSEQUENTIAL",
  cancel_order: "C_CONSEQUENTIAL",
  partner_order_action: "C_CONSEQUENTIAL",
  place_grocery_order: "C_CONSEQUENTIAL",
};

export function classifyVoiceActionSafety(toolName: string): VoiceActionSafetyCategory {
  return ACTION_SAFETY_MAP[toolName] ?? "C_CONSEQUENTIAL";
}

export function resolveSemanticNavTarget(
  targetIdOrPhrase: string,
  isPartner: boolean,
): SemanticNavTarget | null {
  const norm = targetIdOrPhrase.trim().toLowerCase();
  const byId = VOICE_NAV_REGISTRY.find((t) => t.id === norm);
  if (byId && (byId.scope !== "partner" || isPartner)) {
    return byId;
  }

  const candidates = VOICE_NAV_REGISTRY.filter(
    (t) => t.scope !== "partner" || isPartner,
  );
  // Prefer partner targets when isPartner is true and both match (e.g. "orders")
  const ordered = isPartner
    ? [...candidates].sort((a, b) => (a.scope === "partner" ? -1 : b.scope === "partner" ? 1 : 0))
    : candidates;

  return (
    ordered.find((t) => t.aliases.some((alias) => norm === alias || norm.includes(alias))) ??
    null
  );
}

export function resolveOrderReference<T extends { id: string; status: string }>(
  orders: T[],
  reference: string,
  lastSelectedOrderId?: string | null,
):
  | { resolved: true; order: T }
  | { resolved: false; ambiguous: boolean; message: string; candidates: string[] } {
  const norm = reference.trim().toLowerCase();
  if (orders.length === 0) {
    return {
      resolved: false,
      ambiguous: false,
      message: "There are no orders available in this view.",
      candidates: [],
    };
  }

  // Direct ID match (full or suffix)
  const direct = orders.find(
    (o) =>
      o.id.toLowerCase() === norm ||
      o.id.toLowerCase().endsWith(norm),
  );
  if (direct) return { resolved: true, order: direct };

  // Ordinal match ("first", "second", "third", "last")
  const ordinals: Array<[RegExp, number]> = [
    [/\b(first|1st)\b/, 0],
    [/\b(second|2nd)\b/, 1],
    [/\b(third|3rd)\b/, 2],
    [/\b(fourth|4th)\b/, 3],
  ];
  for (const [rx, idx] of ordinals) {
    if (rx.test(norm)) {
      if (orders[idx]) return { resolved: true, order: orders[idx] };
      return {
        resolved: false,
        ambiguous: false,
        message: `Only ${orders.length} order(s) found; cannot select item #${idx + 1}.`,
        candidates: orders.slice(0, 4).map((o) => o.id),
      };
    }
  }

  // Pronoun match ("it", "that one", "this order")
  if (/\b(it|that|this|that one|this one)\b/.test(norm)) {
    if (lastSelectedOrderId) {
      const remembered = orders.find((o) => o.id === lastSelectedOrderId);
      if (remembered) return { resolved: true, order: remembered };
    }
    if (orders.length === 1) {
      return { resolved: true, order: orders[0] };
    }
    return {
      resolved: false,
      ambiguous: true,
      message: `Which order did you mean? Please specify the order ID (e.g. ${orders.slice(0, 3).map((o) => o.id).join(", ")}).`,
      candidates: orders.slice(0, 4).map((o) => o.id),
    };
  }

  return {
    resolved: false,
    ambiguous: true,
    message: `Could not uniquely match "${reference}". Available orders: ${orders.slice(0, 4).map((o) => o.id).join(", ")}.`,
    candidates: orders.slice(0, 4).map((o) => o.id),
  };
}

export function dispatchVoiceUiAction(action: VoiceUiAction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(VOICE_CONTROL_EVENT, { detail: action }));
}
