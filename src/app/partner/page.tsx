"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  ChefHat,
  Clock,
  FlaskConical,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { PartnerAnalyticsDashboard } from "@/components/PartnerAnalyticsDashboard";
import { computePartnerAnalytics, type AnalyticsReviewInput } from "@/lib/partner-analytics";
import { VOICE_CONTROL_EVENT, type VoiceUiAction } from "@/lib/voice-control";

type SectionId =
  | "overview"
  | "orders"
  | "menu"
  | "analytics"
  | "reviews"
  | "earnings"
  | "profile"
  | "settings";

interface PartnerOrderDTO {
  id: string;
  status: string;
  partnerManaged?: boolean;
  items: Array<{ name: string; unitPrice: number; quantity: number; lineTotal: number }>;
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  rejectionReason: string | null;
  timestamps: Record<string, string | null>;
  financialSnapshot?: {
    grossFoodPaise: string;
    commissionPaise: string;
    netPayablePaise: string;
    taxPaise: string;
    settlementStatus: string;
  } | null;
  isDemoSimulated?: boolean;
}

interface PartnerDishDTO {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
  price: number;
  prepMinutes: number;
  isAvailable: boolean;
}

interface PartnerProfileDTO {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  phone: string | null;
  address: string | null;
  openHours: string;
  isOpen: boolean;
}

interface AnalyticsDTO {
  isSimulatedLedger: boolean;
  metrics: {
    totalOrders: number;
    cancelledOrders: number;
    cancellationRatePct: number;
    todaysOrdersCount: number;
    todaysGrossRupees: number;
    pendingOrdersCount: number;
    avgOrderValueRupees: number;
    uniqueCustomers: number;
    repeatCustomers: number;
    popularDishes: Array<{ name: string; count: number; revenueRupees: number }>;
  };
  ledger: {
    grossFoodSalesPaise: string;
    platformCommissionPaise: string;
    netRestaurantEarningsPaise: string;
    paidSettlementsPaise: string;
    pendingSettlementPaise: string;
  };
  settlements: Array<{
    id: string;
    netPayoutPaise: string;
    status: string;
    isSimulated: boolean;
    paidAt: string | null;
  }>;
}

const NAV_ITEMS: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "orders", label: "Orders", icon: ShoppingBag },
  { id: "menu", label: "Menu Management", icon: ChefHat },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "reviews", label: "Reviews", icon: MessageSquare },
  { id: "earnings", label: "Earnings & Settlements", icon: Wallet },
  { id: "profile", label: "Restaurant Profile", icon: Store },
  { id: "settings", label: "Settings", icon: Settings },
];

function paiseToInr(paiseStr: string | undefined): string {
  if (!paiseStr) return "₹0";
  const val = Number(paiseStr) / 100;
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function PartnerDashboardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const demoRequested = searchParams.get("demo") === "1";

  const [section, setSection] = useState<SectionId>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoVersion, setDemoVersion] = useState(1);
  const [demoExpiresAt, setDemoExpiresAt] = useState<string | null>(null);
  const [demoCustomMeta, setDemoCustomMeta] = useState<Record<string, unknown>>({});
  const [demoDishOverrides, setDemoDishOverrides] = useState<Record<string, unknown>>({});

  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState<"OWNER" | "MANAGER" | "STAFF">("OWNER");
  const [applications, setApplications] = useState<Array<{ id: string; restaurantName: string; status: string; reviewNote: string | null }>>([]);

  const [orders, setOrders] = useState<PartnerOrderDTO[]>([]);
  const [dishes, setDishes] = useState<PartnerDishDTO[]>([]);
  const [profile, setProfile] = useState<PartnerProfileDTO | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsDTO | null>(null);
  const [reviewsData, setReviewsData] = useState<{
    summary: { totalReviews: number; averageRating: number; distribution: Record<number, number> };
    reviews: Array<{
      id: string;
      orderId: string;
      rating: number;
      comment: string;
      ownerReply: string | null;
      repliedAt: string | null;
      isHidden: boolean;
      createdAt: string;
      authorName: string;
    }>;
  } | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [demoReviews, setDemoReviews] = useState<AnalyticsReviewInput[]>([]);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawDest, setWithdrawDest] = useState("Demo Bank Account •••• 4821");

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Order reject modal state
  const [rejectOrderId, setRejectOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // New dish form state
  const [newDishOpen, setNewDishOpen] = useState(false);
  const [newDishName, setNewDishName] = useState("");
  const [newDishCat, setNewDishCat] = useState("Mains");
  const [newDishPrice, setNewDishPrice] = useState(220);
  const [newDishVeg, setNewDishVeg] = useState<"veg" | "egg" | "nonveg">("veg");
  const [newDishJain, setNewDishJain] = useState(false);
  const [newDishAllergens, setNewDishAllergens] = useState("");

  // Profile form state
  const [profDraft, setProfDraft] = useState<{
    name: string;
    description: string;
    phone: string;
    address: string;
    cuisine: string;
    openHours: string;
    isOpen: boolean;
  }>({
    name: "",
    description: "",
    phone: "",
    address: "",
    cuisine: "",
    openHours: "10:00-23:30",
    isOpen: true,
  });

  const loadDemoSession = useCallback(async () => {
    const res = await fetch("/api/partner/demo", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    const s = data.session;
    setIsDemoMode(true);
    setMemberRole("OWNER");
    setDemoVersion(s.version);
    setDemoExpiresAt(s.expiresAt);
    const meta = (s.customMeta ?? {}) as Record<string, unknown>;
    const dishData = (s.dishOverrides ?? {}) as {
      customDishes?: PartnerDishDTO[];
      dishes?: PartnerDishDTO[];
    };
    const ordersData = (s.ordersState ?? {}) as { orders?: PartnerOrderDTO[] };
    const revData = (s.reviewsState ?? {}) as { reviews?: AnalyticsReviewInput[] };
    setDemoCustomMeta(meta);
    setDemoDishOverrides(s.dishOverrides ?? {});
    setDemoReviews(Array.isArray(revData.reviews) ? revData.reviews : []);

    const restName = String(meta.restaurantName ?? s.templateRestaurant?.name ?? "Demo Kitchen");
    setRestaurantId(s.templateRestaurant?.id ?? "R_DEMO_TEMPLATE");
    const prof: PartnerProfileDTO = {
      id: "DEMO_SANDBOX",
      name: restName,
      city: String(meta.city ?? "Bengaluru"),
      cuisine: String(meta.cuisine ?? "North Indian"),
      description: String(meta.description ?? "Isolated demo kitchen sandbox."),
      phone: String(meta.phone ?? "+91 80 4000 1234"),
      address: String(meta.address ?? "100 Feet Road, Indiranagar"),
      openHours: String(meta.openHours ?? "10:00-23:30"),
      isOpen: meta.isOpen !== false,
    };
    setProfile(prof);
    setProfDraft({
      name: prof.name,
      description: prof.description,
      phone: prof.phone ?? "",
      address: prof.address ?? "",
      cuisine: prof.cuisine,
      openHours: prof.openHours,
      isOpen: prof.isOpen,
    });
    const loadedDishes =
      Array.isArray(dishData.customDishes) && dishData.customDishes.length > 0
        ? dishData.customDishes
        : Array.isArray(dishData.dishes) && dishData.dishes.length > 0
          ? dishData.dishes
          : (s.templateRestaurant?.dishes ?? []);
    setDishes(loadedDishes);
    setOrders(Array.isArray(ordersData.orders) ? ordersData.orders : []);
    setAnalytics(null);
    return true;
  }, []);

  const loadRealPartner = useCallback(async () => {
    const appRes = await fetch("/api/partner/applications", { cache: "no-store" });
    if (appRes.status === 401) {
      router.push("/login");
      return;
    }
    if (!appRes.ok) return;
    const appData = await appRes.json();
    setApplications(appData.applications ?? []);
    const memberships = appData.memberships ?? [];
    if (memberships.length === 0) {
      setRestaurantId(null);
      return;
    }
    const active = memberships[0];
    const rId = active.restaurantId as string;
    setRestaurantId(rId);
    setMemberRole(active.role);

    const [ordersRes, dishesRes, profRes, analyticsRes, reviewsRes] = await Promise.all([
      fetch(`/api/partner/restaurants/${rId}/orders`, { cache: "no-store" }),
      fetch(`/api/partner/restaurants/${rId}/dishes`, { cache: "no-store" }),
      fetch(`/api/partner/restaurants/${rId}/profile`, { cache: "no-store" }),
      active.role === "STAFF"
        ? Promise.resolve(null)
        : fetch(`/api/partner/restaurants/${rId}/analytics`, { cache: "no-store" }),
      fetch(`/api/partner/restaurants/${rId}/reviews`, { cache: "no-store" }),
    ]);

    if (ordersRes.ok) setOrders((await ordersRes.json()).orders ?? []);
    if (dishesRes.ok) setDishes((await dishesRes.json()).dishes ?? []);
    if (reviewsRes.ok) setReviewsData(await reviewsRes.json());
    if (profRes.ok) {
      const p = (await profRes.json()).profile as PartnerProfileDTO;
      setProfile(p);
      setProfDraft({
        name: p.name,
        description: p.description,
        phone: p.phone ?? "",
        address: p.address ?? "",
        cuisine: p.cuisine,
        openHours: p.openHours,
        isOpen: p.isOpen,
      });
    }
    if (analyticsRes && analyticsRes.ok) {
      setAnalytics(await analyticsRes.json());
    }
  }, [router]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      if (demoRequested) {
        const ok = await loadDemoSession();
        if (!ok) {
          router.push("/partner/apply?demo=1");
        }
        return;
      }
      const demoOk = await loadDemoSession();
      if (!demoOk) {
        await loadRealPartner();
      }
    } finally {
      setLoading(false);
    }
  }, [demoRequested, loadDemoSession, loadRealPartner, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onVoiceControl = (ev: Event) => {
      const action = (ev as CustomEvent<VoiceUiAction>).detail;
      if (!action) return;
      if (action.type === "SWITCH_PARTNER_TAB") {
        setSection(action.tab as SectionId);
        setSidebarOpen(false);
      } else if (action.type === "ANALYTICS_CONTROL") {
        setSection("analytics");
        setSidebarOpen(false);
      } else if (action.type === "REFRESH_PARTNER") {
        void loadAll();
      }
    };
    window.addEventListener(VOICE_CONTROL_EVENT, onVoiceControl);
    return () => window.removeEventListener(VOICE_CONTROL_EVENT, onVoiceControl);
  }, [loadAll]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sidebarOpen]);

  const patchDemoState = async (patch: {
    customMeta?: Record<string, unknown>;
    dishOverrides?: Record<string, unknown>;
    ordersState?: Record<string, unknown>;
  }) => {
    const res = await fetch("/api/partner/demo", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedVersion: demoVersion, ...patch }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 409) {
        await loadDemoSession();
      }
      setToast({ type: "err", msg: data?.message ?? "Demo update conflict." });
      return false;
    }
    setDemoVersion(data.session.version);
    if (patch.customMeta) setDemoCustomMeta(patch.customMeta);
    if (patch.dishOverrides) setDemoDishOverrides(patch.dishOverrides);
    return true;
  };

  const handleOrderAction = async (
    orderId: string,
    action: "ACCEPT" | "REJECT" | "MARK_PREPARING" | "MARK_READY_FOR_PICKUP" | "MARK_HANDED_TO_RIDER" | "MARK_DELIVERED",
    reason?: string,
  ) => {
    setBusyKey(orderId);
    setToast(null);
    try {
      if (isDemoMode) {
        const nextMap: Record<string, string> = {
          ACCEPT: "ACCEPTED",
          REJECT: "CANCELLED",
          MARK_PREPARING: "PREPARING",
          MARK_READY_FOR_PICKUP: "READY_FOR_PICKUP",
          MARK_HANDED_TO_RIDER: "HANDED_TO_RIDER",
          MARK_DELIVERED: "DELIVERED",
        };
        const nextOrders = orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextMap[action],
                partnerManaged: true,
                rejectionReason: action === "REJECT" ? reason ?? "Rejected in demo" : o.rejectionReason,
              }
            : o,
        );
        const ok = await patchDemoState({ ordersState: { orders: nextOrders } });
        if (ok) {
          setOrders(nextOrders);
          setRejectOrderId(null);
          setRejectReason("");
          setToast({ type: "ok", msg: `Demo order ${orderId} updated to ${nextMap[action]}.` });
        }
        return;
      }

      const res = await fetch(`/api/partner/restaurants/${restaurantId}/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "REJECT" ? { action, reason } : { action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", msg: data?.message ?? "Order transition failed." });
        return;
      }
      setRejectOrderId(null);
      setRejectReason("");
      setToast({ type: "ok", msg: `Order updated to ${data.order.status}.` });
      await loadRealPartner();
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleDish = async (dish: PartnerDishDTO) => {
    setBusyKey(dish.id);
    setToast(null);
    try {
      if (isDemoMode) {
        const nextDishes = dishes.map((d) =>
          d.id === dish.id ? { ...d, isAvailable: !d.isAvailable } : d,
        );
        const ok = await patchDemoState({
          dishOverrides: { ...demoDishOverrides, customDishes: nextDishes },
        });
        if (ok) {
          setDishes(nextDishes);
          setToast({ type: "ok", msg: `Updated "${dish.name}" availability in Demo Sandbox.` });
        }
        return;
      }

      const res = await fetch(`/api/partner/restaurants/${restaurantId}/dishes/${dish.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isAvailable: !dish.isAvailable,
          expectedIsAvailable: dish.isAvailable,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", msg: data?.message ?? "Could not update dish." });
        return;
      }
      setToast({ type: "ok", msg: `"${dish.name}" marked ${data.dish.isAvailable ? "available" : "unavailable"}.` });
      await loadRealPartner();
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateDish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey("create-dish");
    setToast(null);
    const allergens = newDishAllergens
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const payload = {
      name: newDishName,
      category: newDishCat,
      price: Number(newDishPrice),
      vegType: newDishVeg,
      jainFriendly: newDishVeg === "veg" ? newDishJain : false,
      allergens,
      prepMinutes: 18,
    };
    try {
      if (isDemoMode) {
        const newD: PartnerDishDTO = {
          id: `D_DEMO_${Date.now()}`,
          ...payload,
          isAvailable: true,
        };
        const nextDishes = [...dishes, newD];
        const ok = await patchDemoState({
          dishOverrides: { ...demoDishOverrides, customDishes: nextDishes },
        });
        if (ok) {
          setDishes(nextDishes);
          setNewDishOpen(false);
          setNewDishName("");
          setToast({ type: "ok", msg: `Added "${newD.name}" to Demo Menu.` });
        }
        return;
      }

      const res = await fetch(`/api/partner/restaurants/${restaurantId}/dishes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", msg: data?.message ?? "Could not create dish." });
        return;
      }
      setNewDishOpen(false);
      setNewDishName("");
      setToast({ type: "ok", msg: `Created "${data.dish.name}".` });
      await loadRealPartner();
    } finally {
      setBusyKey(null);
    }
  };

  const handleArchiveDish = async (dish: PartnerDishDTO) => {
    if (!window.confirm(`Archive "${dish.name}" from active customer menus? Historical orders remain preserved.`)) {
      return;
    }
    setBusyKey(dish.id);
    try {
      if (isDemoMode) {
        const nextDishes = dishes.map((d) =>
          d.id === dish.id ? { ...d, isAvailable: false } : d,
        );
        const ok = await patchDemoState({
          dishOverrides: { ...demoDishOverrides, customDishes: nextDishes },
        });
        if (ok) setDishes(nextDishes);
        return;
      }
      const res = await fetch(
        `/api/partner/restaurants/${restaurantId}/dishes/${dish.id}?mode=archive`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setToast({ type: "ok", msg: `"${dish.name}" archived.` });
        await loadRealPartner();
      } else {
        const d = await res.json();
        setToast({ type: "err", msg: d?.message ?? "Archive failed." });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey("save-profile");
    setToast(null);
    try {
      if (isDemoMode) {
        const nextMeta = { ...demoCustomMeta, ...profDraft, restaurantName: profDraft.name };
        const ok = await patchDemoState({ customMeta: nextMeta });
        if (ok && profile) {
          setProfile({ ...profile, ...profDraft });
          setToast({ type: "ok", msg: "Demo restaurant profile saved (isolated session)." });
        }
        return;
      }
      const res = await fetch(`/api/partner/restaurants/${restaurantId}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profDraft),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", msg: data?.message ?? "Profile update failed." });
        return;
      }
      setProfile(data.profile);
      setToast({ type: "ok", msg: "Restaurant profile updated." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetDemo = async () => {
    setBusyKey("reset-demo");
    try {
      const res = await fetch("/api/partner/demo", { method: "DELETE" });
      if (res.ok) {
        router.push("/partner/apply?demo=1");
        router.refresh();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-[#44403C]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#EA580C]" />
        Loading Partner Console...
      </div>
    );
  }

  // Real user with no approved restaurant yet -> show onboarding/application status
  if (!isDemoMode && !restaurantId) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] px-4 py-12 text-[#1C1917]">
        <div className="mx-auto max-w-xl rounded-3xl border border-[var(--border-hairline)] bg-[#FFFFFF]/80 p-8 shadow-2xl">
          <Store className="h-10 w-10 text-[#EA580C]" />
          <h1 className="mt-4 font-serif text-2xl font-bold">
            No Approved Restaurant Yet
          </h1>
          <p className="mt-2 text-xs text-[#57534E]">
            Submit a restaurant onboarding application (approved by a Platform Admin) or launch the isolated Guest Restaurant Demo.
          </p>

          {applications.length > 0 && (
            <div className="mt-5 space-y-2">
              {applications.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-4 py-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1C1917]">{a.restaurantName}</span>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                      {a.status}
                    </span>
                  </div>
                  {a.reviewNote && (
                    <p className="mt-1 text-[#57534E]">{a.reviewNote}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/partner/apply"
              className="rounded-xl bg-[#EA580C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#EA580C]"
            >
              Register Restaurant
            </Link>
            <Link
              href="/partner/apply?demo=1"
              className="rounded-xl border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2.5 text-xs font-bold text-[#EA580C] hover:bg-[#FFEDD5] hover:text-[#1C1917]"
            >
              Try Guest Restaurant Demo
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[var(--border-hairline)] px-4 py-2.5 text-xs font-semibold text-[#44403C]"
            >
              Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Derived real/demo overview stats
  const todaysOrdersCount = analytics?.metrics.todaysOrdersCount ?? orders.length;
  const todaysGrossRupees =
    analytics?.metrics.todaysGrossRupees ??
    orders.filter((o) => o.status !== "CANCELLED").reduce((s, o) => s + o.totalAmount, 0);
  const pendingOrdersCount =
    analytics?.metrics.pendingOrdersCount ??
    orders.filter((o) =>
      ["PLACED", "CONFIRMED", "ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(o.status),
    ).length;
  const avgOrderValue =
    analytics?.metrics.avgOrderValueRupees ??
    (orders.length > 0 ? Math.round(todaysGrossRupees / orders.length) : 0);

  return (
    <div className="flex min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar (Desktop + Mobile Drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-[var(--border-hairline)]/80 bg-[#FFFFFF]/95 p-5 backdrop-blur transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-violet-600 text-white shadow">
              <Store className="h-4 w-4" />
            </div>
            <div>
              <p className="font-serif text-sm font-bold leading-none">Twiggy Partner</p>
              <p className="mt-0.5 text-[10px] text-[#57534E]">
                {isDemoMode ? "Sandbox · OWNER" : `Role · ${memberRole}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close partner navigation"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F3EFE9] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-6 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-gradient-to-r from-orange-500/20 to-violet-500/10 text-[#EA580C] ring-1 ring-orange-500/30"
                    : "text-[#57534E] hover:bg-[#F3EFE9]/60 hover:text-[#1C1917]"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-8 border-t border-[var(--border-hairline)] pt-4 text-xs">
          <Link
            href="/profile"
            className="block rounded-xl px-3 py-2 font-semibold text-[#57534E] hover:bg-[#F3EFE9]/60 hover:text-[#EA580C]"
          >
            Profile &amp; Preferences
          </Link>
          <Link
            href="/"
            className="block rounded-xl px-3 py-2 text-[#57534E] hover:bg-[#F3EFE9]/60 hover:text-[#1C1917]"
          >
            ← Customer Storefront
          </Link>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden px-4 py-6 sm:px-8">
        {/* DEMO MODE BANNER */}
        {isDemoMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-3 text-xs backdrop-blur">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#EA580C]" />
              <span className="font-bold text-[#C2410C]">
                DEMO MODE · Isolated Partner Sandbox (v{demoVersion})
              </span>
              <span className="hidden text-[#57534E] sm:inline">
                Changes are session-scoped and never touch real restaurants, orders, or payouts.
              </span>
            </div>
            <button
              type="button"
              disabled={busyKey === "reset-demo"}
              onClick={() => void handleResetDemo()}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 px-2.5 py-1 text-[11px] font-bold text-[#C2410C] hover:bg-[#FFEDD5]/20"
            >
              <RefreshCw className="h-3 w-3" />
              Reset Demo Orders
            </button>
          </div>
        )}

        {/* Top Header */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open partner navigation"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] text-[#44403C] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-serif text-xl font-bold sm:text-2xl">
                {profile?.name ?? "Kitchen Dashboard"}
              </h1>
              <p className="text-xs text-[#57534E]">
                {profile?.city} · {profile?.cuisine} · Hours: {profile?.openHours}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              profile?.isOpen
                ? "bg-emerald-500/15 text-[#15803D]"
                : "bg-rose-500/15 text-[#B91C1C]"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-current" />
            {profile?.isOpen ? "Accepting Orders" : "Kitchen Closed"}
          </span>
        </header>

        {toast && (
          <div
            className={`mb-5 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              toast.type === "ok"
                ? "border-emerald-500/30 bg-emerald-950/30 text-emerald-200"
                : "border-rose-500/30 bg-[#FEF2F2] text-rose-200"
            }`}
          >
            {toast.msg}
          </div>
        )}

        {/* 1. OVERVIEW */}
        {section === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Today's Orders", value: String(todaysOrdersCount), sub: isDemoMode ? "Simulated demo orders" : "Live DB count" },
                { label: "Today's Gross Sales", value: `₹${todaysGrossRupees.toLocaleString("en-IN")}`, sub: "Excludes cancelled" },
                { label: "Pending / Active Orders", value: String(pendingOrdersCount), sub: "Requires kitchen action" },
                { label: "Average Order Value", value: `₹${avgOrderValue}`, sub: "Per non-cancelled order" },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5 backdrop-blur"
                >
                  <p className="text-xs font-medium text-[#57534E]">{kpi.label}</p>
                  <p className="mt-1 text-xl font-bold text-[#1C1917]">{kpi.value}</p>
                  <p className="mt-1 text-[11px] text-[#78716C]">{kpi.sub}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5">
                <h2 className="mb-3 text-sm font-bold text-[#1C1917]">Best-Selling Dishes</h2>
                {analytics?.metrics.popularDishes.length ? (
                  <ul className="mt-3 space-y-2 text-xs">
                    {analytics.metrics.popularDishes.map((d) => (
                      <li key={d.name} className="flex justify-between border-b border-[var(--border-hairline)]/70 pb-2">
                        <span className="text-[#1C1917]">{d.name}</span>
                        <span className="font-mono text-[#EA580C]">{d.count} sold · ₹{d.revenueRupees}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-[#78716C]">
                    {isDemoMode
                      ? "Sample demo orders are shown in Orders; live sales ranking populates from real completed orders."
                      : "No completed dish sales recorded yet."}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5">
                <h2 className="mb-3 text-sm font-bold text-[#1C1917]">Recent Orders</h2>
                {orders.length === 0 ? (
                  <p className="mt-3 text-xs text-[#78716C]">No orders yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {orders.slice(0, 5).map((o) => (
                      <li key={o.id} className="flex items-center justify-between rounded-xl bg-[#FAF8F5]/70 px-3 py-2">
                        <div>
                          <span className="font-mono font-bold text-[#1C1917]">{o.id.slice(-8)}</span>
                          <span className="ml-2 text-[#57534E]">₹{o.totalAmount}</span>
                        </div>
                        <span className="rounded-full bg-[#EA580C]/10 px-2.5 py-0.5 text-[10px] font-bold text-[#EA580C]">
                          {o.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. ORDERS */}
        {section === "orders" && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-10 text-center text-xs text-[#57534E]">
                No orders found for this restaurant yet.
              </div>
            ) : (
              orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5 backdrop-blur"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#1C1917]">{order.id}</span>
                        <span className="rounded-full bg-[#EA580C]/10 px-2.5 py-0.5 text-[10px] font-bold text-[#EA580C]">
                          {order.status}
                        </span>
                        {order.isDemoSimulated && (
                          <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-bold text-[#EA580C]">
                            DEMO ORDER
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#57534E]">
                        Total: <strong className="text-[#1C1917]">₹{order.totalAmount}</strong> · ETA:{" "}
                        {order.etaMinutes}m · {order.deliveryAddress}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {Array.isArray(order.items) &&
                          order.items.map((it, idx) => (
                            <span key={idx} className="rounded-lg bg-[#FAF8F5] px-2 py-1 text-[11px] text-[#44403C]">
                              {it.quantity}× {it.name} (₹{it.lineTotal})
                            </span>
                          ))}
                      </div>
                      {order.rejectionReason && (
                        <p className="mt-2 text-xs text-[#B91C1C]">
                          Rejection reason: {order.rejectionReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {order.status === "PLACED" && (
                        <>
                          <button
                            type="button"
                            disabled={busyKey === order.id}
                            onClick={() => void handleOrderAction(order.id, "ACCEPT")}
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === order.id}
                            onClick={() => {
                              setRejectOrderId(order.id);
                              setRejectReason("");
                            }}
                            className="rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs font-bold text-[#B91C1C] hover:bg-rose-600 hover:text-white"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {(order.status === "ACCEPTED" || order.status === "CONFIRMED") && (
                        <button
                          type="button"
                          disabled={busyKey === order.id}
                          onClick={() => void handleOrderAction(order.id, "MARK_PREPARING")}
                          className="rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#EA580C]"
                        >
                          Mark Preparing
                        </button>
                      )}
                      {order.status === "PREPARING" && (
                        <button
                          type="button"
                          disabled={busyKey === order.id}
                          onClick={() => void handleOrderAction(order.id, "MARK_READY_FOR_PICKUP")}
                          className="rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#FFEDD5]"
                        >
                          Ready for Pickup
                        </button>
                      )}
                      {order.status === "READY_FOR_PICKUP" && (
                        <button
                          type="button"
                          disabled={busyKey === order.id}
                          onClick={() => void handleOrderAction(order.id, "MARK_HANDED_TO_RIDER")}
                          className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-[#1C1917] hover:bg-blue-500"
                        >
                          Handed to Rider
                        </button>
                      )}
                      {(order.status === "HANDED_TO_RIDER" || order.status === "OUT_FOR_DELIVERY") && (
                        <button
                          type="button"
                          disabled={busyKey === order.id}
                          onClick={() => void handleOrderAction(order.id, "MARK_DELIVERED")}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          Mark Delivered
                        </button>
                      )}
                    </div>
                  </div>

                  {rejectOrderId === order.id && (
                    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 sm:flex-row">
                      <input
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Mandatory rejection reason..."
                        className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleOrderAction(order.id, "REJECT", rejectReason)}
                        className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectOrderId(null)}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs text-[#44403C]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* 3. MENU MANAGEMENT */}
        {section === "menu" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#57534E]">
                {dishes.length} dishes · Archiving hides dishes from customers while preserving historical orders.
              </p>
              {memberRole !== "STAFF" && (
                <button
                  type="button"
                  onClick={() => setNewDishOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#EA580C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Dish
                </button>
              )}
            </div>

            {newDishOpen && (
              <form
                onSubmit={handleCreateDish}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-4 sm:grid-cols-6"
              >
                <input
                  required
                  value={newDishName}
                  onChange={(e) => setNewDishName(e.target.value)}
                  placeholder="Dish name"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] sm:col-span-2"
                />
                <input
                  required
                  value={newDishCat}
                  onChange={(e) => setNewDishCat(e.target.value)}
                  placeholder="Category"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                />
                <input
                  required
                  type="number"
                  min={10}
                  max={50000}
                  value={newDishPrice}
                  onChange={(e) => setNewDishPrice(Number(e.target.value))}
                  placeholder="₹ Price"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                />
                <select
                  value={newDishVeg}
                  onChange={(e) => setNewDishVeg(e.target.value as "veg" | "egg" | "nonveg")}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                >
                  <option value="veg">Veg</option>
                  <option value="egg">Egg</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
                <button
                  type="submit"
                  disabled={busyKey === "create-dish"}
                  className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  Save Dish
                </button>
                <input
                  value={newDishAllergens}
                  onChange={(e) => setNewDishAllergens(e.target.value)}
                  placeholder="Allergens (comma-separated: dairy, peanut)"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] sm:col-span-4"
                />
                <label className="flex items-center gap-2 text-xs text-[#44403C] sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={newDishJain}
                    disabled={newDishVeg !== "veg"}
                    onChange={(e) => setNewDishJain(e.target.checked)}
                  />
                  Jain Friendly (veg only)
                </label>
              </form>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {dishes.map((dish) => (
                <div
                  key={dish.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#1C1917]">{dish.name}</span>
                      <span className="rounded bg-[#F3EFE9] px-2 py-0.5 text-[10px] text-[#44403C]">
                        {dish.vegType}
                      </span>
                      {dish.jainFriendly && (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-[#15803D]">
                          Jain
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#57534E]">
                      ₹{dish.price} · {dish.category} · {dish.prepMinutes}m
                      {dish.allergens.length > 0 && ` · Allergens: ${dish.allergens.join(", ")}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === dish.id}
                      onClick={() => void handleToggleDish(dish)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        dish.isAvailable
                          ? "bg-emerald-500/15 text-[#15803D] hover:bg-emerald-500/25"
                          : "bg-[#F3EFE9] text-[#57534E] hover:text-[#1C1917]"
                      }`}
                    >
                      {dish.isAvailable ? "Available" : "Paused"}
                    </button>
                    {memberRole !== "STAFF" && (
                      <button
                        type="button"
                        disabled={busyKey === dish.id}
                        onClick={() => void handleArchiveDish(dish)}
                        title="Archive dish"
                        className="rounded-lg border border-[var(--border-hairline)] p-1.5 text-[#57534E] hover:border-rose-500/40 hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. ANALYTICS */}
        {section === "analytics" && (
          memberRole === "STAFF" && !isDemoMode ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6">
              <h2 className="text-base font-bold text-[#1C1917]">Kitchen Analytics</h2>
              <p className="mt-3 text-xs text-[#57534E]">
                Financial analytics are restricted to OWNER and MANAGER roles.
              </p>
            </div>
          ) : (
            <PartnerAnalyticsDashboard
              restaurantName={profile?.name ?? "The Urban Tandoor"}
              orders={orders.map((o) => ({
                id: o.id,
                status: o.status,
                customerId: (o as unknown as { customerId?: string }).customerId,
                customerName: (o as unknown as { customerName?: string }).customerName,
                items: o.items.map((it) => ({
                  dishId: (it as { dishId?: string }).dishId ?? it.name,
                  category: (it as { category?: string }).category,
                  ...it,
                })),
                totalAmount: o.totalAmount,
                discountInr: (o as unknown as { discountInr?: number }).discountInr,
                refundInr: (o as unknown as { refundInr?: number }).refundInr,
                prepMinutes: (o as unknown as { prepMinutes?: number }).prepMinutes,
                timestamps: { createdAt: o.timestamps.createdAt ?? new Date().toISOString() },
              }))}
              reviews={
                isDemoMode
                  ? demoReviews
                  : (reviewsData?.reviews ?? []).map((r) => ({
                      id: r.id,
                      customerName: r.authorName,
                      orderRef: r.orderId,
                      rating: r.rating,
                      comment: r.comment,
                      ownerReply: r.ownerReply,
                      createdAt: r.createdAt,
                    }))
              }
              dishes={dishes.map((d) => ({
                id: d.id,
                name: d.name,
                category: d.category,
                rating: 4.6,
              }))}
              commissionBps={Number(demoCustomMeta.commissionBps ?? 1800)}
              isDemoMode={isDemoMode}
            />
          )
        )}

        {/* 5. REVIEWS */}
        {section === "reviews" && (
          <div className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C1917]">Customer Reviews</h2>
              {reviewsData && reviewsData.summary.totalReviews > 0 && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-[#15803D]">
                  ★ {reviewsData.summary.averageRating.toFixed(1)} ({reviewsData.summary.totalReviews} verified)
                </span>
              )}
            </div>
            {isDemoMode ? (
              demoReviews.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-6 text-center text-xs text-[#57534E]">
                  No demo reviews loaded.
                </div>
              ) : (
                <div className="space-y-3">
                  {demoReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#1C1917]">{rev.customerName}</p>
                          <p className="font-mono text-[10px] text-[#78716C]">
                            {rev.orderRef} {rev.dishName ? `· ${rev.dishName}` : ""} ·{" "}
                            {new Date(rev.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#15803D]">
                          ★ {rev.rating}
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C]">{rev.comment}</p>
                      {rev.ownerReply ? (
                        <div className="rounded-lg border-l-2 border-orange-500 bg-[#FFFFFF] px-3 py-2 text-xs text-[#44403C]">
                          <span className="font-semibold text-[#1C1917]">Your Demo Reply: </span>
                          {rev.ownerReply}
                        </div>
                      ) : (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const reply = (replyDrafts[rev.id] ?? "").trim();
                            if (reply.length < 2) return;
                            const nextReviews = demoReviews.map((r) =>
                              r.id === rev.id ? { ...r, ownerReply: reply } : r,
                            );
                            setDemoReviews(nextReviews);
                            await patchDemoState({
                              ordersState: { orders },
                              customMeta: demoCustomMeta,
                              dishOverrides: demoDishOverrides,
                            });
                            setToast({ type: "ok", msg: "Demo review reply saved locally." });
                          }}
                          className="flex gap-2 pt-1"
                        >
                          <input
                            value={replyDrafts[rev.id] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                            }
                            placeholder="Write a demo restaurant reply…"
                            className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#1C1917] outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#C2410C]"
                          >
                            Reply
                          </button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : !reviewsData || reviewsData.reviews.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[#FAF8F5] p-8 text-center">
                <MessageSquare className="mx-auto h-8 w-8 text-[#78716C]" />
                <p className="mt-2 text-xs text-[#57534E]">
                  No verified customer reviews yet. Reviews appear once customers rate their DELIVERED orders.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {reviewsData.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#1C1917]">{rev.authorName}</p>
                        <p className="font-mono text-[10px] text-[#78716C]">Order {rev.orderId}</p>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#15803D]">
                        ★ {rev.rating}
                      </span>
                    </div>
                    <p className="text-xs text-[#44403C]">{rev.comment}</p>
                    {rev.ownerReply ? (
                      <div className="rounded-lg border-l-2 border-orange-500 bg-[#FFFFFF] px-3 py-2 text-xs text-[#44403C]">
                        <span className="font-semibold text-white">Your Reply: </span>
                        {rev.ownerReply}
                      </div>
                    ) : (
                      (memberRole === "OWNER" || memberRole === "MANAGER") && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!restaurantId) return;
                            const reply = (replyDrafts[rev.id] ?? "").trim();
                            if (reply.length < 2) return;
                            setBusyKey(`reply:${rev.id}`);
                            try {
                              const res = await fetch(
                                `/api/partner/restaurants/${restaurantId}/reviews/${rev.id}/reply`,
                                {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ reply }),
                                },
                              );
                              if (res.ok) {
                                setToast({ type: "ok", msg: "Reply posted." });
                                await loadRealPartner();
                              } else {
                                const err = (await res.json()) as { message?: string };
                                setToast({ type: "err", msg: err.message ?? "Failed to post reply." });
                              }
                            } finally {
                              setBusyKey(null);
                            }
                          }}
                          className="flex gap-2 pt-1"
                        >
                          <input
                            value={replyDrafts[rev.id] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                            }
                            placeholder="Write an official restaurant reply…"
                            className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#1C1917] outline-none focus:border-orange-500"
                          />
                          <button
                            type="submit"
                            disabled={busyKey === `reply:${rev.id}`}
                            className="rounded-lg bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </form>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 6. EARNINGS & SETTLEMENTS */}
        {section === "earnings" && (
          <div className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C1917]">Earnings &amp; Settlements</h2>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] font-bold text-[#B45309]">
                Simulated Ledger · No Real Payouts
              </span>
            </div>
            {isDemoMode ? (
              (() => {
                const demoReport = computePartnerAnalytics({
                  orders: orders.map((o) => ({
                    id: o.id,
                    status: o.status,
                    items: o.items.map((it) => ({
                      dishId: (it as { dishId?: string }).dishId ?? it.name,
                      category: (it as { category?: string }).category,
                      ...it,
                    })),
                    totalAmount: o.totalAmount,
                    discountInr: (o as unknown as { discountInr?: number }).discountInr,
                    refundInr: (o as unknown as { refundInr?: number }).refundInr,
                    timestamps: { createdAt: o.timestamps.createdAt ?? new Date().toISOString() },
                  })),
                  reviews: demoReviews,
                  period: "90d",
                });
                const withdrawals = Array.isArray(demoCustomMeta.simulatedWithdrawals)
                  ? (demoCustomMeta.simulatedWithdrawals as Array<{
                      id: string;
                      amountInr: number;
                      destination: string;
                      status: string;
                      createdAt: string;
                    }>)
                  : [];
                const withdrawnTotalInr = withdrawals.reduce(
                  (sum, w) => sum + (Number(w.amountInr) || 0),
                  0,
                );
                const availableToWithdrawInr = Math.max(
                  0,
                  demoReport.revenue.netRevenueInr - withdrawnTotalInr,
                );
                return (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <p className="text-[11px] text-[#57534E]">Gross Sales</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#1C1917]">₹{demoReport.revenue.grossSalesInr}</p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <p className="text-[11px] text-[#57534E]">Commission (18%)</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#B45309]">-₹{demoReport.revenue.commissionInr}</p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <p className="text-[11px] text-[#57534E]">Discounts &amp; Refunds</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#B91C1C]">
                          -₹{demoReport.revenue.discountsInr + demoReport.revenue.refundsInr}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <p className="text-[11px] text-[#57534E]">Net Earnings</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#1C1917]">₹{demoReport.revenue.netRevenueInr}</p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <p className="text-[11px] text-[#57534E]">Withdrawn (Sim)</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#57534E]">₹{withdrawnTotalInr}</p>
                      </div>
                      <div className="rounded-xl border border-[#15803D]/25 bg-[#F0FDF4] p-3">
                        <p className="text-[11px] font-semibold text-[#15803D]">Available to Withdraw</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#15803D]">₹{availableToWithdrawInr}</p>
                      </div>
                    </div>

                    {/* Withdraw Earnings Form (Simulated Demo Ledger) */}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const amt = Math.round(Number(withdrawAmount));
                        if (!Number.isFinite(amt) || amt < 1 || amt > availableToWithdrawInr) {
                          setToast({
                            type: "err",
                            msg: `Enter an amount between ₹1 and ₹${availableToWithdrawInr}.`,
                          });
                          return;
                        }
                        const entry = {
                          id: `SIM-WD-${Date.now().toString().slice(-5)}`,
                          amountInr: amt,
                          destination: withdrawDest,
                          status: "SIMULATED_SETTLED",
                          createdAt: new Date().toISOString(),
                        };
                        const nextMeta = {
                          ...demoCustomMeta,
                          simulatedWithdrawals: [entry, ...withdrawals],
                        };
                        setBusyKey("demo-withdraw");
                        try {
                          const ok = await patchDemoState({
                            customMeta: nextMeta,
                            ordersState: { orders },
                            dishOverrides: demoDishOverrides,
                          });
                          if (ok) {
                            setDemoCustomMeta(nextMeta);
                            setWithdrawAmount("");
                            setToast({
                              type: "ok",
                              msg: `Simulated withdrawal of ₹${amt} recorded (${entry.id}). No real bank transfer occurred.`,
                            });
                          }
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#1C1917]">
                            Withdraw Earnings (Simulated)
                          </h3>
                          <p className="text-[11px] text-[#57534E]">
                            Test payout allocation inside the Demo Sandbox. No real money or bank transfer is executed.
                          </p>
                        </div>
                        {availableToWithdrawInr > 0 && (
                          <button
                            type="button"
                            onClick={() => setWithdrawAmount(String(availableToWithdrawInr))}
                            className="rounded-lg border border-[#EA580C]/30 bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-bold text-[#EA580C] hover:bg-[#FFEDD5]"
                          >
                            Use Full Balance (₹{availableToWithdrawInr})
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] text-[#57534E]">Amount (₹)</label>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, availableToWithdrawInr)}
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(e.target.value)}
                            placeholder={`Max ₹${availableToWithdrawInr}`}
                            required
                            className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1C1917] outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#57534E]">Payout Destination (Simulated)</label>
                          <select
                            value={withdrawDest}
                            onChange={(e) => setWithdrawDest(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1C1917] outline-none"
                          >
                            <option value="Demo Bank Account •••• 4821">Demo Bank Account •••• 4821</option>
                            <option value="Demo UPI · kitchen@okdemo">Demo UPI · kitchen@okdemo</option>
                          </select>
                        </div>
                        <div className="flex items-end">
                          <button
                            type="submit"
                            disabled={busyKey === "demo-withdraw" || availableToWithdrawInr <= 0}
                            className="w-full min-h-[38px] rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
                          >
                            {busyKey === "demo-withdraw" ? "Processing…" : "Withdraw Earnings"}
                          </button>
                        </div>
                      </div>
                    </form>

                    {withdrawals.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-[#1C1917]">
                          Simulated Withdrawal History
                        </h4>
                        {withdrawals.map((w) => (
                          <div
                            key={w.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-mono font-bold text-[#1C1917]">
                                {w.id} · ₹{w.amountInr}
                              </p>
                              <p className="text-[11px] text-[#57534E]">
                                {w.destination} · {new Date(w.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                              {w.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-[11px] font-semibold text-[#B45309]">
                      SIMULATED LEDGER — NO REAL PAYOUTS · Derived deterministically from demo orders.
                    </p>
                  </div>
                );
              })()
            ) : memberRole === "STAFF" || !analytics ? (
              <p className="text-xs text-[#57534E]">
                Settlement ledgers are restricted to OWNER and MANAGER roles.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#FAF8F5] p-4">
                    <p className="text-xs text-[#57534E]">Net Restaurant Earnings</p>
                    <p className="mt-1 text-xl font-bold text-[#1C1917]">
                      {paiseToInr(analytics.ledger.netRestaurantEarningsPaise)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FAF8F5] p-4">
                    <p className="text-xs text-[#57534E]">Simulated Paid</p>
                    <p className="mt-1 text-xl font-bold text-[#15803D]">
                      {paiseToInr(analytics.ledger.paidSettlementsPaise)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FAF8F5] p-4">
                    <p className="text-xs text-[#57534E]">Pending Settlement</p>
                    <p className="mt-1 text-xl font-bold text-[#EA580C]">
                      {paiseToInr(analytics.ledger.pendingSettlementPaise)}
                    </p>
                  </div>
                </div>
                {memberRole === "OWNER" &&
                  BigInt(analytics.ledger.pendingSettlementPaise || "0") > 0n && (
                    <button
                      type="button"
                      disabled={busyKey === "real-withdraw"}
                      onClick={async () => {
                        if (!restaurantId) return;
                        setBusyKey("real-withdraw");
                        try {
                          const res = await fetch(
                            `/api/partner/restaurants/${restaurantId}/withdraw`,
                            { method: "POST" },
                          );
                          const data = (await res.json()) as {
                            message?: string;
                            settlement?: { id: string };
                          };
                          if (!res.ok) {
                            setToast({
                              type: "err",
                              msg: data.message ?? "Could not request settlement.",
                            });
                          } else {
                            setToast({
                              type: "ok",
                              msg: `Settlement ${data.settlement?.id ?? ""} queued (Simulated Ledger · Pending Payout Provider).`,
                            });
                            await loadRealPartner();
                          }
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="min-h-[40px] rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
                    >
                      {busyKey === "real-withdraw"
                        ? "Requesting…"
                        : "Request Settlement Payout (Simulated)"}
                    </button>
                  )}
              </div>
            )}
          </div>
        )}

        {/* 7. RESTAURANT PROFILE */}
        {section === "profile" && (
          <form
            onSubmit={handleSaveProfile}
            className="max-w-2xl space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6"
          >
            <h2 className="text-base font-bold text-[#1C1917]">Restaurant Profile</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#57534E]">Name</label>
                <input
                  required
                  disabled={memberRole === "STAFF"}
                  value={profDraft.name}
                  onChange={(e) => setProfDraft((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#57534E]">Phone</label>
                <input
                  disabled={memberRole === "STAFF"}
                  value={profDraft.phone}
                  onChange={(e) => setProfDraft((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#57534E]">Cuisine</label>
                <input
                  required
                  disabled={memberRole === "STAFF"}
                  value={profDraft.cuisine}
                  onChange={(e) => setProfDraft((p) => ({ ...p, cuisine: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#57534E]">Operating Hours (HH:MM-HH:MM)</label>
                <input
                  required
                  disabled={memberRole === "STAFF"}
                  value={profDraft.openHours}
                  onChange={(e) => setProfDraft((p) => ({ ...p, openHours: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#57534E]">Address</label>
              <input
                disabled={memberRole === "STAFF"}
                value={profDraft.address}
                onChange={(e) => setProfDraft((p) => ({ ...p, address: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#57534E]">Description</label>
              <textarea
                rows={2}
                disabled={memberRole === "STAFF"}
                value={profDraft.description}
                onChange={(e) => setProfDraft((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] disabled:opacity-60"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#44403C]">
              <input
                type="checkbox"
                disabled={memberRole === "STAFF"}
                checked={profDraft.isOpen}
                onChange={(e) => setProfDraft((p) => ({ ...p, isOpen: e.target.checked }))}
              />
              Kitchen currently open for orders
            </label>
            {memberRole !== "STAFF" ? (
              <button
                type="submit"
                disabled={busyKey === "save-profile"}
                className="rounded-xl bg-[#EA580C] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#EA580C]"
              >
                Save Profile Changes
              </button>
            ) : (
              <p className="text-xs text-[#78716C]">Read-only for STAFF role.</p>
            )}
          </form>
        )}

        {/* 8. SETTINGS */}
        {section === "settings" && (
          <div className="max-w-xl space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6 text-xs">
            <h2 className="text-base font-bold text-[#1C1917]">Console Settings</h2>
            <p className="text-[#57534E]">
              Environment: <strong className="text-[#1C1917]">{isDemoMode ? "Isolated Partner Demo Sandbox" : "Live Restaurant Member"}</strong>
            </p>
            <p className="text-[#57534E]">
              Assigned Role: <strong className="text-[#1C1917]">{memberRole}</strong>
            </p>
            {isDemoMode && demoExpiresAt && (
              <p className="text-[#57534E]">
                Demo Session Expires: <strong className="text-[#1C1917]">{new Date(demoExpiresAt).toLocaleString()}</strong>
              </p>
            )}
            <div className="flex flex-wrap gap-3 pt-2">
              {isDemoMode && (
                <button
                  type="button"
                  onClick={() => void handleResetDemo()}
                  className="rounded-xl border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2 font-bold text-[#C2410C] hover:bg-[#FFEDD5]/30"
                >
                  Reset Demo Sandbox
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="rounded-xl border border-rose-500/40 px-4 py-2 font-bold text-[#B91C1C] hover:bg-rose-950/40"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function PartnerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-[#57534E]">
          Loading Partner Console...
        </div>
      }
    >
      <PartnerDashboardInner />
    </Suspense>
  );
}
