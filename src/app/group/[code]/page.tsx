"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Minus,
  Navigation,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { GenieWaiterInline } from "@/components/GenieWaiterLoader";

interface GroupParticipant {
  participantId: string;
  userId: string;
  displayName: string;
  diet: string;
  allergens: string[];
  isHost: boolean;
  subtotalInr: number;
  taxesInr?: number;
  deliveryShareInr?: number;
  totalShareInr?: number;
  itemCount: number;
}

interface GroupItem {
  id: string;
  userId: string;
  canEdit: boolean;
  participantName: string;
  restaurantId?: string;
  restaurantName?: string;
  dishId: string;
  dishName: string;
  price: number;
  vegType: string;
  quantity: number;
  lineTotalInr: number;
  specialInstructions: string | null;
}

interface GroupRestaurantBucket {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  isOpen: boolean;
  subtotalInr: number;
  taxesInr: number;
  deliveryFeeInr: number;
  totalInr: number;
  itemCount: number;
  items: GroupItem[];
}

interface GroupOrderDTO {
  id: string;
  code: string;
  sharePath: string;
  isHost: boolean;
  status: string;
  placedOrderId: string | null;
  expiresAt: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
  } | null;
  restaurants?: GroupRestaurantBucket[];
  isMultiRestaurant?: boolean;
  participants: GroupParticipant[];
  items: GroupItem[];
  subtotalInr: number;
  taxesInr: number;
  deliveryFeeInr: number;
  grandTotalInr: number;
}

interface BrowseRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  estimatedEtaMinutes?: number;
  isOpen: boolean;
  minDishPrice?: number;
}

interface MenuDish {
  id: string;
  restaurantId: string;
  name: string;
  price: number;
  vegType: string;
  allergens: string[];
  isAvailable?: boolean;
  safeForUser?: boolean;
  safetyWarning?: { reason: string } | null;
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code ?? "").toUpperCase();

  const [group, setGroup] = useState<GroupOrderDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);
  const [placedOrderIds, setPlacedOrderIds] = useState<string[]>([]);

  // Open multi-restaurant browser inside the group room
  const [searchQuery, setSearchQuery] = useState("");
  const [restaurants, setRestaurants] = useState<BrowseRestaurant[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(false);
  const [selectedRest, setSelectedRest] = useState<BrowseRestaurant | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [dishQuery, setDishQuery] = useState("");

  const loadGroup = useCallback(async () => {
    if (!code) return;
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setError(
          "Please sign in or enter Guest Demo on /login first to join this group order.",
        );
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        groupOrder?: GroupOrderDTO;
        message?: string;
      };
      if (!res.ok || !data.groupOrder) {
        setError(data.message ?? "Unable to load group order.");
        setLoading(false);
        return;
      }
      setGroup(data.groupOrder);
      setError(null);
    } catch {
      setError("Network error while loading group order.");
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void loadGroup();
    const id = window.setInterval(() => {
      void loadGroup();
    }, 3500);
    return () => window.clearInterval(id);
  }, [loadGroup]);

  // Load open restaurants across the city so everyone can pick freely
  const loadRestaurants = useCallback(async (q: string) => {
    setLoadingRestaurants(true);
    try {
      const qs = new URLSearchParams({ openOnly: "true", limit: "30" });
      if (q.trim()) qs.set("query", q.trim());
      const res = await fetch(`/api/commerce/search?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { restaurants?: BrowseRestaurant[] };
        setRestaurants(data.restaurants ?? []);
      }
    } finally {
      setLoadingRestaurants(false);
    }
  }, []);

  useEffect(() => {
    if (!group || group.status !== "OPEN") return;
    const t = window.setTimeout(() => void loadRestaurants(searchQuery), 220);
    return () => window.clearTimeout(t);
  }, [group?.status, searchQuery, loadRestaurants]);

  const openRestaurantMenu = useCallback(async (rest: BrowseRestaurant) => {
    setSelectedRest(rest);
    setDishQuery("");
    setLoadingMenu(true);
    try {
      const res = await fetch(
        `/api/commerce/menu?restaurantId=${encodeURIComponent(rest.id)}&includeUnsafe=true`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const d = (await res.json()) as { dishes?: MenuDish[] };
        setMenu((d.dishes ?? []).filter((x) => x.isAvailable !== false));
      }
    } finally {
      setLoadingMenu(false);
    }
  }, []);

  const copyShareLink = async () => {
    if (!group) return;
    const url = `${window.location.origin}${group.sharePath}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const addItem = async (dishId: string) => {
    setBusyId(dishId);
    setError(null);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/group-orders/${encodeURIComponent(code)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dishId, quantity: 1 }),
        },
      );
      const data = (await res.json()) as {
        groupOrder?: GroupOrderDTO;
        message?: string;
      };
      if (!res.ok) {
        setError(data.message ?? "Could not add item.");
      } else if (data.groupOrder) {
        setGroup(data.groupOrder);
        setPreviewConfId(null);
        setActionMsg("Added to shared group cart!");
        window.setTimeout(() => setActionMsg(null), 1800);
      }
    } finally {
      setBusyId(null);
    }
  };

  const updateItem = async (itemId: string, quantity: number) => {
    setBusyId(itemId);
    setError(null);
    try {
      const res = await fetch(
        `/api/group-orders/${encodeURIComponent(code)}/items`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId, quantity }),
        },
      );
      const data = (await res.json()) as {
        groupOrder?: GroupOrderDTO;
        message?: string;
      };
      if (!res.ok) {
        setError(data.message ?? "Could not update item.");
      } else if (data.groupOrder) {
        setGroup(data.groupOrder);
        setPreviewConfId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const runPreview = async () => {
    setBusyId("preview");
    setError(null);
    try {
      const res = await fetch(
        `/api/group-orders/${encodeURIComponent(code)}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "preview" }),
        },
      );
      const data = (await res.json()) as {
        preview?: { confirmationId: string };
        message?: string;
      };
      if (!res.ok || !data.preview?.confirmationId) {
        setError(data.message ?? "Could not preview group order.");
      } else {
        setPreviewConfId(data.preview.confirmationId);
      }
    } finally {
      setBusyId(null);
    }
  };

  const placeOrder = async () => {
    if (!previewConfId) return;
    setBusyId("place");
    setError(null);
    try {
      const res = await fetch(
        `/api/group-orders/${encodeURIComponent(code)}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "place", confirmationId: previewConfId }),
        },
      );
      const data = (await res.json()) as {
        order?: { id: string };
        orders?: Array<{ id: string }>;
        message?: string;
      };
      if (!res.ok) {
        setError(data.message ?? "Could not place group order.");
      } else {
        setPreviewConfId(null);
        const ids = Array.isArray(data.orders)
          ? data.orders.map((o) => o.id)
          : data.order?.id
            ? [data.order.id]
            : [];
        setPlacedOrderIds(ids);
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredMenu = useMemo(() => {
    const q = dishQuery.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter((d) => d.name.toLowerCase().includes(q));
  }, [menu, dishQuery]);

  // Quick lookup of the current viewer's editable item for each dish (for instant -/+ stepper)
  const myEditableItemByDish = useMemo(() => {
    const map = new Map<string, GroupItem>();
    for (const item of group?.items ?? []) {
      if (item.canEdit && !map.has(item.dishId)) {
        map.set(item.dishId, item);
      }
    }
    return map;
  }, [group?.items]);

  const restaurantBuckets = useMemo<GroupRestaurantBucket[]>(() => {
    if (!group) return [];
    if (group.restaurants && group.restaurants.length > 0) {
      return group.restaurants;
    }
    if (group.items.length === 0) return [];
    return [
      {
        id: group.restaurant?.id ?? "default",
        name: group.restaurant?.name ?? "Restaurant",
        city: group.restaurant?.city ?? "",
        cuisine: group.restaurant?.cuisine ?? "",
        isOpen: group.restaurant?.isOpen ?? true,
        subtotalInr: group.subtotalInr,
        taxesInr: group.taxesInr,
        deliveryFeeInr: group.deliveryFeeInr,
        totalInr: group.grandTotalInr,
        itemCount: group.items.reduce((s, i) => s + i.quantity, 0),
        items: group.items,
      },
    ];
  }, [group]);

  const expiresInLabel = useMemo(() => {
    if (!group) return "";
    const mins = Math.max(
      0,
      Math.round((new Date(group.expiresAt).getTime() - Date.now()) / 60000),
    );
    if (mins >= 60) {
      return `${Math.floor(mins / 60)}h ${mins % 60}m left`;
    }
    return `${mins}m left`;
  }, [group]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-white to-[#FFFBF7] px-6">
        <div className="w-full max-w-[440px]">
          <GenieWaiterInline label="Opening your shared group room..." />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-6 text-[#1C1917] sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Room Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-white p-5 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#EA580C]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-0.5">
                <Users className="h-3.5 w-3.5" />
                GROUP ORDER · {code}
              </span>
              {group && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-[#57534E]">
                  <Clock className="h-3 w-3" />
                  {expiresInLabel}
                </span>
              )}
              {group?.isHost && (
                <span className="rounded-full bg-[#1C1917] px-2.5 py-0.5 text-[10px] text-white">
                  You are Host
                </span>
              )}
            </div>
            <h1 className="mt-1.5 font-serif text-2xl font-bold tracking-tight">
              Pick Any Restaurant, Any Dish
            </h1>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Share this link with friends — everyone orders their own choice with
              personal diet &amp; allergen checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {group && (
              <button
                type="button"
                onClick={() => void copyShareLink()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#C2410C]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Link Copied!" : "Copy Invite Link"}
              </button>
            )}
            <Link
              href="/"
              className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-4 py-2.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#1C1917]"
            >
              Storefront
            </Link>
          </div>
        </header>

        {error && (
          <div className="rounded-2xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
            {error}{" "}
            {error.includes("/login") && (
              <Link href="/login" className="font-bold underline">
                Go to Login
              </Link>
            )}
          </div>
        )}

        {actionMsg && (
          <div className="rounded-xl border border-[#15803D]/25 bg-[#F0FDF4] px-4 py-2 text-xs font-semibold text-[#15803D]">
            ✓ {actionMsg}
          </div>
        )}

        {group && group.status === "PLACED" && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#15803D]/30 bg-[#F0FDF4] p-5 text-sm text-[#166534]">
            <div>
              <p className="font-bold">
                Group Order Placed!
                {placedOrderIds.length > 1
                  ? ` (${placedOrderIds.length} separate kitchen orders created)`
                  : ""}
              </p>
              <p className="mt-1 font-mono text-xs">
                Order ID(s):{" "}
                {placedOrderIds.length > 0
                  ? placedOrderIds.join(", ")
                  : group.placedOrderId}
              </p>
            </div>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#166534]"
            >
              <Navigation className="h-3.5 w-3.5" />
              Track Live on Map →
            </Link>
          </div>
        )}

        {group && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Left 2 Columns: Free Restaurant & Menu Browser */}
            <section className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-white p-5 lg:col-span-2">
              {group.status !== "OPEN" ? (
                <div className="py-10 text-center text-sm text-[#78716C]">
                  This group room is now closed ({group.status}).
                </div>
              ) : !selectedRest ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 font-serif text-lg font-bold">
                        <Store className="h-4 w-4 text-[#EA580C]" />
                        Choose Any Open Restaurant
                      </h2>
                      <p className="text-[11px] text-[#78716C]">
                        Pick dishes from 1 or more kitchens — ₹30 delivery per unique
                        restaurant, split fairly.
                      </p>
                    </div>
                    <div className="flex w-full items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 sm:w-64">
                      <Search className="h-3.5 w-3.5 text-[#78716C]" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search restaurant, cuisine, dish…"
                        className="w-full bg-transparent text-xs outline-none"
                      />
                    </div>
                  </div>

                  {loadingRestaurants ? (
                    <GenieWaiterInline label="Finding open kitchens for your group..." />
                  ) : restaurants.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#78716C]">
                      No matching open restaurants found right now.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {restaurants.map((rest) => {
                        const inRoomCount = restaurantBuckets
                          .find((b) => b.id === rest.id)?.itemCount ?? 0;
                        return (
                          <button
                            key={rest.id}
                            type="button"
                            onClick={() => void openRestaurantMenu(rest)}
                            className={`flex flex-col items-start justify-between rounded-2xl border p-4 text-left transition hover:border-[#EA580C] hover:shadow-xs ${
                              inRoomCount > 0
                                ? "border-[#EA580C]/50 bg-[#FFF7ED]/60"
                                : "border-[var(--border-hairline)] bg-[#FAF8F5]"
                            }`}
                          >
                            <div className="flex w-full items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-[#1C1917]">
                                  {rest.name}
                                </p>
                                <p className="truncate text-[11px] text-[#78716C]">
                                  {rest.cuisine} · {rest.city}
                                </p>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#15803D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                <Star className="h-2.5 w-2.5 fill-current" />
                                {rest.rating.toFixed(1)}
                              </span>
                            </div>
                            <div className="mt-3 flex w-full items-center justify-between text-[11px]">
                              <span className="text-[#57534E]">
                                {rest.estimatedEtaMinutes
                                  ? `${rest.estimatedEtaMinutes} min`
                                  : "Open now"}
                                {rest.minDishPrice
                                  ? ` · From ₹${rest.minDishPrice}`
                                  : ""}
                              </span>
                              {inRoomCount > 0 ? (
                                <span className="rounded-full bg-[#EA580C] px-2 py-0.5 text-[10px] font-bold text-white">
                                  {inRoomCount} in group
                                </span>
                              ) : (
                                <span className="font-bold text-[#EA580C]">
                                  View Menu →
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedRest(null)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#1C1917]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        All Kitchens
                      </button>
                      <div>
                        <h2 className="font-serif text-lg font-bold leading-tight">
                          {selectedRest.name}
                        </h2>
                        <p className="text-[11px] text-[#78716C]">
                          {selectedRest.cuisine} · {selectedRest.city}
                        </p>
                      </div>
                    </div>
                    <div className="flex w-full items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 sm:w-52">
                      <Search className="h-3.5 w-3.5 text-[#78716C]" />
                      <input
                        value={dishQuery}
                        onChange={(e) => setDishQuery(e.target.value)}
                        placeholder="Filter dishes…"
                        className="w-full bg-transparent text-xs outline-none"
                      />
                    </div>
                  </div>

                  {loadingMenu ? (
                    <GenieWaiterInline label="Bringing this menu to your group..." />
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {filteredMenu.map((d) => {
                        const myItem = myEditableItemByDish.get(d.id);
                        const blocked = d.safeForUser === false;
                        return (
                          <div
                            key={d.id}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                              blocked
                                ? "border-[#B91C1C]/20 bg-[#FEF2F2]/40 opacity-80"
                                : "border-[var(--border-hairline)] bg-[#FAF8F5]"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#1C1917]">
                                {d.name}
                              </p>
                              <p className="text-xs text-[#78716C]">
                                ₹{d.price} ·{" "}
                                <span className="capitalize">{d.vegType}</span>
                                {d.allergens.length > 0 &&
                                  ` · ${d.allergens.join(", ")}`}
                              </p>
                              {blocked && d.safetyWarning?.reason && (
                                <p className="mt-0.5 truncate text-[10px] font-medium text-[#B91C1C]">
                                  {d.safetyWarning.reason}
                                </p>
                              )}
                            </div>

                            {blocked ? (
                              <span className="shrink-0 rounded-lg bg-[#E7E5E4] px-2.5 py-1.5 text-[10px] font-bold text-[#78716C]">
                                Blocked
                              </span>
                            ) : myItem ? (
                              <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#15803D] bg-white px-1.5 py-1 font-mono text-xs font-bold text-[#15803D]">
                                <button
                                  type="button"
                                  disabled={busyId === myItem.id}
                                  onClick={() =>
                                    void updateItem(myItem.id, myItem.quantity - 1)
                                  }
                                  aria-label={`Decrease ${d.name}`}
                                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-[#DCFCE7]"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="min-w-[1.5ch] text-center tabular-nums">
                                  {myItem.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={busyId === myItem.id}
                                  onClick={() =>
                                    void updateItem(myItem.id, myItem.quantity + 1)
                                  }
                                  aria-label={`Increase ${d.name}`}
                                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-[#DCFCE7]"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === d.id}
                                onClick={() => void addItem(d.id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#EA580C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Right Column: Shared Multi-Kitchen Cart & Fair Bill Split */}
            <aside className="space-y-4">
              {/* Grouped Cart Card */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-serif text-lg font-bold">
                    <ShoppingBag className="h-4 w-4 text-[#EA580C]" />
                    Group Cart ({group.items.reduce((s, i) => s + i.quantity, 0)})
                  </h2>
                  {restaurantBuckets.length > 0 && (
                    <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                      {restaurantBuckets.length}{" "}
                      {restaurantBuckets.length === 1 ? "kitchen" : "kitchens"}
                    </span>
                  )}
                </div>

                {restaurantBuckets.length > 1 && (
                  <p className="mt-2 rounded-xl bg-[#FFF7ED] px-3 py-2 text-[11px] font-medium text-[#9A3412]">
                    Delivery fee: ₹30 × {restaurantBuckets.length} kitchens = ₹
                    {group.deliveryFeeInr} (split equally per kitchen).
                  </p>
                )}

                {group.items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#78716C]">
                    No items yet. Pick any restaurant on the left and add your dishes!
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {restaurantBuckets.map((bucket) => (
                      <div
                        key={bucket.id}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3"
                      >
                        <div className="mb-2 flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1 font-bold text-[#1C1917]">
                            <UtensilsCrossed className="h-3 w-3 text-[#EA580C]" />
                            {bucket.name}
                          </span>
                          <span className="font-mono text-[#78716C]">
                            ₹{bucket.subtotalInr}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {bucket.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">
                                  {item.dishName}
                                </p>
                                <p className="text-[10px] text-[#78716C]">
                                  {item.participantName} · ₹{item.lineTotalInr}
                                </p>
                              </div>
                              {item.canEdit && group.status === "OPEN" ? (
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busyId === item.id}
                                    onClick={() =>
                                      void updateItem(item.id, item.quantity - 1)
                                    }
                                    className="rounded border bg-[#FAF8F5] p-1 hover:border-[#EA580C]"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="w-4 text-center font-mono font-bold">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyId === item.id}
                                    onClick={() =>
                                      void updateItem(item.id, item.quantity + 1)
                                    }
                                    className="rounded border bg-[#FAF8F5] p-1 hover:border-[#EA580C]"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === item.id}
                                    onClick={() => void updateItem(item.id, 0)}
                                    className="ml-0.5 text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-[#78716C]">
                                  ×{item.quantity}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">Items subtotal</span>
                    <span className="font-mono">₹{group.subtotalInr}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">GST (5%)</span>
                    <span className="font-mono">₹{group.taxesInr}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">
                      Delivery
                      {restaurantBuckets.length > 1
                        ? ` (₹30 × ${restaurantBuckets.length})`
                        : ""}
                    </span>
                    <span className="font-mono">₹{group.deliveryFeeInr}</span>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-sm font-bold">
                    <span>Grand Total</span>
                    <span className="font-mono text-[#EA580C]">
                      ₹{group.grandTotalInr}
                    </span>
                  </div>
                </div>

                {group.isHost &&
                  group.status === "OPEN" &&
                  group.items.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {!previewConfId ? (
                        <button
                          type="button"
                          disabled={busyId === "preview"}
                          onClick={() => void runPreview()}
                          className="w-full rounded-xl bg-[#1C1917] py-2.5 text-xs font-bold text-white hover:bg-[#EA580C] disabled:opacity-50"
                        >
                          {busyId === "preview"
                            ? "Locking Group Bill…"
                            : "Preview & Lock Group Order"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === "place"}
                          onClick={() => void placeOrder()}
                          className="w-full rounded-xl bg-[#15803D] py-2.5 text-xs font-bold text-white hover:bg-[#166534] disabled:opacity-50"
                        >
                          {busyId === "place"
                            ? "Placing Orders…"
                            : restaurantBuckets.length > 1
                              ? `Place ${restaurantBuckets.length} Kitchen Orders (₹${group.grandTotalInr})`
                              : `Confirm & Place Group Order (₹${group.grandTotalInr})`}
                        </button>
                      )}
                      <p className="flex items-center justify-center gap-1 text-[10px] text-[#78716C]">
                        <ShieldCheck className="h-3 w-3 text-[#15803D]" />
                        SHA-256 locked · creates 1 order per kitchen
                      </p>
                    </div>
                  )}
              </div>

              {/* Fair Split-the-Bill Card */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5 shadow-xs">
                <h2 className="font-serif text-base font-bold">
                  Split Bill ({group.participants.length}{" "}
                  {group.participants.length === 1 ? "person" : "people"})
                </h2>
                <div className="mt-3 space-y-2 text-xs">
                  {group.participants.map((p) => (
                    <div
                      key={p.participantId}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold">
                            {p.displayName} {p.isHost ? "👑" : ""}
                          </span>
                          <p className="text-[10px] uppercase text-[#78716C]">
                            {p.diet}
                            {p.allergens.length > 0
                              ? ` · Avoids ${p.allergens.join(", ")}`
                              : ""}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-bold text-[#1C1917]">
                          ₹{p.totalShareInr ?? p.subtotalInr}
                        </span>
                      </div>
                      {p.itemCount > 0 && (
                        <p className="mt-1 text-[10px] text-[#78716C]">
                          Items ₹{p.subtotalInr} + GST ₹{p.taxesInr ?? 0} + Del ₹
                          {p.deliveryShareInr ?? 0}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
