"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  const cartReqSeqRef = useRef<Map<string, number>>(new Map());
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
    const onUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ source?: string; cart?: CartState } | undefined>
      ).detail;
      if (detail?.cart) {
        setCart(detail.cart);
        if (detail.source === "food") return;
      }
      void fetchCart();
      if (detail?.source !== "food") {
        void fetchOrders();
      }
    };
    window.addEventListener("twiggy:commerce-updated", onUpdated);
    return () => window.removeEventListener("twiggy:commerce-updated", onUpdated);
  }, [fetchCart, fetchOrders]);

  const handleAddToCart = useCallback(
    async (dishId: string) => {
      const seq = (cartReqSeqRef.current.get(dishId) ?? 0) + 1;
      cartReqSeqRef.current.set(dishId, seq);
      const prevCart = cart;
      // Instant optimistic bump for existing cart items (0ms UI lag)
      if (prevCart && prevCart.items.some((i) => i.dishId === dishId)) {
        const items = prevCart.items.map((i) =>
          i.dishId === dishId
            ? { ...i, quantity: i.quantity + 1, lineTotal: (i.quantity + 1) * i.unitPrice }
            : i,
        );
        const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
        const taxAmount = Math.round(subtotal * 0.05);
        const optimistic: CartState = {
          ...prevCart,
          items,
          subtotal,
          taxAmount,
          totalAmount: subtotal + taxAmount + prevCart.deliveryFee,
        };
        setCart(optimistic);
        window.dispatchEvent(
          new CustomEvent("twiggy:commerce-updated", {
            detail: { source: "food", cart: optimistic },
          }),
        );
      }
      setBusyDishId(dishId);
      try {
        const res = await fetch("/api/commerce/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dishId, quantity: 1 }),
        });
        if (cartReqSeqRef.current.get(dishId) !== seq) return;
        if (res.ok) {
          const updated = (await res.json()) as CartState;
          setCart(updated);
          setHappySignal((n) => n + 1);
          window.dispatchEvent(
            new CustomEvent("twiggy:commerce-updated", {
              detail: { source: "food", cart: updated },
            }),
          );
        } else {
          setCart(prevCart);
          if (prevCart) {
            window.dispatchEvent(
              new CustomEvent("twiggy:commerce-updated", {
                detail: { source: "food", cart: prevCart },
              }),
            );
          }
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
      } finally {
        if (cartReqSeqRef.current.get(dishId) === seq) {
          setBusyDishId(null);
        }
      }
    },
    [cart],
  );

  const handleSetDishQty = useCallback(
    async (dishId: string, nextQty: number) => {
      const qty = Math.max(0, Math.min(20, Math.round(nextQty)));
      const seq = (cartReqSeqRef.current.get(dishId) ?? 0) + 1;
      cartReqSeqRef.current.set(dishId, seq);
      const prevCart = cart;
      // Instant optimistic update (0ms UI lag)
      if (prevCart) {
        const items =
          qty === 0
            ? prevCart.items.filter((i) => i.dishId !== dishId)
            : prevCart.items.map((i) =>
                i.dishId === dishId
                  ? { ...i, quantity: qty, lineTotal: qty * i.unitPrice }
                  : i,
              );
        const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
        const taxAmount = Math.round(subtotal * 0.05);
        const deliveryFee = items.length > 0 ? prevCart.deliveryFee || 30 : 0;
        const optimistic: CartState = {
          ...prevCart,
          restaurant: items.length > 0 ? prevCart.restaurant : null,
          items,
          subtotal,
          taxAmount,
          deliveryFee,
          totalAmount: subtotal + taxAmount + deliveryFee,
        };
        setCart(optimistic);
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
        if (cartReqSeqRef.current.get(dishId) !== seq) return;
        if (res.ok) {
          const updated = (await res.json()) as CartState;
          setCart(updated);
          window.dispatchEvent(
            new CustomEvent("twiggy:commerce-updated", {
              detail: { source: "food", cart: updated },
            }),
          );
        } else {
          setCart(prevCart);
          if (prevCart) {
            window.dispatchEvent(
              new CustomEvent("twiggy:commerce-updated", {
                detail: { source: "food", cart: prevCart },
              }),
            );
          }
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
      } finally {
        if (cartReqSeqRef.current.get(dishId) === seq) {
          setBusyDishId(null);
        }
      }
    },
    [cart],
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
          onSetDishQty={handleSetDishQty}
          onCartChanged={refreshCommerce}
          onOrdersChanged={refreshCommerce}
        />
      )}
    </GlobalGenieContext.Provider>
  );
}
