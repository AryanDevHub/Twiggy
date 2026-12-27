"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { GenieCoPilot } from "@/components/GenieCoPilot";
import type { CartState, OrderRecord } from "@/types/twiggy";

interface GlobalGenieContextValue {
  genieOpen: boolean;
  setGenieOpen: (open: boolean) => void;
  openGenie: () => void;
  triggerHappy: () => void;
  refreshCommerce: () => Promise<void>;
}

const GlobalGenieContext = createContext<GlobalGenieContextValue | null>(null);

export function useGlobalGenie(): GlobalGenieContextValue {
  const ctx = useContext(GlobalGenieContext);
  if (!ctx) {
    throw new Error("useGlobalGenie must be used inside GlobalGenieProvider");
  }
  return ctx;
}

function describeRoute(pathname: string): string {
  if (pathname === "/") return "Restaurant Marketplace Home (browsing kitchens & menus)";
  if (pathname.startsWith("/grocery"))
    return "Genie Grocery Storefront (browsing 10-min pantry & recipe ingredients)";
  if (pathname.startsWith("/checkout"))
    return "Unified Checkout Page (reviewing food + grocery bill, coupons, UPI/Card/COD/Wallet payment, or tracking rider)";
  if (pathname.startsWith("/profile"))
    return "Taste DNA & Personal Intelligence Profile";
  if (pathname.startsWith("/login"))
    return "Sign In / Guest Access Page";
  return `Page ${pathname}`;
}

export function GlobalGenieProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const [genieOpen, setGenieOpen] = useState(false);
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [happySignal, setHappySignal] = useState(0);
  const isPreAuthRoute =
    pathname.startsWith("/login") ||
    pathname.startsWith("/guest") ||
    pathname.startsWith("/partner/apply");
  const [grocerySummary, setGrocerySummary] = useState<{
    itemCount: number;
    payableInr: number;
  } | null>(null);

  const fetchCart = useCallback(async () => {
    try {
      const [foodRes, grocRes] = await Promise.all([
        fetch("/api/commerce/cart", { cache: "no-store" }),
        fetch("/api/grocery/cart", { cache: "no-store" }),
      ]);
      if (foodRes.ok) {
        setCart((await foodRes.json()) as CartState);
      }
      if (grocRes.ok) {
        const g = (await grocRes.json()) as {
          itemCount?: number;
          payableInr?: number;
        };
        setGrocerySummary({
          itemCount: g.itemCount ?? 0,
          payableInr: g.payableInr ?? 0,
        });
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/commerce/orders", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { orders: OrderRecord[] };
        setOrders(data.orders ?? []);
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  const refreshCommerce = useCallback(async () => {
    await Promise.all([fetchCart(), fetchOrders()]);
    window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
  }, [fetchCart, fetchOrders]);

  useEffect(() => {
    if (isPreAuthRoute) return;
    void fetchCart();
    void fetchOrders();
  }, [pathname, isPreAuthRoute, fetchCart, fetchOrders]);

  useEffect(() => {
    const onUpdated = () => {
      void fetchCart();
      void fetchOrders();
    };
    window.addEventListener("twiggy:commerce-updated", onUpdated);
    return () => window.removeEventListener("twiggy:commerce-updated", onUpdated);
  }, [fetchCart, fetchOrders]);

  const handleAddToCart = useCallback(
    async (dishId: string) => {
      setBusyDishId(dishId);
      try {
        const res = await fetch("/api/commerce/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dishId, quantity: 1 }),
        });
        if (res.ok) {
          setHappySignal((n) => n + 1);
          await refreshCommerce();
        }
      } finally {
        setBusyDishId(null);
      }
    },
    [refreshCommerce],
  );

  const screenContext = useMemo(() => {
    const foodCount =
      cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
    const foodTotal = cart?.totalAmount ?? 0;
    const grocCount = grocerySummary?.itemCount ?? 0;
    const grocTotal = grocerySummary?.payableInr ?? 0;
    return [
      `ACTIVE SCREEN: ${pathname} (${describeRoute(pathname)})`,
      `Food Cart: ${foodCount} items (₹${foodTotal}${cart?.restaurant?.name ? ` from ${cart.restaurant.name}` : ""})`,
      `Grocery Cart: ${grocCount} items (₹${grocTotal})`,
    ].join(" | ");
  }, [pathname, cart, grocerySummary]);

  const value = useMemo<GlobalGenieContextValue>(
    () => ({
      genieOpen,
      setGenieOpen,
      openGenie: () => setGenieOpen(true),
      triggerHappy: () => setHappySignal((n) => n + 1),
      refreshCommerce,
    }),
    [genieOpen, refreshCommerce],
  );

  return (
    <GlobalGenieContext.Provider value={value}>
      {children}
      {!isPreAuthRoute && (
        <GenieCoPilot
          open={genieOpen}
          onOpenChange={setGenieOpen}
          cart={cart}
          orders={orders}
          busyDishId={busyDishId}
          happySignal={happySignal}
          screenContext={screenContext}
          onAddToCart={handleAddToCart}
          onCartChanged={refreshCommerce}
          onOrdersChanged={refreshCommerce}
        />
      )}
    </GlobalGenieContext.Provider>
  );
}
