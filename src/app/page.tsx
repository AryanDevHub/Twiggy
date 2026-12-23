"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CartDrawer } from "@/components/CartDrawer";
import { GenieCoPilot } from "@/components/GenieCoPilot";
import { MarketplaceNavbar } from "@/components/MarketplaceNavbar";
import { MenuModal } from "@/components/MenuModal";
import { RestaurantCard } from "@/components/RestaurantCard";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import type {
  CartState,
  Diet,
  FitnessGoal,
  OrderRecord,
  PreviewState,
  RestaurantSummary,
  TraceEntry,
  UserProfile,
} from "@/types/twiggy";

type QuickFilterId =
  | "all"
  | "veg"
  | "jain"
  | "high_protein"
  | "under_250"
  | "fast"
  | "open";

const QUICK_FILTERS: Array<{ id: QuickFilterId; label: string }> = [
  { id: "all", label: "All" },
  { id: "veg", label: "Pure Veg" },
  { id: "jain", label: "Jain Friendly" },
  { id: "high_protein", label: "High Protein" },
  { id: "under_250", label: "Under ₹250" },
  { id: "fast", label: "Fast Delivery (< 30 mins)" },
  { id: "open", label: "Open Now" },
];

export default function HomePage() {
  const isOnline = useOnlineStatus();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<QuickFilterId>("all");

  const [selectedRestaurant, setSelectedRestaurant] =
    useState<RestaurantSummary | null>(null);
  const [cart, setCart] = useState<CartState | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);

  const [cartOpen, setCartOpen] = useState(false);
  const [genieOpen, setGenieOpen] = useState(false);
  const [happySignal, setHappySignal] = useState(0);
  const [savingProfile, setSavingProfile] = useState(false);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [toast, setToast] = useState<{
    kind: "error" | "success" | "info";
    text: string;
  } | null>(null);

  const showToast = useCallback(
    (kind: "error" | "success" | "info", text: string) => {
      setToast({ kind, text });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fetchCart = useCallback(async () => {
    try {
      const res = await fetch("/api/commerce/cart", { cache: "no-store" });
      if (res.ok) setCart((await res.json()) as CartState);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/commerce/orders", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { orders?: OrderRecord[] };
        setOrders(data.orders ?? []);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const fetchRestaurants = useCallback(
    async (opts?: { city?: string; q?: string; filter?: QuickFilterId }) => {
      setLoadingRestaurants(true);
      try {
        const params = new URLSearchParams();
        if (opts?.city) params.set("city", opts.city);
        if (opts?.q?.trim()) params.set("q", opts.q.trim());
        params.set("openOnly", opts?.filter === "open" ? "true" : "false");
        params.set("limit", "50");
        if (opts?.filter === "veg" || opts?.filter === "jain") {
          params.set("vegOnly", "true");
        }
        if (opts?.filter === "fast") {
          params.set("maxEtaMinutes", "30");
        }

        const res = await fetch(`/api/commerce/search?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as {
            restaurants?: RestaurantSummary[];
          };
          setRestaurants(data.restaurants ?? []);
        }
      } finally {
        setLoadingRestaurants(false);
      }
    },
    [],
  );

  const bootstrapSession = useCallback(async () => {
    try {
      const meRes = await fetch("/api/me", { cache: "no-store" });
      let activeProfile: UserProfile | null = null;
      if (meRes.ok) {
        activeProfile = ((await meRes.json()) as { user: UserProfile }).user;
      } else {
        const createRes = await fetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Twiggy Guest",
            city: "Bengaluru",
            diet: "veg",
            allergens: [],
            budget: 500,
            fitnessGoal: "balanced",
          }),
        });
        if (createRes.ok) {
          activeProfile = ((await createRes.json()) as { user: UserProfile })
            .user;
        }
      }

      if (activeProfile) {
        setProfile(activeProfile);
        await Promise.all([
          fetchRestaurants({ city: activeProfile.city, filter: "all" }),
          fetchCart(),
          fetchOrders(),
        ]);
      } else {
        showToast("error", "Could not initialize your live profile.");
      }
    } catch {
      showToast("error", "Unable to reach the Twiggy Genie server.");
    }
  }, [fetchCart, fetchOrders, fetchRestaurants, showToast]);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  // Refetch live restaurants when search/filter/city changes
  useEffect(() => {
    if (!profile) return;
    const handle = window.setTimeout(() => {
      void fetchRestaurants({
        city: profile.city,
        q: searchQuery,
        filter: activeFilter,
      });
    }, 180);
    return () => window.clearTimeout(handle);
  }, [activeFilter, fetchRestaurants, profile, searchQuery]);

  // Poll orders every 20 seconds only when an active (non-final) order exists
  const hasActiveOrder = useMemo(
    () =>
      orders.some(
        (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED",
      ),
    [orders],
  );
  useEffect(() => {
    if (!hasActiveOrder) return;
    const id = window.setInterval(() => {
      void fetchOrders();
    }, 20000);
    return () => window.clearInterval(id);
  }, [fetchOrders, hasActiveOrder]);

  const visibleRestaurants = useMemo(() => {
    return restaurants.filter((r) => {
      if (activeFilter === "under_250") {
        return typeof r.minDishPrice === "number" && r.minDishPrice <= 250;
      }
      if (activeFilter === "high_protein") {
        return /north|south|biryani|healthy|seafood/i.test(r.cuisine);
      }
      return true;
    });
  }, [activeFilter, restaurants]);

  const handleUpdateProfile = async (patch: {
    city?: string;
    diet?: Diet;
    allergens?: string[];
    budget?: number;
    fitnessGoal?: FitnessGoal;
  }) => {
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { user: UserProfile };
        setProfile(data.user);
        setPreview(null);
        await Promise.all([
          fetchCart(),
          fetchRestaurants({
            city: data.user.city,
            q: searchQuery,
            filter: activeFilter,
          }),
        ]);
        showToast("info", `Updated profile (${data.user.city} · ${data.user.diet}).`);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResetSession = async () => {
    setSavingProfile(true);
    try {
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: profile?.diet ?? "veg",
          allergens: profile?.allergens ?? [],
          city: profile?.city ?? "Bengaluru",
          budget: profile?.budget ?? 500,
          fitnessGoal: profile?.fitnessGoal ?? "balanced",
        }),
      });
      if (res.ok) {
        setPreview(null);
        setTraces([]);
        await bootstrapSession();
        showToast("success", "Started a fresh eval session & Bearer token.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const pushTrace = useCallback((entries: TraceEntry[]) => {
    setTraces((prev) => [...entries.reverse(), ...prev].slice(0, 60));
  }, []);

  const handleAddToCart = async (dishId: string, quantity = 1) => {
    setBusyDishId(dishId);
    setWorkspaceBusy(true);
    try {
      const res = await fetch("/api/commerce/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          "error",
          `${data.error ?? "BLOCKED"}: ${data.message ?? "Blocked by safety policy."}`,
        );
      } else {
        setCart(data as CartState);
        setPreview(null);
        setHappySignal((n) => n + 1);
        showToast("success", "Added to cart.");
      }
    } finally {
      setBusyDishId(null);
      setWorkspaceBusy(false);
    }
  };

  const handleClearCart = async () => {
    setWorkspaceBusy(true);
    try {
      const res = await fetch("/api/commerce/cart", { method: "DELETE" });
      if (res.ok) {
        setCart((await res.json()) as CartState);
        setPreview(null);
        showToast("info", "Cart cleared.");
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handlePreviewOrder = async (deliveryAddress: string) => {
    setWorkspaceBusy(true);
    try {
      const res = await fetch("/api/commerce/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryAddress }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", String(data.message ?? "Could not preview order."));
      } else {
        setPreview(data as PreviewState);
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handlePlaceOrder = async (
    confirmationId: string,
    deliveryAddress: string,
  ): Promise<boolean> => {
    setWorkspaceBusy(true);
    const attemptStartedMs = Date.now();
    const previousOrderIds = new Set(orders.map((o) => o.order_id));
    const expectedRestaurantId = preview?.summary.restaurant.id;
    const expectedTotal = preview?.summary.totalAmount;
    const expectedSignature = (preview?.summary.items ?? [])
      .map((i) => `${i.dishId}:${i.quantity}`)
      .sort()
      .join("|");

    const verifyOrderAfterAmbiguousError = async (): Promise<boolean> => {
      try {
        const checkRes = await fetch("/api/commerce/orders", {
          cache: "no-store",
        });
        if (!checkRes.ok) return false;
        const checkData = (await checkRes.json()) as { orders?: OrderRecord[] };
        const latestOrders = checkData.orders ?? [];
        setOrders(latestOrders);
        const match = latestOrders.find((o) => {
          if (previousOrderIds.has(o.order_id)) return false;
          if (expectedRestaurantId && o.restaurant.id !== expectedRestaurantId) {
            return false;
          }
          if (
            typeof expectedTotal === "number" &&
            o.totalAmount !== expectedTotal
          ) {
            return false;
          }
          const orderCreatedMs = new Date(o.createdAt).getTime();
          if (
            Number.isFinite(orderCreatedMs) &&
            orderCreatedMs < attemptStartedMs - 15_000
          ) {
            return false;
          }
          if (expectedSignature) {
            const sig = (o.items ?? [])
              .map((i) => `${i.dishId}:${i.quantity}`)
              .sort()
              .join("|");
            if (sig !== expectedSignature) return false;
          }
          return true;
        });
        if (match) {
          setPreview(null);
          setHappySignal((n) => n + 1);
          await fetchCart();
          showToast(
            "success",
            `Verified: Order ${match.order_id} went through! Avoided duplicate retry.`,
          );
          return true;
        }
      } catch {
        // Unable to verify — do NOT blindly retry
      }
      return false;
    };

    try {
      const res = await fetch("/api/commerce/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId, deliveryAddress }),
      });

      // On 5xx response, verify whether order actually persisted before advising retry
      if (res.status >= 500) {
        const verified = await verifyOrderAfterAmbiguousError();
        if (!verified) {
          showToast(
            "error",
            `Server error (HTTP ${res.status}). Order status unconfirmed — check Orders tab before retrying.`,
          );
        }
        return verified;
      }

      const data = await res.json();
      if (!res.ok) {
        showToast(
          "error",
          `${data.error ?? "ORDER_FAILED"}: ${data.message ?? "Order rejected."}`,
        );
        return false;
      } else {
        setPreview(null);
        setHappySignal((n) => n + 1);
        await Promise.all([fetchCart(), fetchOrders()]);
        showToast("success", `Order ${data.order_id} placed!`);
        return true;
      }
    } catch {
      const verified = await verifyOrderAfterAmbiguousError();
      if (!verified) {
        showToast(
          "error",
          "Network interruption while placing order. Check Orders tab before retrying.",
        );
      }
      return verified;
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setWorkspaceBusy(true);
    try {
      const res = await fetch("/api/commerce/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, reason: "Cancelled by user" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", String(data.message ?? "Order cannot be cancelled."));
      } else {
        await fetchOrders();
        showToast("info", "Order cancelled.");
      }
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const cartCount =
    cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
        {/* Clean White Sticky Marketplace Navbar */}
        <MarketplaceNavbar
          profile={profile}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          cartCount={cartCount}
          cartTotal={cart?.totalAmount ?? 0}
          savingProfile={savingProfile}
          onUpdateProfile={handleUpdateProfile}
          onResetSession={handleResetSession}
          onOpenCart={() => setCartOpen(true)}
        />

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-2 text-center text-xs font-semibold text-[#B91C1C]"
          >
            You appear to be offline. Reconnect to browse live menus or place orders.
          </div>
        )}

        {/* Hero Promo Banner + Horizontal Quick Filter Chips */}
        <section className="border-b border-[var(--border-hairline)] bg-[#FFFFFF]">
          <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-8">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#EA580C] via-[#D97706] to-[#B45309] px-6 py-7 text-[#FFFFFF] sm:px-10">
              <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="max-w-xl space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF]/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-sm">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Zero allergen leaks · Live from Supabase
                  </div>
                  <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
                    Fresh kitchens in {profile?.city ?? "your city"}, filtered
                    for you.
                  </h1>
                  <p className="text-sm text-[#FFF7ED]/90">
                    Every dish checked against your diet, allergens, and open
                    kitchen hours before it hits your cart.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setGenieOpen(true)}
                  className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-[#FFFFFF] px-5 py-2.5 text-sm font-bold text-[#1C1917] shadow-md transition-transform hover:scale-[1.02] active:scale-[0.98] sm:self-center"
                >
                  <Sparkles className="h-4 w-4 text-[#EA580C]" />
                  Ask Genie AI
                </button>
              </div>
            </div>

            {/* Horizontal Scrollable Quick Filter Chips */}
            <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
              {QUICK_FILTERS.map((chip) => {
                const active = activeFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setActiveFilter(chip.id)}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors active:scale-[0.97] ${
                      active
                        ? "bg-[#1C1917] text-[#FAF8F5]"
                        : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#EA580C]/45 hover:text-[#1C1917]"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Main Restaurant Discovery Grid */}
        <main className="mx-auto max-w-[1440px] px-4 py-8 lg:px-8">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#1C1917]">
              {searchQuery.trim()
                ? `Results for "${searchQuery.trim()}"`
                : `Restaurants in ${profile?.city ?? "Bengaluru"}`}
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#78716C]">
              {visibleRestaurants.length} kitchens
            </span>
          </div>

          {loadingRestaurants ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div
                  key={i}
                  className="animate-pulse overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF]"
                >
                  <div className="aspect-[16/10] w-full bg-[#F3EFE9]" />
                  <div className="space-y-2 p-4">
                    <div className="h-4 w-3/4 rounded bg-[#F3EFE9]" />
                    <div className="h-3 w-1/2 rounded bg-[#F3EFE9]" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleRestaurants.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] py-16 text-center">
              <p className="font-serif text-xl font-medium text-[#1C1917]">
                No restaurants match this filter
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                Try clearing your search or choosing &ldquo;All&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleRestaurants.map((restaurant) => (
                <RestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  onSelect={setSelectedRestaurant}
                />
              ))}
            </div>
          )}
        </main>

        {/* Interactive Menu Modal */}
        <MenuModal
          restaurant={selectedRestaurant}
          cart={cart}
          busyDishId={busyDishId}
          onClose={() => setSelectedRestaurant(null)}
          onAddDish={handleAddToCart}
        />

        {/* Slide-Over Live Cart & Order Tracker Drawer */}
        <CartDrawer
          open={cartOpen}
          cart={cart}
          preview={preview}
          orders={orders}
          busy={workspaceBusy}
          onClose={() => setCartOpen(false)}
          onAddQuantity={handleAddToCart}
          onClearCart={handleClearCart}
          onPreviewOrder={handlePreviewOrder}
          onPlaceOrder={handlePlaceOrder}
          onCancelOrder={handleCancelOrder}
        />

        {/* Expressive Floating Blue Genie Orb & Compact Docked Co-Pilot */}
        <GenieCoPilot
          open={genieOpen}
          onOpenChange={setGenieOpen}
          cart={cart}
          orders={orders}
          busyDishId={busyDishId}
          happySignal={happySignal}
          onAddToCart={(dishId) => handleAddToCart(dishId, 1)}
          onCartChanged={fetchCart}
          onOrdersChanged={fetchOrders}
          onTracesEmitted={pushTrace}
        />

        {/* Policy Block & Action Toast Notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              className={`fixed bottom-5 left-1/2 z-[60] flex max-w-md -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold shadow-xl ${
                toast.kind === "error"
                  ? "bg-[#B91C1C] text-[#FFFFFF]"
                  : toast.kind === "success"
                    ? "bg-[#15803D] text-[#FFFFFF]"
                    : "bg-[#1C1917] text-[#FAF8F5]"
              }`}
            >
              {toast.kind === "error" ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
