"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  Navigation,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBasket,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { GenieWaiterInline } from "@/components/GenieWaiterLoader";
import {
  LiveOrderTracking,
  type TrackingFoodOrder,
  type TrackingGroceryOrder,
} from "@/components/LiveOrderTracking";
import { OrderReviewForm } from "@/components/OrderReviewForm";
import type { OrderRecord } from "@/types/twiggy";

interface GroceryOrderRecord {
  id: string;
  deliveryAddress: string;
  instructions: string | null;
  contactName: string;
  paymentMethod: string;
  status: string;
  etaMinutes: number;
  etaLabel: string;
  payableInr: number;
  walletUsedInr: number;
  discountInr: number;
  couponCode: string | null;
  createdAt: string;
  items: Array<{
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    lineTotalInr: number;
  }>;
}

type UnifiedOrder =
  | {
      kind: "food";
      id: string;
      status: string;
      isActive: boolean;
      title: string;
      totalInr: number;
      etaMinutes: number;
      remainingEtaMinutes: number;
      deliveryAddress: string;
      paymentMethod: string;
      createdAt: string;
      itemsSummary: string;
      raw: OrderRecord;
    }
  | {
      kind: "grocery";
      id: string;
      status: string;
      isActive: boolean;
      title: string;
      totalInr: number;
      etaMinutes: number;
      remainingEtaMinutes: number;
      deliveryAddress: string;
      paymentMethod: string;
      createdAt: string;
      itemsSummary: string;
      raw: GroceryOrderRecord;
    };

const TERMINAL_STATUSES = new Set(["DELIVERED", "CANCELLED"]);
const CANCELLABLE_FOOD_STATUSES = new Set([
  "PLACED",
  "CONFIRMED",
  "ACCEPTED",
  "PREPARING",
]);

function formatOrderDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function statusPillClasses(status: string): string {
  if (status === "CANCELLED") {
    return "border-red-200 bg-red-50 text-red-700";
  }
  if (status === "DELIVERED") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  return "border-orange-200 bg-orange-50 text-[#EA580C]";
}

function statusLabel(status: string): string {
  switch (status) {
    case "PLACED":
      return "Placed";
    case "CONFIRMED":
    case "ACCEPTED":
      return "Confirmed";
    case "PACKED":
      return "Packed";
    case "PREPARING":
      return "Preparing";
    case "READY_FOR_PICKUP":
      return "Ready";
    case "HANDED_TO_RIDER":
    case "OUT_FOR_DELIVERY":
      return "Out for Delivery";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

function OrdersHubInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "history" ? "history" : "active";
  const requestedOrderId = searchParams.get("orderId");

  const [tab, setTab] = useState<"active" | "history">(initialTab);
  const [foodOrders, setFoodOrders] = useState<OrderRecord[]>([]);
  const [groceryOrders, setGroceryOrders] = useState<GroceryOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedActiveId, setSelectedActiveId] = useState<string | null>(
    requestedOrderId,
  );
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "delivered" | "cancelled" | "food" | "grocery"
  >("all");
  const [historySearch, setHistorySearch] = useState("");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  const fetchOrders = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const [fRes, gRes] = await Promise.all([
        fetch("/api/commerce/orders", { cache: "no-store" }),
        fetch("/api/grocery/orders", { cache: "no-store" }),
      ]);
      if (fRes.status === 401 || gRes.status === 401) {
        router.replace("/login");
        return;
      }
      if (fRes.ok) {
        const fData = (await fRes.json()) as { orders?: OrderRecord[] };
        setFoodOrders(fData.orders ?? []);
      }
      if (gRes.ok) {
        const gData = (await gRes.json()) as { orders?: GroceryOrderRecord[] };
        setGroceryOrders(gData.orders ?? []);
      }
      if (!fRes.ok && !gRes.ok) {
        setError("Could not load your orders right now. Please retry.");
      }
    } catch {
      setError("Network error while loading orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void fetchOrders(false);
  }, [fetchOrders]);

  useEffect(() => {
    const onUpdated = () => void fetchOrders(false);
    window.addEventListener("twiggy:commerce-updated", onUpdated);
    return () =>
      window.removeEventListener("twiggy:commerce-updated", onUpdated);
  }, [fetchOrders]);

  const allOrders = useMemo<UnifiedOrder[]>(() => {
    const foods: UnifiedOrder[] = foodOrders.map((o) => {
      const itemsSummary = Array.isArray(o.items)
        ? o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")
        : "";
      return {
        kind: "food",
        id: o.order_id,
        status: o.status,
        isActive: !TERMINAL_STATUSES.has(o.status),
        title: o.restaurant?.name ?? "Restaurant",
        totalInr: o.totalAmount,
        etaMinutes: o.etaMinutes,
        remainingEtaMinutes: o.remainingEtaMinutes ?? o.etaMinutes,
        deliveryAddress: o.deliveryAddress,
        paymentMethod: "ONLINE",
        createdAt: o.createdAt,
        itemsSummary,
        raw: o,
      };
    });

    const groceries: UnifiedOrder[] = groceryOrders.map((o) => {
      const itemsSummary = (o.items ?? [])
        .map((i) => `${i.quantity}× ${i.productName}`)
        .join(", ");
      return {
        kind: "grocery",
        id: o.id,
        status: o.status,
        isActive: !TERMINAL_STATUSES.has(o.status),
        title: "Genie Grocery",
        totalInr: o.payableInr,
        etaMinutes: o.etaMinutes,
        remainingEtaMinutes: TERMINAL_STATUSES.has(o.status) ? 0 : o.etaMinutes,
        deliveryAddress: o.deliveryAddress,
        paymentMethod: o.paymentMethod,
        createdAt: o.createdAt,
        itemsSummary,
        raw: o,
      };
    });

    return [...foods, ...groceries].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [foodOrders, groceryOrders]);

  const activeOrders = useMemo(
    () => allOrders.filter((o) => o.isActive),
    [allOrders],
  );
  const historyOrders = useMemo(
    () => allOrders.filter((o) => !o.isActive),
    [allOrders],
  );

  // Periodic refresh while active orders exist
  useEffect(() => {
    if (activeOrders.length === 0) return;
    const id = window.setInterval(() => void fetchOrders(false), 30000);
    return () => window.clearInterval(id);
  }, [activeOrders.length, fetchOrders]);

  // Keep selected active order valid
  useEffect(() => {
    if (activeOrders.length === 0) {
      setSelectedActiveId(null);
      return;
    }
    if (!selectedActiveId || !activeOrders.some((o) => o.id === selectedActiveId)) {
      setSelectedActiveId(activeOrders[0].id);
    }
  }, [activeOrders, selectedActiveId]);

  const selectedActive = useMemo(
    () => activeOrders.find((o) => o.id === selectedActiveId) ?? activeOrders[0] ?? null,
    [activeOrders, selectedActiveId],
  );

  const historyStats = useMemo(() => {
    const delivered = historyOrders.filter((o) => o.status === "DELIVERED");
    const cancelled = historyOrders.filter((o) => o.status === "CANCELLED");
    const totalSpent = delivered.reduce((s, o) => s + o.totalInr, 0);
    return {
      total: historyOrders.length,
      delivered: delivered.length,
      cancelled: cancelled.length,
      totalSpent,
    };
  }, [historyOrders]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historyOrders.filter((o) => {
      if (historyFilter === "delivered" && o.status !== "DELIVERED") return false;
      if (historyFilter === "cancelled" && o.status !== "CANCELLED") return false;
      if (historyFilter === "food" && o.kind !== "food") return false;
      if (historyFilter === "grocery" && o.kind !== "grocery") return false;
      if (q) {
        const hay = `${o.id} ${o.title} ${o.itemsSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [historyOrders, historyFilter, historySearch]);

  const handleCancelFood = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch("/api/commerce/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, reason: "Cancelled by user" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? "Could not cancel order.");
        return;
      }
      showToast("Restaurant order cancelled.");
      await fetchOrders(false);
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelGrocery = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch("/api/grocery/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? "Could not cancel grocery order.");
        return;
      }
      showToast("Grocery order cancelled & refunded to demo wallet.");
      await fetchOrders(false);
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
    } finally {
      setBusyId(null);
    }
  };

  const handleReorder = async (order: UnifiedOrder) => {
    setBusyId(order.id);
    setError(null);
    try {
      if (order.kind === "food") {
        let added = 0;
        for (const it of order.raw.items ?? []) {
          const res = await fetch("/api/commerce/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dishId: it.dishId,
              quantity: Math.max(1, Math.min(20, it.quantity)),
            }),
          });
          if (res.ok) added += 1;
        }
        if (added === 0) {
          setError("These dishes are currently unavailable to reorder.");
          return;
        }
      } else {
        let added = 0;
        for (const it of order.raw.items ?? []) {
          const res = await fetch("/api/grocery/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              productId: it.productId,
              quantity: Math.max(1, Math.min(20, it.quantity)),
            }),
          });
          if (res.ok) added += 1;
        }
        if (added === 0) {
          setError("These grocery items are currently unavailable to reorder.");
          return;
        }
      }
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
      router.push("/checkout");
    } finally {
      setBusyId(null);
    }
  };

  const trackingProps = useMemo<{
    foodOrder: TrackingFoodOrder | null;
    groceryOrder: TrackingGroceryOrder | null;
    paymentLabel: string;
    deliveryAddress: string;
  }>(() => {
    if (!selectedActive) {
      return {
        foodOrder: null,
        groceryOrder: null,
        paymentLabel: "UPI",
        deliveryAddress: "",
      };
    }
    if (selectedActive.kind === "food") {
      return {
        foodOrder: {
          id: selectedActive.id,
          restaurantName: selectedActive.title,
          totalAmount: selectedActive.totalInr,
          etaMinutes: Math.max(1, selectedActive.remainingEtaMinutes),
          status: selectedActive.status,
          deliveryAddress: selectedActive.deliveryAddress,
          subOrders: [
            {
              id: selectedActive.id,
              restaurantName: selectedActive.title,
              totalAmount: selectedActive.totalInr,
              etaMinutes: Math.max(1, selectedActive.remainingEtaMinutes),
              itemsSummary: selectedActive.itemsSummary,
            },
          ],
        },
        groceryOrder: null,
        paymentLabel: "UPI",
        deliveryAddress: selectedActive.deliveryAddress,
      };
    }
    return {
      foodOrder: null,
      groceryOrder: {
        id: selectedActive.id,
        status: selectedActive.status,
        etaLabel: selectedActive.raw.etaLabel,
        payableInr: selectedActive.raw.payableInr,
        walletUsedInr: selectedActive.raw.walletUsedInr,
        discountInr: selectedActive.raw.discountInr,
        couponCode: selectedActive.raw.couponCode,
        deliveryAddress: selectedActive.raw.deliveryAddress,
        paymentMethod: selectedActive.raw.paymentMethod,
        items: selectedActive.raw.items,
      },
      paymentLabel: selectedActive.raw.paymentMethod,
      deliveryAddress: selectedActive.deliveryAddress,
    };
  }, [selectedActive]);

  return (
    <div className="min-h-screen bg-[#F1F1F6] text-[#282C3F]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[#E9E9EB] bg-white/95 shadow-[0_1px_4px_rgba(40,44,63,0.04)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#282C3F] transition hover:bg-gray-100 sm:text-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Storefront</span>
          </Link>

          <div className="flex items-center gap-2">
            <h1 className="font-serif text-base font-bold text-[#282C3F] sm:text-lg">
              Your Orders
            </h1>
            {activeOrders.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-[#1BA672]">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-[#1BA672]" />
                {activeOrders.length} LIVE
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchOrders(true)}
              aria-label="Refresh orders"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9E9EB] bg-white text-[#686B78] transition hover:bg-gray-50 hover:text-[#282C3F]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
            <Link
              href="/grocery"
              className="hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#FC8019] transition hover:bg-orange-50 sm:inline-flex sm:text-sm"
            >
              Grocery →
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3 py-5 pb-24 sm:px-6">
        {/* Primary Tabs: Active (Your Orders) vs Order History */}
        <div className="mb-5 flex rounded-2xl border border-[#E9E9EB] bg-white p-1 shadow-[0_2px_10px_rgba(40,44,63,0.04)]">
          <button
            type="button"
            onClick={() => setTab("active")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm ${
              tab === "active"
                ? "bg-[#282C3F] text-white shadow-xs"
                : "text-[#686B78] hover:bg-gray-50 hover:text-[#282C3F]"
            }`}
          >
            <Navigation className="h-4 w-4" />
            <span>Your Orders</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                tab === "active"
                  ? "bg-white/20 text-white"
                  : "bg-orange-50 text-[#FC8019]"
              }`}
            >
              {activeOrders.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab("history")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition sm:text-sm ${
              tab === "history"
                ? "bg-[#282C3F] text-white shadow-xs"
                : "text-[#686B78] hover:bg-gray-50 hover:text-[#282C3F]"
            }`}
          >
            <History className="h-4 w-4" />
            <span>Order History</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                tab === "history"
                  ? "bg-white/20 text-white"
                  : "bg-gray-100 text-[#686B78]"
              }`}
            >
              {historyOrders.length}
            </span>
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <GenieWaiterInline label="Warming up your orders & live map..." />
        ) : tab === "active" ? (
          activeOrders.length === 0 ? (
            <div className="rounded-2xl border border-[#E9E9EB] bg-white px-6 py-16 text-center shadow-[0_4px_18px_rgba(40,44,63,0.04)]">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-orange-50 text-[#FC8019]">
                <Package className="h-7 w-7" />
              </div>
              <h2 className="font-serif text-xl font-bold text-[#282C3F]">
                No active orders right now
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-xs text-[#686B78] sm:text-sm">
                Once you place a restaurant or grocery order, live driver tracking,
                route maps, and ETA updates will appear right here.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/"
                  className="rounded-xl bg-[#FC8019] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#EA580C] sm:text-sm"
                >
                  Browse Restaurants
                </Link>
                <Link
                  href="/grocery"
                  className="rounded-xl border border-[#E9E9EB] bg-white px-5 py-2.5 text-xs font-bold text-[#282C3F] transition hover:border-[#1BA672] hover:text-[#1BA672] sm:text-sm"
                >
                  Shop Groceries
                </Link>
                {historyOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("history")}
                    className="rounded-xl border border-[#E9E9EB] bg-gray-50 px-5 py-2.5 text-xs font-bold text-[#686B78] transition hover:text-[#282C3F] sm:text-sm"
                  >
                    View Order History ({historyOrders.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Active Order Switcher (supports tracking multiple placed orders) */}
              {activeOrders.length > 1 && (
                <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                  {activeOrders.map((ord) => {
                    const selected = ord.id === selectedActive?.id;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => setSelectedActiveId(ord.id)}
                        className={`flex min-w-[210px] shrink-0 flex-col rounded-2xl border p-3 text-left transition ${
                          selected
                            ? "border-[#FC8019] bg-white shadow-[0_4px_14px_rgba(252,128,25,0.16)]"
                            : "border-[#E9E9EB] bg-white/80 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#686B78]">
                            {ord.kind === "food" ? (
                              <UtensilsCrossed className="h-3 w-3 text-[#FC8019]" />
                            ) : (
                              <ShoppingBasket className="h-3 w-3 text-[#1BA672]" />
                            )}
                            {ord.kind}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusPillClasses(ord.status)}`}
                          >
                            {statusLabel(ord.status)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-[#282C3F]">
                          {ord.title}
                        </p>
                        <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-[#686B78]">
                          <span className="font-semibold text-[#282C3F]">
                            ₹{ord.totalInr}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {ord.remainingEtaMinutes}m
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Road-Locked Map + Driver Location + Status Card */}
              <LiveOrderTracking
                foodOrder={trackingProps.foodOrder}
                groceryOrder={trackingProps.groceryOrder}
                paymentLabel={trackingProps.paymentLabel}
                deliveryAddress={trackingProps.deliveryAddress}
                busy={busyId === selectedActive?.id}
                onCancelGrocery={async () => {
                  if (selectedActive?.kind === "grocery") {
                    await handleCancelGrocery(selectedActive.id);
                  }
                }}
              />

              {/* Quick Cancel Button for Cancellable Restaurant Food Orders */}
              {selectedActive?.kind === "food" &&
                CANCELLABLE_FOOD_STATUSES.has(selectedActive.status) && (
                  <div className="mx-1 flex justify-end sm:mx-3">
                    <button
                      type="button"
                      disabled={busyId === selectedActive.id}
                      onClick={() => void handleCancelFood(selectedActive.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      {busyId === selectedActive.id
                        ? "Cancelling..."
                        : `Cancel ${selectedActive.title} Order`}
                    </button>
                  </div>
                )}
            </div>
          )
        ) : (
          /* TAB 2: ORDER HISTORY (Delivered & Cancelled Archive) */
          <div className="space-y-4">
            {/* Stats Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-2xl border border-[#E9E9EB] bg-white p-3.5">
                <p className="text-[11px] font-semibold text-[#686B78]">
                  Total Past Orders
                </p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#282C3F]">
                  {historyStats.total}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E9E9EB] bg-white p-3.5">
                <p className="text-[11px] font-semibold text-[#686B78]">
                  Delivered
                </p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#1BA672]">
                  {historyStats.delivered}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E9E9EB] bg-white p-3.5">
                <p className="text-[11px] font-semibold text-[#686B78]">
                  Cancelled
                </p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-red-600">
                  {historyStats.cancelled}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E9E9EB] bg-white p-3.5">
                <p className="text-[11px] font-semibold text-[#686B78]">
                  Delivered Spend
                </p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#282C3F]">
                  ₹{historyStats.totalSpent.toFixed(0)}
                </p>
              </div>
            </div>

            {/* Search & Filter Chips */}
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E9E9EB] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "delivered", label: "Delivered" },
                    { id: "cancelled", label: "Cancelled" },
                    { id: "food", label: "Food" },
                    { id: "grocery", label: "Grocery" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setHistoryFilter(chip.id)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      historyFilter === chip.id
                        ? "bg-[#282C3F] text-white"
                        : "bg-gray-100 text-[#686B78] hover:bg-gray-200 hover:text-[#282C3F]"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[#E9E9EB] bg-[#F8F8FA] px-3 py-1.5 sm:w-56">
                <Search className="h-3.5 w-3.5 text-[#686B78]" />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search dish, kitchen, ID…"
                  className="w-full bg-transparent text-xs text-[#282C3F] outline-none placeholder:text-[#686B78]"
                />
              </div>
            </div>

            {/* History List */}
            {filteredHistory.length === 0 ? (
              <div className="rounded-2xl border border-[#E9E9EB] bg-white px-6 py-14 text-center">
                <History className="mx-auto mb-2.5 h-9 w-9 text-gray-300" />
                <p className="font-serif text-lg font-bold text-[#282C3F]">
                  No past orders match this filter
                </p>
                <p className="mt-1 text-xs text-[#686B78]">
                  Delivered and cancelled food &amp; grocery orders are archived here
                  automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((ord) => {
                  const expanded = expandedHistoryId === ord.id;
                  const isCancelled = ord.status === "CANCELLED";
                  return (
                    <article
                      key={`${ord.kind}-${ord.id}`}
                      className="overflow-hidden rounded-2xl border border-[#E9E9EB] bg-white shadow-[0_2px_12px_rgba(40,44,63,0.04)]"
                    >
                      <div className="p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                ord.kind === "food"
                                  ? "bg-orange-50 text-[#FC8019]"
                                  : "bg-emerald-50 text-[#1BA672]"
                              }`}
                            >
                              {ord.kind === "food" ? (
                                <UtensilsCrossed className="h-5 w-5" />
                              ) : (
                                <ShoppingBasket className="h-5 w-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-extrabold text-[#282C3F] sm:text-base">
                                {ord.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#686B78]">
                                {formatOrderDate(ord.createdAt)} ·{" "}
                                <span className="font-mono">{ord.id}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusPillClasses(ord.status)}`}
                            >
                              {isCancelled ? (
                                <XCircle className="h-3 w-3" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                              {statusLabel(ord.status)}
                            </span>
                            <span className="font-mono text-sm font-extrabold tabular-nums text-[#282C3F]">
                              ₹{ord.totalInr}
                            </span>
                          </div>
                        </div>

                        <p className="mt-3 line-clamp-2 text-xs text-[#686B78]">
                          {ord.itemsSummary || "Order items recorded"}
                        </p>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E9E9EB] pt-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryId(expanded ? null : ord.id)
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#686B78] transition hover:text-[#282C3F]"
                          >
                            <span>{expanded ? "Hide Receipt" : "View Receipt"}</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                expanded ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            disabled={busyId === ord.id}
                            onClick={() => void handleReorder(ord)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FC8019] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#EA580C] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {busyId === ord.id ? "Adding..." : "Reorder"}
                          </button>
                        </div>
                      </div>

                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden border-t border-[#E9E9EB] bg-[#FAFAFC]"
                          >
                            <div className="space-y-2.5 p-4 text-xs sm:p-5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[#686B78]">
                                Delivered to
                              </p>
                              <p className="text-[#282C3F]">{ord.deliveryAddress}</p>

                              <div className="divide-y divide-[#E9E9EB] rounded-xl border border-[#E9E9EB] bg-white px-3.5">
                                {ord.kind === "food"
                                  ? (ord.raw.items ?? []).map((it) => (
                                      <div
                                        key={it.dishId}
                                        className="flex justify-between py-2"
                                      >
                                        <span>
                                          {it.quantity}× {it.name}
                                        </span>
                                        <span className="font-mono font-semibold">
                                          ₹{it.lineTotal}
                                        </span>
                                      </div>
                                    ))
                                  : (ord.raw.items ?? []).map((it) => (
                                      <div
                                        key={it.productId}
                                        className="flex justify-between py-2"
                                      >
                                        <span>
                                          {it.quantity}× {it.productName} ({it.unit})
                                        </span>
                                        <span className="font-mono font-semibold">
                                          ₹{it.lineTotalInr}
                                        </span>
                                      </div>
                                    ))}
                              </div>

                              {ord.kind === "food" && ord.status === "DELIVERED" && (
                                <div className="pt-2">
                                  <OrderReviewForm
                                    orderId={ord.id}
                                    restaurantName={ord.title}
                                  />
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#282C3F] px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-white to-[#FFFBF7] px-6">
          <div className="w-full max-w-[420px]">
            <GenieWaiterInline label="Gliding your orders in..." />
          </div>
        </div>
      }
    >
      <OrdersHubInner />
    </Suspense>
  );
}
