"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  Search,
  Star,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { CartState, DishItem, RestaurantSummary } from "@/types/twiggy";

interface MenuModalProps {
  restaurant: RestaurantSummary | null;
  cart: CartState | null;
  busyDishId: string | null;
  onClose: () => void;
  onAddDish: (dishId: string, quantity?: number) => Promise<void>;
}

export function MenuModal({
  restaurant,
  cart,
  busyDishId,
  onClose,
  onAddDish,
}: MenuModalProps) {
  const [dishes, setDishes] = useState<DishItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "jain">("all");

  useEffect(() => {
    if (!restaurant) {
      setDishes([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMenuQuery("");
    setVegFilter("all");

    fetch(
      `/api/commerce/menu?restaurantId=${encodeURIComponent(restaurant.id)}&includeUnsafe=true`,
      { cache: "no-store" },
    )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Could not load menu (HTTP ${res.status})`);
        }
        const data = (await res.json()) as { dishes?: DishItem[] };
        if (!cancelled) setDishes(data.dishes ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load menu");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [restaurant]);

  const qtyByDishId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.dishId, item.quantity);
    }
    return map;
  }, [cart]);

  const filtered = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    return dishes.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q)) return false;
      if (vegFilter === "veg" && d.vegType !== "veg") return false;
      if (vegFilter === "jain" && (!d.jainFriendly || d.vegType !== "veg")) {
        return false;
      }
      return true;
    });
  }, [dishes, menuQuery, vegFilter]);

  return (
    <AnimatePresence>
      {restaurant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${restaurant.name} menu`}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1C1917]/50 backdrop-blur-sm"
          />

          {/* Modal Sheet */}
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex h-full w-full max-w-3xl flex-col overflow-hidden bg-[#FFFFFF] sm:h-auto sm:max-h-[86vh] sm:rounded-2xl sm:border sm:border-[var(--border-hairline)] sm:shadow-2xl"
          >
            {/* Header */}
            <div className="border-b border-[var(--border-hairline)] bg-[#FAF8F5] px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#1C1917]">
                      {restaurant.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#15803D] px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#FFFFFF]">
                      <Star className="h-3 w-3 fill-current" />
                      {restaurant.rating.toFixed(1)}
                    </span>
                    {!restaurant.isOpen && (
                      <span className="rounded-md bg-[#B91C1C]/10 px-2 py-0.5 text-xs font-semibold text-[#B91C1C]">
                        Closed · Opens {restaurant.openHours}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#57534E]">
                    {restaurant.cuisine} · {restaurant.city} · ETA{" "}
                    <span className="font-mono tabular-nums">
                      {restaurant.estimatedEtaMinutes ?? "–"} min
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {restaurant.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close menu"
                  className="rounded-full border border-[var(--border-hairline)] bg-[#FFFFFF] p-2 text-[#57534E] hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Menu Search & Diet Filter */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div className="flex flex-1 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[#FFFFFF] px-3 py-1.5">
                  <Search className="h-3.5 w-3.5 text-[#78716C]" />
                  <input
                    value={menuQuery}
                    onChange={(e) => setMenuQuery(e.target.value)}
                    placeholder="Filter menu items…"
                    className="w-full bg-transparent text-xs text-[#1C1917] outline-none placeholder:text-[#78716C]"
                  />
                </div>
                {(["all", "veg", "jain"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVegFilter(f)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                      vegFilter === f
                        ? "bg-[#1C1917] text-[#FAF8F5]"
                        : "border border-[var(--border-hairline)] bg-[#FFFFFF] text-[#57534E]"
                    }`}
                  >
                    {f === "all" ? "All items" : f === "veg" ? "Pure Veg" : "Jain"}
                  </button>
                ))}
              </div>
            </div>

            {/* Dish List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] px-5">
              {loading && (
                <div className="space-y-4 py-8">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="flex animate-pulse items-center justify-between gap-4"
                    >
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-48 rounded bg-[#F3EFE9]" />
                        <div className="h-3 w-32 rounded bg-[#F3EFE9]" />
                      </div>
                      <div className="h-20 w-24 rounded-xl bg-[#F3EFE9]" />
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div className="py-10 text-center text-sm text-[#B91C1C]">
                  {error}
                </div>
              )}

              {!loading && !error && filtered.length === 0 && (
                <div className="py-14 text-center text-sm text-[#78716C]">
                  No dishes match your filter.
                </div>
              )}

              {!loading &&
                !error &&
                filtered.map((dish) => {
                  const qty = qtyByDishId.get(dish.id) ?? 0;
                  const unsafe = dish.safeForUser === false;
                  const vegBorder =
                    dish.vegType === "nonveg"
                      ? "border-[#B91C1C]"
                      : dish.vegType === "egg"
                        ? "border-[#D97706]"
                        : "border-[#15803D]";
                  const vegDot =
                    dish.vegType === "nonveg"
                      ? "bg-[#B91C1C]"
                      : dish.vegType === "egg"
                        ? "bg-[#D97706]"
                        : "bg-[#15803D]";

                  return (
                    <div
                      key={dish.id}
                      className="flex items-start justify-between gap-4 py-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border ${vegBorder}`}
                            title={dish.vegType}
                          >
                            <span className={`h-2 w-2 rounded-full ${vegDot}`} />
                          </span>
                          <h3 className="text-sm font-semibold text-[#1C1917]">
                            {dish.name}
                          </h3>
                          {dish.jainFriendly && (
                            <span className="rounded bg-[#15803D]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                              Jain
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-[#57534E]">
                          <span className="font-semibold text-[#1C1917]">
                            ₹{dish.price}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px]">
                            <Clock className="h-3 w-3 text-[#78716C]" />
                            {dish.prepMinutes}m prep
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-[#15803D]">
                            <Star className="h-3 w-3 fill-current" />
                            {dish.rating.toFixed(1)}
                          </span>
                        </div>

                        {(dish.fitnessTags.length > 0 ||
                          dish.allergens.length > 0) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {dish.fitnessTags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-[#F3EFE9] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[#57534E]"
                              >
                                {tag.replace("_", " ")}
                              </span>
                            ))}
                            {dish.allergens.map((alg) => (
                              <span
                                key={alg}
                                className="rounded bg-[#B91C1C]/10 px-1.5 py-0.5 text-[10px] font-medium capitalize text-[#B91C1C]"
                              >
                                {alg.replace("_", " ")}
                              </span>
                            ))}
                          </div>
                        )}

                        {unsafe && dish.safetyWarning && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {dish.safetyWarning.reason}
                          </p>
                        )}
                      </div>

                      {/* Photo + Add Button */}
                      <div className="relative flex w-28 shrink-0 flex-col items-center">
                        <div className="h-20 w-28 overflow-hidden rounded-xl bg-[#F3EFE9]">
                          {dish.imageUrl ? (
                            <img
                              src={dish.imageUrl}
                              alt={dish.name}
                              className={`h-full w-full object-cover ${unsafe || !restaurant.isOpen ? "opacity-55 grayscale" : ""}`}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#78716C]">
                              <UtensilsCrossed className="h-5 w-5" />
                            </div>
                          )}
                        </div>

                        <div className="-mt-3.5">
                          {qty > 0 ? (
                            <div className="flex items-center gap-2 rounded-lg border border-[#15803D] bg-[#FFFFFF] px-2 py-1 font-mono text-xs font-bold text-[#15803D] shadow-sm">
                              <Minus className="h-3 w-3 opacity-40" />
                              <span className="tabular-nums">{qty}</span>
                              <button
                                type="button"
                                disabled={busyDishId === dish.id}
                                onClick={() => void onAddDish(dish.id, 1)}
                                aria-label={`Add one more ${dish.name}`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyDishId === dish.id}
                              onClick={() => void onAddDish(dish.id, 1)}
                              className={`rounded-lg border px-4 py-1 text-xs font-bold uppercase tracking-wide shadow-sm transition-colors active:scale-[0.96] ${
                                unsafe || !restaurant.isOpen
                                  ? "border-[#B91C1C]/30 bg-[#FFFFFF] text-[#B91C1C] hover:bg-[#B91C1C]/5"
                                  : "border-[#15803D]/40 bg-[#FFFFFF] text-[#15803D] hover:bg-[#15803D] hover:text-[#FFFFFF]"
                              }`}
                            >
                              {busyDishId === dish.id ? "…" : "ADD"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
