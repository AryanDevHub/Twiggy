"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  Search,
  Star,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { CartState, DishItem, RestaurantSummary } from "@/types/twiggy";
import { GenieWaiterInline } from "@/components/GenieWaiterLoader";

interface MenuModalProps {
  restaurant: RestaurantSummary | null;
  cart: CartState | null;
  busyDishId: string | null;
  onClose: () => void;
  onAddDish: (
    dishId: string,
    quantity?: number,
    selectedOptions?: Array<{ groupId: string; optionId: string }>,
  ) => Promise<void>;
  onSetDishQty?: (dishId: string, quantity: number) => Promise<void>;
}

export function MenuModal({
  restaurant,
  cart,
  busyDishId,
  onClose,
  onAddDish,
  onSetDishQty,
}: MenuModalProps) {
  const router = useRouter();
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [dishes, setDishes] = useState<DishItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "jain">("all");
  const [customizingDish, setCustomizingDish] = useState<DishItem | null>(null);
  const [selectedOpts, setSelectedOpts] = useState<Record<string, string[]>>({});
  const [activeTab, setActiveTab] = useState<"menu" | "reviews">("menu");
  const [reviewsData, setReviewsData] = useState<{
    summary: {
      totalReviews: number;
      averageRating: number;
      distribution: Record<number, number>;
    };
    reviews: Array<{
      id: string;
      rating: number;
      comment: string;
      ownerReply: string | null;
      repliedAt: string | null;
      createdAt: string;
      authorName: string;
    }>;
  } | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  useEffect(() => {
    if (!restaurant) {
      setDishes([]);
      setReviewsData(null);
      setActiveTab("menu");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMenuQuery("");
    setVegFilter("all");
    setActiveTab("menu");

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

    setReviewsLoading(true);
    fetch(`/api/reviews?restaurantId=${encodeURIComponent(restaurant.id)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (res.ok && !cancelled) {
          setReviewsData(await res.json());
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [restaurant]);

  useEffect(() => {
    if (!restaurant) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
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

                <div className="flex shrink-0 items-center gap-2">
                  {restaurant.isOpen && (
                    <button
                      type="button"
                      disabled={creatingGroup}
                      onClick={async () => {
                        setCreatingGroup(true);
                        try {
                          const res = await fetch("/api/group-orders", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ restaurantId: restaurant.id }),
                          });
                          const data = (await res.json()) as {
                            groupOrder?: { sharePath: string };
                            message?: string;
                          };
                          if (res.ok && data.groupOrder?.sharePath) {
                            onClose();
                            router.push(data.groupOrder.sharePath);
                          } else {
                            setError(data.message ?? "Could not start group order.");
                          }
                        } finally {
                          setCreatingGroup(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EA580C]/35 bg-[#FFF7ED] px-3 py-1.5 text-[11px] font-bold text-[#9A3412] hover:bg-[#FFEDD5] disabled:opacity-50"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {creatingGroup ? "Starting…" : "Group Order"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close menu"
                    className="rounded-full border border-[var(--border-hairline)] bg-[#FFFFFF] p-2 text-[#57534E] hover:text-[#1C1917]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Menu / Reviews Tabs & Filter */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg border border-[var(--border-hairline)] bg-[#FFFFFF] p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setActiveTab("menu")}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      activeTab === "menu"
                        ? "bg-[#1C1917] text-[#FAF8F5]"
                        : "text-[#57534E]"
                    }`}
                  >
                    Menu
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("reviews")}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      activeTab === "reviews"
                        ? "bg-[#1C1917] text-[#FAF8F5]"
                        : "text-[#57534E]"
                    }`}
                  >
                    Reviews ({reviewsData?.summary.totalReviews ?? 0})
                  </button>
                </div>
                {activeTab === "menu" && (
                  <>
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
                  </>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] px-5">
              {activeTab === "reviews" ? (
                <div className="space-y-4 py-5">
                  {reviewsLoading ? (
                    <div className="py-8 text-center text-xs text-[#78716C]">
                      Loading verified customer reviews…
                    </div>
                  ) : !reviewsData || reviewsData.summary.totalReviews === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[#FAF8F5] p-6 text-center text-xs text-[#78716C]">
                      No verified customer reviews yet. Order and mark your meal delivered to leave the first review.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 sm:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-medium text-[#78716C]">
                            Verified Average
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-[#1C1917]">
                            <Star className="h-5 w-5 fill-[#15803D] text-[#15803D]" />
                            {reviewsData.summary.averageRating.toFixed(1)}
                            <span className="text-xs font-normal text-[#78716C]">
                              ({reviewsData.summary.totalReviews} reviews)
                            </span>
                          </p>
                        </div>
                        <div className="space-y-1">
                          {[5, 4, 3, 2, 1].map((star) => {
                            const cnt = reviewsData.summary.distribution[star] ?? 0;
                            const pct =
                              reviewsData.summary.totalReviews > 0
                                ? Math.round((cnt / reviewsData.summary.totalReviews) * 100)
                                : 0;
                            return (
                              <div key={star} className="flex items-center gap-2 text-[11px]">
                                <span className="w-6 font-mono text-[#57534E]">{star}★</span>
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBE5DC]">
                                  <div
                                    className="h-full bg-[#EA580C]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-6 text-right font-mono text-[#78716C]">
                                  {cnt}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="space-y-3">
                        {reviewsData.reviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#1C1917]">
                                {rev.authorName}
                              </span>
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#15803D]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#15803D]">
                                <Star className="h-3 w-3 fill-current" />
                                {rev.rating}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-[#44403C]">{rev.comment}</p>
                            {rev.ownerReply && (
                              <div className="mt-2 rounded-lg border-l-2 border-[#EA580C] bg-[#FAF8F5] px-3 py-2 text-[11px] text-[#57534E]">
                                <span className="font-semibold text-[#1C1917]">
                                  Restaurant Reply:{" "}
                                </span>
                                {rev.ownerReply}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
              {loading && (
                <div className="py-6">
                  <GenieWaiterInline label="Genie Waiter is bringing the menu…" />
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
                              <button
                                type="button"
                                onClick={() =>
                                  onSetDishQty
                                    ? void onSetDishQty(dish.id, qty - 1)
                                    : void onAddDish(dish.id, -1)
                                }
                                aria-label={`Decrease quantity of ${dish.name}`}
                                className="flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#DCFCE7] active:scale-90"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[1ch] text-center tabular-nums">{qty}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetDishQty
                                    ? void onSetDishQty(dish.id, qty + 1)
                                    : void onAddDish(dish.id, 1)
                                }
                                aria-label={`Add one more ${dish.name}`}
                                className="flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#DCFCE7] active:scale-90"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyDishId === dish.id}
                              onClick={() => {
                                if (
                                  dish.customizationGroups &&
                                  dish.customizationGroups.length > 0
                                ) {
                                  const defaults: Record<string, string[]> = {};
                                  for (const g of dish.customizationGroups) {
                                    if (g.required) {
                                      const firstAvail = g.options.find(
                                        (o) => o.isAvailable,
                                      );
                                      if (firstAvail) {
                                        defaults[g.id] = [firstAvail.id];
                                      }
                                    }
                                  }
                                  setSelectedOpts(defaults);
                                  setCustomizingDish(dish);
                                } else {
                                  void onAddDish(dish.id, 1);
                                }
                              }}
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
                </>
              )}
            </div>

            {customizingDish && customizingDish.customizationGroups && (
              <div className="border-t border-[var(--border-hairline)] bg-[#FAF8F5] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#1C1917]">
                      Customize {customizingDish.name}
                    </p>
                    <p className="text-[11px] text-[#78716C]">
                      Base ₹{customizingDish.price} + selected add-ons
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomizingDish(null)}
                    className="rounded-lg px-2 py-1 text-xs text-[#57534E] hover:bg-[#EBE5DC]"
                  >
                    Cancel
                  </button>
                </div>
                <div className="max-h-48 space-y-3 overflow-y-auto pr-1">
                  {customizingDish.customizationGroups.map((group) => (
                    <div key={group.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1C1917]">
                          {group.name}
                        </span>
                        <span className="text-[#78716C]">
                          {group.required ? "Required" : "Optional"} · max{" "}
                          {group.maxSelect}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {group.options.map((opt) => {
                          const chosen = (selectedOpts[group.id] ?? []).includes(
                            opt.id,
                          );
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!opt.isAvailable}
                              onClick={() => {
                                setSelectedOpts((prev) => {
                                  const curr = prev[group.id] ?? [];
                                  if (group.maxSelect === 1) {
                                    return { ...prev, [group.id]: [opt.id] };
                                  }
                                  if (curr.includes(opt.id)) {
                                    return {
                                      ...prev,
                                      [group.id]: curr.filter((x) => x !== opt.id),
                                    };
                                  }
                                  if (curr.length >= group.maxSelect) {
                                    return prev;
                                  }
                                  return {
                                    ...prev,
                                    [group.id]: [...curr, opt.id],
                                  };
                                });
                              }}
                              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                                !opt.isAvailable
                                  ? "opacity-40 cursor-not-allowed border-[#E7E5E4]"
                                  : chosen
                                    ? "border-[#EA580C] bg-[#FFF7ED] font-semibold text-[#1C1917]"
                                    : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E]"
                              }`}
                            >
                              <span>{opt.name}</span>
                              <span className="font-mono text-[11px]">
                                +₹{Math.round(opt.pricePaise / 100)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={busyDishId === customizingDish.id}
                  onClick={async () => {
                    const flat: Array<{ groupId: string; optionId: string }> = [];
                    for (const [groupId, optIds] of Object.entries(selectedOpts)) {
                      for (const optionId of optIds) {
                        flat.push({ groupId, optionId });
                      }
                    }
                    const targetId = customizingDish.id;
                    setCustomizingDish(null);
                    await onAddDish(targetId, 1, flat);
                  }}
                  className="w-full rounded-xl bg-[#EA580C] py-2 text-xs font-bold text-white hover:bg-[#C2410C]"
                >
                  Add Customized Item
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
