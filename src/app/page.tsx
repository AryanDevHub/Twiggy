"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CloudSun,
  Flame,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import { CartDrawer } from "@/components/CartDrawer";
import { GroupOrderLauncherModal } from "@/components/GroupOrderLauncherModal";
import { useGlobalGenie } from "@/components/GlobalGenieProvider";
import {
  GenieWaiterInline,
  GenieWaiterSplash,
} from "@/components/GenieWaiterLoader";
import { MarketplaceNavbar } from "@/components/MarketplaceNavbar";
import { MenuModal } from "@/components/MenuModal";
import { RestaurantCard } from "@/components/RestaurantCard";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { recalculateCartOptimistic } from "@/lib/cart-optimistic";
import { VOICE_CONTROL_EVENT, type VoiceUiAction } from "@/lib/voice-control";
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

const HERO_SLIDES: Array<{ img: string; alt: string }> = [
  {
    img: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1400&q=80",
    alt: "Fragrant saffron Dum Biryani",
  },
  {
    img: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=1400&q=80",
    alt: "Crispy golden Masala Dosa with chutneys",
  },
  {
    img: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=1400&q=80",
    alt: "Rich Paneer curry and warm naan feast",
  },
  {
    img: "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1400&q=80",
    alt: "Crispy Indian street food and samosas",
  },
  {
    img: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1400&q=80",
    alt: "Fresh high-protein nourishment bowl",
  },
];

const MIND_CATEGORIES: Array<{ label: string; query: string; img: string }> = [
  {
    label: "Biryani",
    query: "Biryani",
    img: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "South Indian",
    query: "South Indian",
    img: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "North Indian",
    query: "North Indian",
    img: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "Chinese",
    query: "Chinese",
    img: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "Street Food",
    query: "Street Food",
    img: "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "Healthy",
    query: "Healthy",
    img: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "Seafood",
    query: "Seafood",
    img: "https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=260&q=80",
  },
  {
    label: "Desserts",
    query: "Desserts",
    img: "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=260&q=80",
  },
];

export default function HomePage() {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);
  const mindScrollerRef = useRef<HTMLDivElement | null>(null);
  const cartReqSeqRef = useRef<Map<string, number>>(new Map());
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<QuickFilterId>("all");
  const [visibleLimit, setVisibleLimit] = useState(12);

  const [selectedRestaurant, setSelectedRestaurant] =
    useState<RestaurantSummary | null>(null);
  const [cart, setCart] = useState<CartState | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [contextRecs, setContextRecs] = useState<{
    timeSlot: { label: string; rationale: string };
    weather: { available: boolean; summary: string; source: string };
    picks: Array<{
      dishId: string;
      name: string;
      restaurantName: string;
      price: number;
      rating: number;
      reason: string;
    }>;
  } | null>(null);
  const [gpsPending, setGpsPending] = useState(false);

  const { setGenieOpen, triggerHappy } = useGlobalGenie();
  const [cartOpen, setCartOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);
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

  const fetchContextRecs = useCallback(
    async (coords?: { lat: number; lng: number }) => {
      try {
        const qs = coords
          ? `?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
          : "";
        const res = await fetch(`/api/recommendations/context${qs}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as {
            timeSlot?: { label?: string; rationale?: string };
            weather?: { available?: boolean; summary?: string; source?: string };
            recommendations?: Array<{
              dishId: string;
              name: string;
              restaurantName: string;
              price: number;
              rating: number;
              reason: string;
            }>;
            picks?: Array<{
              dishId: string;
              name: string;
              restaurantName: string;
              price: number;
              rating: number;
              reason: string;
            }>;
          };
          const list = Array.isArray(data.recommendations)
            ? data.recommendations
            : Array.isArray(data.picks)
              ? data.picks
              : [];
          if (data.timeSlot && data.weather) {
            setContextRecs({
              timeSlot: {
                label: data.timeSlot.label ?? "Right Now",
                rationale: data.timeSlot.rationale ?? "",
              },
              weather: {
                available: Boolean(data.weather.available),
                summary: data.weather.summary ?? "",
                source: data.weather.source ?? "time-only-fallback",
              },
              picks: list,
            });
          }
        }
      } catch {
        // Non-blocking contextual strip
      }
    },
    [],
  );

  const handleUseGpsForWeather = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToast("info", "Browser geolocation unavailable — using city center.");
      return;
    }
    setGpsPending(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void fetchContextRecs({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }).finally(() => setGpsPending(false));
      },
      () => {
        setGpsPending(false);
        showToast("info", "Location permission declined — using city weather.");
      },
      { timeout: 5000 },
    );
  }, [fetchContextRecs, showToast]);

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
      if (!meRes.ok) {
        router.replace("/login");
        return;
      }
      const activeProfile = ((await meRes.json()) as { user: UserProfile }).user;

      if (activeProfile) {
        setProfile(activeProfile);
        setAuthChecked(true);
        setShowSplash(true);
        await Promise.all([
          fetchRestaurants({ city: activeProfile.city, filter: "all" }),
          fetchCart(),
          fetchOrders(),
          fetchContextRecs(),
        ]);
      } else {
        router.replace("/login");
      }
    } catch {
      showToast("error", "Unable to reach the Twiggy Genie server.");
    }
  }, [fetchCart, fetchContextRecs, fetchOrders, fetchRestaurants, router, showToast]);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  // Refetch live restaurants with 300ms search debounce when search/filter/city changes
  useEffect(() => {
    if (!profile) return;
    setVisibleLimit(12);
    const handle = window.setTimeout(() => {
      void fetchRestaurants({
        city: profile.city,
        q: searchQuery,
        filter: activeFilter,
      });
    }, 300);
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
        await bootstrapSession();
        showToast("success", "Started a fresh eval session & Bearer token.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("openCart") === "1") {
      setCartOpen(true);
      window.history.replaceState({}, "", "/");
    }
    const onOpenCart = () => setCartOpen(true);
    const onCommerceUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ source?: string; cart?: CartState } | undefined>
      ).detail;
      if (detail?.cart) {
        setCart(detail.cart);
        setPreview(null);
        if (detail.source === "food") return;
      }
      void fetchCart();
      if (detail?.source !== "food") {
        void fetchOrders();
      }
    };
    const onVoiceControl = (event: Event) => {
      const action = (event as CustomEvent<VoiceUiAction>).detail;
      if (!action) return;
      if (action.type === "OPEN_CART") {
        setCartOpen(true);
        void fetchCart();
      } else if (action.type === "OPEN_ORDERS") {
        setCartOpen(true);
        void fetchOrders();
      } else if (action.type === "REFRESH_PROFILE") {
        void bootstrapSession();
      } else if (action.type === "CUSTOMER_FILTERS") {
        if (typeof action.query === "string") {
          setSearchQuery(action.query);
        }
        if (action.vegOnly === true) {
          setActiveFilter("veg");
        } else if (action.openOnly === true) {
          setActiveFilter("open");
        } else if (action.vegOnly === false && action.openOnly === false) {
          setActiveFilter("all");
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    };
    window.addEventListener("twiggy:open-cart", onOpenCart);
    window.addEventListener("twiggy:commerce-updated", onCommerceUpdated);
    window.addEventListener(VOICE_CONTROL_EVENT, onVoiceControl);
    return () => {
      window.removeEventListener("twiggy:open-cart", onOpenCart);
      window.removeEventListener("twiggy:commerce-updated", onCommerceUpdated);
      window.removeEventListener(VOICE_CONTROL_EVENT, onVoiceControl);
    };
  }, [fetchCart, fetchOrders]);

  const handleAddToCart = async (
    dishId: string,
    quantity = 1,
    selectedOptions?: Array<{ groupId: string; optionId: string }>,
  ) => {
    const seq = (cartReqSeqRef.current.get(dishId) ?? 0) + 1;
    cartReqSeqRef.current.set(dishId, seq);
    const prevCart = cart;
    const isSimpleExistingBump =
      (!selectedOptions || selectedOptions.length === 0) &&
      prevCart &&
      prevCart.items.some((i) => i.dishId === dishId);
    if (isSimpleExistingBump && prevCart) {
      const items = prevCart.items.map((i) =>
        i.dishId === dishId
          ? {
              ...i,
              quantity: Math.max(1, Math.min(20, i.quantity + quantity)),
              lineTotal:
                Math.max(1, Math.min(20, i.quantity + quantity)) * i.unitPrice,
            }
          : i,
      );
      const optimistic = recalculateCartOptimistic(prevCart, items);
      setCart(optimistic);
      setPreview(null);
      window.dispatchEvent(
        new CustomEvent("twiggy:commerce-updated", {
          detail: { source: "food", cart: optimistic },
        }),
      );
    }
    setBusyDishId(dishId);
    setWorkspaceBusy(true);
    try {
      const res = await fetch("/api/commerce/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dishId,
          quantity,
          ...(selectedOptions && selectedOptions.length > 0
            ? { selectedOptions }
            : {}),
        }),
      });
      const data = await res.json();
      if (cartReqSeqRef.current.get(dishId) !== seq) return;
      if (!res.ok) {
        if (isSimpleExistingBump) {
          setCart(prevCart);
          if (prevCart) {
            window.dispatchEvent(
              new CustomEvent("twiggy:commerce-updated", {
                detail: { source: "food", cart: prevCart },
              }),
            );
          }
        }
        showToast(
          "error",
          `${data.error ?? "BLOCKED"}: ${data.message ?? "Blocked by safety policy."}`,
        );
      } else {
        const updated = data as CartState;
        setCart(updated);
        setPreview(null);
        triggerHappy();
        window.dispatchEvent(
          new CustomEvent("twiggy:commerce-updated", {
            detail: { source: "food", cart: updated },
          }),
        );
        if (!isSimpleExistingBump) {
          showToast("success", "Added to cart.");
        }
      }
    } catch {
      if (cartReqSeqRef.current.get(dishId) !== seq) return;
      if (isSimpleExistingBump) {
        setCart(prevCart);
        if (prevCart) {
          window.dispatchEvent(
            new CustomEvent("twiggy:commerce-updated", {
              detail: { source: "food", cart: prevCart },
            }),
          );
        }
      }
      showToast("error", "Could not update cart. Please try again.");
    } finally {
      if (cartReqSeqRef.current.get(dishId) === seq) {
        setBusyDishId(null);
        setWorkspaceBusy(false);
      }
    }
  };

  const handleSetDishQty = async (dishId: string, nextQty: number) => {
    const qty = Math.max(0, Math.min(20, Math.round(nextQty)));
    const seq = (cartReqSeqRef.current.get(dishId) ?? 0) + 1;
    cartReqSeqRef.current.set(dishId, seq);
    const prevCart = cart;
    if (prevCart) {
      const items =
        qty === 0
          ? prevCart.items.filter((i) => i.dishId !== dishId)
          : prevCart.items.map((i) =>
              i.dishId === dishId
                ? { ...i, quantity: qty, lineTotal: qty * i.unitPrice }
                : i,
            );
      const optimistic = recalculateCartOptimistic(prevCart, items);
      setCart(optimistic);
      setPreview(null);
      window.dispatchEvent(
        new CustomEvent("twiggy:commerce-updated", {
          detail: { source: "food", cart: optimistic },
        }),
      );
    }
    setBusyDishId(dishId);
    try {
      const res = await fetch("/api/commerce/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity: qty }),
      });
      const data = await res.json();
      if (cartReqSeqRef.current.get(dishId) !== seq) return;
      if (!res.ok) {
        setCart(prevCart);
        if (prevCart) {
          window.dispatchEvent(
            new CustomEvent("twiggy:commerce-updated", {
              detail: { source: "food", cart: prevCart },
            }),
          );
        }
        showToast(
          "error",
          `${data.error ?? "BLOCKED"}: ${data.message ?? "Could not update quantity."}`,
        );
      } else {
        const updated = data as CartState;
        setCart(updated);
        setPreview(null);
        window.dispatchEvent(
          new CustomEvent("twiggy:commerce-updated", {
            detail: { source: "food", cart: updated },
          }),
        );
      }
    } catch {
      if (cartReqSeqRef.current.get(dishId) !== seq) return;
      setCart(prevCart);
      if (prevCart) {
        window.dispatchEvent(
          new CustomEvent("twiggy:commerce-updated", {
            detail: { source: "food", cart: prevCart },
          }),
        );
      }
      showToast("error", "Could not update quantity. Please try again.");
    } finally {
      if (cartReqSeqRef.current.get(dishId) === seq) {
        setBusyDishId(null);
      }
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
          triggerHappy();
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
        triggerHappy();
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

  if (!authChecked) {
    return <div className="min-h-screen bg-[#FAF8F5]" />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
        {/* Clean White Sticky Marketplace Navbar */}
        {showSplash && (
          <GenieWaiterSplash
            city={profile?.city}
            onDone={() => setShowSplash(false)}
          />
        )}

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

        {(profile?.isDemo || profile?.isGuest) && (
          <div
            role="status"
            data-testid="demo-mode-banner"
            className="border-b border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2 text-center text-xs font-semibold text-[#9A3412]"
          >
            DEMO MODE · Isolated {profile.isDemo ? "Customer Demo" : "Guest"} Session — simulated orders &amp; demo wallet only (no real payments).
          </div>
        )}

        {/* Bento-Grid Featured Hero + Category Scroller + Quick Filter Chips */}
        <section className="border-b border-[var(--border-hairline)] bg-[#FFFFFF]">
          <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-8">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Primary Bento Hero Card with Rotating Food Photography & Warm Gradient Overlay */}
              <div className="relative flex min-h-[220px] flex-col justify-between overflow-hidden rounded-3xl border border-[var(--border-hairline)] p-6 text-[#FFFFFF] shadow-sm sm:p-8 lg:col-span-2">
                <AnimatePresence mode="sync">
                  <motion.img
                    key={HERO_SLIDES[heroSlideIdx].img}
                    src={HERO_SLIDES[heroSlideIdx].img}
                    alt={HERO_SLIDES[heroSlideIdx].alt}
                    initial={{ opacity: 0, scale: 1.06 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />
                </AnimatePresence>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[#1C1917]/65"
                />

                <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
                  <div className="max-w-xl space-y-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF]/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-md">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#FDBA74]" />
                      Zero allergen leaks · Live from Supabase
                    </div>
                    <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                      Fresh kitchens in {profile?.city ?? "your city"}, filtered
                      for you.
                    </h1>
                    <p className="text-sm text-[#FFF7ED]/90">
                      Every dish checked against your diet, allergens, and open
                      kitchen hours before it hits your cart.
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-3 sm:items-end">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setGroupModalOpen(true)}
                        className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/40 bg-black/35 px-4 py-2.5 text-sm font-bold text-white backdrop-blur-md transition hover:bg-black/50 active:scale-[0.98]"
                      >
                        <Users className="h-4 w-4 text-[#FDBA74]" />
                        Group Order
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenieOpen(true)}
                        className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#FFFFFF] px-5 py-2.5 text-sm font-bold text-[#1C1917] shadow-md transition-transform hover:scale-[1.03] active:scale-[0.98]"
                      >
                        <Sparkles className="h-4 w-4 text-[#EA580C]" />
                        Ask Genie AI
                      </button>
                    </div>

                    <div
                      aria-label="Hero dish slide selector"
                      className="flex items-center gap-1.5"
                    >
                      {HERO_SLIDES.map((s, idx) => (
                        <button
                          key={s.img}
                          type="button"
                          onClick={() => setHeroSlideIdx(idx)}
                          aria-label={`Show ${s.alt}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === heroSlideIdx
                              ? "w-5 bg-white"
                              : "w-1.5 bg-white/45 hover:bg-white/75"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Quick-Action Bento Cards */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
                <Link
                  href="/grocery"
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 transition-all hover:-translate-y-0.5 hover:border-[#15803D]/40 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D]/10 px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                        10–15 min demo
                      </span>
                      <h2 className="mt-1.5 font-serif text-base font-semibold text-[#1C1917] sm:text-lg">
                        Genie Grocery
                      </h2>
                      <p className="mt-0.5 text-[11px] text-[#57534E]">
                        Fresh veggies, dairy, spices &amp; recipe ingredients.
                      </p>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15803D]/10 text-[#15803D] transition-transform group-hover:scale-105">
                      <ShoppingBag className="h-4 w-4" />
                    </span>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D]">
                    Shop Pantry <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter((prev) =>
                      prev === "high_protein" ? "all" : "high_protein",
                    );
                  }}
                  className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${
                    activeFilter === "high_protein"
                      ? "border-[#EA580C] bg-[#FFF7ED]"
                      : "border-[var(--border-hairline)] bg-[#FAF8F5] hover:border-[#EA580C]/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EA580C]/10 px-2 py-0.5 text-[10px] font-bold text-[#EA580C]">
                        Fuel Mode
                      </span>
                      <h2 className="mt-1.5 font-serif text-base font-semibold text-[#1C1917] sm:text-lg">
                        High-Protein Picks
                      </h2>
                      <p className="mt-0.5 text-[11px] text-[#57534E]">
                        Filter kitchens with protein-rich dishes right now.
                      </p>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EA580C]/10 text-[#EA580C] transition-transform group-hover:scale-105">
                      <Flame className="h-4 w-4" />
                    </span>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#EA580C]">
                    {activeFilter === "high_protein"
                      ? "Active · Click to clear"
                      : "Apply Filter"}{" "}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </button>
              </div>
            </div>

            {/* "What's on your mind?" Circular Category Scroller */}
            <div className="mt-7">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-semibold tracking-tight text-[#1C1917] sm:text-xl">
                  What&apos;s on your mind?
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Scroll categories left"
                    onClick={() =>
                      mindScrollerRef.current?.scrollBy({
                        left: -260,
                        behavior: "smooth",
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] transition hover:border-[#EA580C]/40 hover:text-[#1C1917]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll categories right"
                    onClick={() =>
                      mindScrollerRef.current?.scrollBy({
                        left: 260,
                        behavior: "smooth",
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] transition hover:border-[#EA580C]/40 hover:text-[#1C1917]"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                ref={mindScrollerRef}
                className="no-scrollbar flex items-start gap-4 overflow-x-auto pb-1 sm:gap-6"
              >
                {MIND_CATEGORIES.map((cat) => {
                  const selected =
                    searchQuery.trim().toLowerCase() ===
                    cat.query.toLowerCase();
                  return (
                    <button
                      key={cat.label}
                      type="button"
                      onClick={() =>
                        setSearchQuery((prev) =>
                          prev.trim().toLowerCase() === cat.query.toLowerCase()
                            ? ""
                            : cat.query,
                        )
                      }
                      className="group flex w-20 shrink-0 flex-col items-center gap-1.5 text-center focus:outline-none sm:w-24"
                    >
                      <span
                        className={`relative h-16 w-16 overflow-hidden rounded-full border-2 p-0.5 transition-transform duration-200 group-hover:scale-105 sm:h-20 sm:w-20 ${
                          selected
                            ? "border-[#EA580C] shadow-md"
                            : "border-transparent group-hover:border-[#EA580C]/40"
                        }`}
                      >
                        <img
                          src={`${cat.img}&fm=webp`}
                          alt={cat.label}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full rounded-full object-cover"
                        />
                      </span>
                      <span
                        className={`text-xs font-semibold transition-colors ${
                          selected
                            ? "text-[#EA580C]"
                            : "text-[#57534E] group-hover:text-[#1C1917]"
                        }`}
                      >
                        {cat.label}
                      </span>
                    </button>
                  );
                })}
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

            {contextRecs && Array.isArray(contextRecs.picks) && contextRecs.picks.length > 0 && (
              <div className="mt-5 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EA580C]/10 px-2.5 py-1 text-[11px] font-bold text-[#EA580C]">
                      <CloudSun className="h-3.5 w-3.5" />
                      For This Moment · {contextRecs.timeSlot.label}
                    </span>
                    <span className="text-xs text-[#57534E]">
                      {contextRecs.weather.summary}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseGpsForWeather}
                    disabled={gpsPending}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57534E] hover:border-[#EA580C]/40 hover:text-[#1C1917] disabled:opacity-50"
                  >
                    <MapPin className="h-3 w-3 text-[#EA580C]" />
                    {gpsPending ? "Locating..." : "Use GPS"}
                  </button>
                </div>
                <div className="no-scrollbar flex items-stretch gap-3 overflow-x-auto pb-1">
                  {contextRecs.picks.map((pick) => {
                    const qty = (cart?.items ?? [])
                      .filter((i) => i.dishId === pick.dishId)
                      .reduce((sum, i) => sum + i.quantity, 0);
                    return (
                    <div
                      key={pick.dishId}
                      className="flex w-60 shrink-0 flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-white p-3"
                    >
                      <div>
                        <p className="truncate text-xs font-bold text-[#1C1917]">
                          {pick.name}
                        </p>
                        <p className="truncate text-[11px] text-[#78716C]">
                          {pick.restaurantName} · ★ {pick.rating.toFixed(1)}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#57534E]">
                          {pick.reason}
                        </p>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                        <span className="font-mono text-xs font-bold text-[#1C1917]">
                          ₹{pick.price}
                        </span>
                        {qty > 0 ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#15803D] bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#15803D] shadow-xs">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${pick.name}`}
                              onClick={() => void handleSetDishQty(pick.dishId, qty - 1)}
                              className="flex h-5 w-5 items-center justify-center rounded-full transition hover:bg-[#DCFCE7] active:scale-90"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[1.5ch] text-center tabular-nums">{qty}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${pick.name}`}
                              onClick={() => void handleSetDishQty(pick.dishId, qty + 1)}
                              className="flex h-5 w-5 items-center justify-center rounded-full transition hover:bg-[#DCFCE7] active:scale-90"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleAddToCart(pick.dishId, 1)}
                            disabled={busyDishId === pick.dishId}
                            className="inline-flex items-center gap-1 rounded-full bg-[#EA580C] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#C2410C] active:scale-95 disabled:opacity-50"
                          >
                            <Plus className="h-3 w-3" />
                            {busyDishId === pick.dishId ? "Adding" : "ADD"}
                          </button>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}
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
            <GenieWaiterInline label="Genie Waiter is gliding fresh kitchens in…" />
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
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleRestaurants.slice(0, visibleLimit).map((restaurant) => (
                  <RestaurantCard
                    key={restaurant.id}
                    restaurant={restaurant}
                    onSelect={setSelectedRestaurant}
                  />
                ))}
              </div>
              {visibleRestaurants.length > visibleLimit && (
                <div className="mt-8 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 12)}
                    className="rounded-full border border-[var(--border-hairline)] bg-white px-6 py-2.5 text-xs font-bold text-[#1C1917] shadow-xs transition hover:border-[#EA580C] hover:text-[#EA580C]"
                  >
                    Show More Kitchens ({visibleRestaurants.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* Interactive Menu Modal */}
        <MenuModal
          restaurant={selectedRestaurant}
          cart={cart}
          busyDishId={busyDishId}
          onClose={() => setSelectedRestaurant(null)}
          onAddDish={handleAddToCart}
          onSetDishQty={handleSetDishQty}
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
          onSetDishQty={handleSetDishQty}
          onClearCart={handleClearCart}
          onPreviewOrder={handlePreviewOrder}
          onPlaceOrder={handlePlaceOrder}
          onCancelOrder={handleCancelOrder}
        />

        <GroupOrderLauncherModal
          open={groupModalOpen}
          onClose={() => setGroupModalOpen(false)}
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
