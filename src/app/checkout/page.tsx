"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShoppingBasket,
  Tag,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";

interface GroceryCartDTO {
  items: Array<{
    productId: string;
    name: string;
    unit: string;
    imageUrl: string;
    unitPriceInr: number;
    quantity: number;
    stockQty: number;
    lineTotalInr: number;
  }>;
  itemCount: number;
  grocerySubtotalInr: number;
  foodSubtotalInr: number;
  foodRestaurantName: string | null;
  deliveryFeeInr: number;
  handlingFeeInr: number;
  taxInr: number;
  discountInr: number;
  payableInr: number;
  appliedCoupon: { code: string; title: string; discountInr: number; reason: string } | null;
  bestCoupon: { code: string; title: string; discountInr: number; reason: string } | null;
  couponRejection: string | null;
  coupons: Array<{
    code: string;
    title: string;
    description: string;
    eligible: boolean;
    discountInr: number;
    reason: string;
  }>;
  etaLabel: string | null;
}

interface WalletDTO {
  balanceInr: number;
  transactions: Array<{
    id: string;
    type: "CREDIT" | "DEBIT" | "REFUND";
    amountInr: number;
    description: string;
    createdAt: string;
  }>;
}

interface PlacedOrderDTO {
  id: string;
  status: string;
  etaLabel: string;
  payableInr: number;
  walletUsedInr: number;
  discountInr: number;
  couponCode: string | null;
  deliveryAddress: string;
  paymentMethod: string;
  items: Array<{ productName: string; unit: string; quantity: number; lineTotalInr: number }>;
}

export default function CheckoutPage() {
  const [cart, setCart] = useState<GroceryCartDTO | null>(null);
  const [wallet, setWallet] = useState<WalletDTO | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [address, setAddress] = useState("Indiranagar 100 Feet Road, Bengaluru");
  const [instructions, setInstructions] = useState("Leave at the door (demo)");
  const [paymentMethod, setPaymentMethod] = useState<"WALLET" | "COD" | "SIMULATED_ONLINE">("WALLET");
  const [useWallet, setUseWallet] = useState(true);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<PlacedOrderDTO | null>(null);

  const loadCart = useCallback(async (coupon?: string | null) => {
    const qs = coupon ? `?coupon=${encodeURIComponent(coupon)}` : "";
    const res = await fetch(`/api/grocery/cart${qs}`, { cache: "no-store" });
    if (res.ok) setCart((await res.json()) as GroceryCartDTO);
  }, []);

  const loadWallet = useCallback(async () => {
    const res = await fetch("/api/grocery/wallet", { cache: "no-store" });
    if (res.ok) setWallet((await res.json()) as WalletDTO);
  }, []);

  useEffect(() => {
    void loadCart(appliedCode);
    void loadWallet();
  }, [appliedCode, loadCart, loadWallet]);

  const mutateQty = async (productId: string, qty: number) => {
    setError(null);
    const res = await fetch("/api/grocery/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, quantity: Math.max(0, qty) }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.message ?? "Failed to update quantity.");
      return;
    }
    await loadCart(appliedCode);
  };

  const applyCoupon = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    setCouponInput(normalized);
    setAppliedCode(normalized || null);
    await loadCart(normalized || null);
  };

  useEffect(() => {
    if (appliedCode === null) return;
    void loadCart(appliedCode);
  }, [appliedCode, loadCart]);

  const topUp = async (amountInr: number) => {
    setError(null);
    const res = await fetch("/api/grocery/wallet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountInr }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.message ?? "Top-up failed.");
      return;
    }
    setWallet(data as WalletDTO);
  };

  const placeOrder = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/grocery/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          deliveryAddress: address,
          instructions,
          paymentMethod,
          couponCode: cart?.appliedCoupon?.code ?? null,
          useWallet,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? "Could not place demo order.");
        return;
      }
      setPlacedOrder(data.order as PlacedOrderDTO);
      setAppliedCode(null);
      setIdempotencyKey(`chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      await Promise.all([loadCart(null), loadWallet()]);
    } finally {
      setBusy(false);
    }
  };

  const cancelPlaced = async () => {
    if (!placedOrder) return;
    setBusy(true);
    try {
      const res = await fetch("/api/grocery/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: placedOrder.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setPlacedOrder(data.order as PlacedOrderDTO);
        await loadWallet();
      } else {
        setError(data?.message ?? "Could not cancel order.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link
            href="/grocery"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Grocery
          </Link>
          <p className="font-serif text-lg font-bold">Unified Demo Checkout</p>
          <Link
            href="/"
            className="text-xs font-semibold text-[#EA580C] hover:underline"
          >
            Restaurants →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {placedOrder ? (
          <div className="mx-auto max-w-2xl rounded-3xl border border-[#15803D]/25 bg-white p-8 shadow-sm">
            <div className="flex items-center gap-3 text-[#15803D]">
              <CheckCircle2 className="h-9 w-9" />
              <div>
                <h1 className="font-serif text-2xl font-bold">
                  {placedOrder.status === "CANCELLED"
                    ? "Demo Order Cancelled & Refunded"
                    : "Demo Grocery Order Confirmed!"}
                </h1>
                <p className="text-xs text-[#57534E]">
                  Order ID: <span className="font-mono font-semibold">{placedOrder.id}</span> · {placedOrder.etaLabel}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl bg-[#FAF8F5] p-4 text-xs">
              <p className="font-semibold text-[#1C1917]">Delivery Address</p>
              <p className="mt-0.5 text-[#57534E]">{placedOrder.deliveryAddress}</p>
              <div className="mt-3 space-y-1 border-t border-[var(--border-hairline)] pt-3">
                {placedOrder.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.productName} ({it.unit}) × {it.quantity}
                    </span>
                    <span className="font-semibold tabular-nums">₹{it.lineTotalInr}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-1 border-t border-[var(--border-hairline)] pt-3 text-[#57534E]">
                {placedOrder.discountInr > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Coupon ({placedOrder.couponCode})</span>
                    <span>-₹{placedOrder.discountInr}</span>
                  </div>
                )}
                {placedOrder.walletUsedInr > 0 && (
                  <div className="flex justify-between">
                    <span>Genie Demo Wallet Used</span>
                    <span>₹{placedOrder.walletUsedInr}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-[#1C1917]">
                  <span>Remaining Payable ({placedOrder.paymentMethod})</span>
                  <span>₹{placedOrder.payableInr}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/grocery"
                className="rounded-xl bg-[#EA580C] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#C2410C]"
              >
                Continue Shopping
              </Link>
              {placedOrder.status !== "CANCELLED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void cancelPlaced()}
                  className="rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-5 py-2.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  Cancel & Refund Demo Order
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Left 2 Columns */}
            <div className="space-y-5 lg:col-span-2">
              {error && (
                <div className="rounded-2xl border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#991B1B]">
                  {error}
                </div>
              )}

              {/* A. Separate Restaurant Cart Notice */}
              {(cart?.foodSubtotalInr ?? 0) > 0 && (
                <section className="rounded-2xl border border-[#EA580C]/25 bg-[#FFF7ED] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <UtensilsCrossed className="h-4 w-4 text-[#EA580C]" />
                      <div>
                        <p className="text-xs font-bold text-[#1C1917]">
                          A. Restaurant Order — {cart?.foodRestaurantName}
                        </p>
                        <p className="text-[11px] text-[#78716C]">
                          Subtotal ₹{cart?.foodSubtotalInr} · Separate fulfilment & SHA-256 confirmation lock on Restaurants page.
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/"
                      className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-[#EA580C] shadow-xs"
                    >
                      Open Food Cart
                    </Link>
                  </div>
                </section>
              )}

              {/* B. Grocery Cart Items */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                    <ShoppingBasket className="h-5 w-5 text-[#EA580C]" />
                    {(cart?.foodSubtotalInr ?? 0) > 0 ? "B. " : ""}Grocery Basket ({cart?.itemCount ?? 0} {(cart?.itemCount ?? 0) === 1 ? "item" : "items"})
                  </h2>
                  {cart?.etaLabel && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D]/10 px-2.5 py-1 text-[10px] font-bold text-[#15803D]">
                      <Clock className="h-3 w-3" />
                      {cart.etaLabel}
                    </span>
                  )}
                </div>

                {!cart || cart.items.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#78716C]">
                    Your grocery basket is empty.{" "}
                    <Link href="/grocery" className="font-semibold text-[#EA580C] underline">
                      Browse 85 groceries →
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {cart.items.map((it) => (
                      <div key={it.productId} className="flex items-center justify-between gap-3 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={it.imageUrl}
                            alt={it.name}
                            className="h-12 w-12 rounded-xl object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#1C1917]">
                              {it.name}
                            </p>
                            <p className="text-[11px] text-[#78716C]">
                              {it.unit} · ₹{it.unitPriceInr}/pack
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="inline-flex items-center rounded-xl border border-[#EA580C]/40 bg-[#FFF7ED] text-[#EA580C]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${it.name}`}
                              onClick={() => void mutateQty(it.productId, it.quantity - 1)}
                              className="px-2 py-1"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${it.name}`}
                              disabled={it.quantity >= it.stockQty}
                              onClick={() => void mutateQty(it.productId, it.quantity + 1)}
                              className="px-2 py-1 disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <p className="w-16 text-right text-sm font-bold tabular-nums">
                            ₹{it.lineTotalInr}
                          </p>
                          <button
                            type="button"
                            onClick={() => void mutateQty(it.productId, 0)}
                            aria-label={`Remove ${it.name}`}
                            className="text-[#78716C] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Delivery Address */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <h2 className="mb-3 font-serif text-lg font-bold">Delivery Details</h2>
                <div className="space-y-3">
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full delivery address"
                    className="w-full rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs outline-none focus:border-[#EA580C]"
                  />
                  <input
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Delivery instructions (optional)"
                    className="w-full rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs outline-none focus:border-[#EA580C]"
                  />
                </div>
              </section>

              {/* Coupons */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                    <Tag className="h-4 w-4 text-[#EA580C]" />
                    Coupons & Demo Offers
                  </h2>
                  {cart?.bestCoupon && cart.appliedCoupon?.code !== cart.bestCoupon.code && (
                    <button
                      type="button"
                      onClick={() => void applyCoupon(cart.bestCoupon!.code)}
                      className="rounded-full bg-[#15803D]/10 px-3 py-1 text-[11px] font-bold text-[#15803D] hover:bg-[#15803D]/20"
                    >
                      Apply Best ({cart.bestCoupon.code} · -₹{cart.bestCoupon.discountInr})
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code (e.g. GROCERY50)"
                    className="flex-1 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs uppercase outline-none placeholder:normal-case focus:border-[#EA580C]"
                  />
                  <button
                    type="button"
                    onClick={() => void applyCoupon(couponInput)}
                    className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-white"
                  >
                    Apply
                  </button>
                  {appliedCode && (
                    <button
                      type="button"
                      onClick={() => void applyCoupon("")}
                      className="rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[#57534E]"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {cart?.couponRejection && (
                  <p className="mt-2 text-xs font-medium text-[#B91C1C]">
                    {cart.couponRejection}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(cart?.coupons ?? []).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => void applyCoupon(c.code)}
                      className={`rounded-xl border p-3 text-left text-xs transition ${
                        cart?.appliedCoupon?.code === c.code
                          ? "border-[#15803D] bg-[#F0FDF4]"
                          : c.eligible
                            ? "border-[var(--border-hairline)] bg-[#FAF8F5] hover:border-[#EA580C]"
                            : "border-[var(--border-hairline)] bg-[#F5F5F4] opacity-70"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>{c.code}</span>
                        {c.eligible ? (
                          <span className="text-[#15803D]">
                            Save ₹{c.discountInr.toFixed(c.discountInr % 1 === 0 ? 0 : 2)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#78716C]">Locked</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#57534E]">{c.reason}</p>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Summary Column */}
            <div className="space-y-5">
              {/* Demo Wallet */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                    <Wallet className="h-4 w-4 text-[#EA580C]" />
                    Genie Wallet
                  </h2>
                  <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                    DEMO FUNDS
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-[#1C1917]">
                  ₹{(wallet?.balanceInr ?? 0).toFixed(2)}
                </p>
                <p className="text-[10px] text-[#78716C]">
                  Simulated wallet funds for demo checkout — not real money.
                </p>
                <div className="mt-3 flex gap-2">
                  {[250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => void topUp(amt)}
                      className="flex-1 rounded-lg border border-[#EA580C]/30 bg-[#FFF7ED] py-1.5 text-[11px] font-bold text-[#EA580C] hover:bg-[#FFEDD5]"
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>
              </section>

              {/* Payment & Bill Summary */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <h2 className="mb-3 font-serif text-lg font-bold">Payment & Bill Summary</h2>

                <div className="mb-4 space-y-2 text-xs">
                  {(
                    [
                      ["WALLET", "Genie Wallet (Demo Funds)"],
                      ["COD", "Cash on Delivery (Demo)"],
                      ["SIMULATED_ONLINE", "Simulated Online Payment (Demo)"],
                    ] as const
                  ).map(([val, label]) => (
                    <label
                      key={val}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 ${
                        paymentMethod === val
                          ? "border-[#EA580C] bg-[#FFF7ED] font-semibold"
                          : "border-[var(--border-hairline)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="pm"
                        checked={paymentMethod === val}
                        onChange={() => {
                          setPaymentMethod(val);
                          setUseWallet(val === "WALLET");
                        }}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-xs text-[#57534E]">
                  <div className="flex justify-between">
                    <span>Grocery Subtotal</span>
                    <span className="tabular-nums">₹{(cart?.grocerySubtotalInr ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery Fee (demo)</span>
                    <span className="tabular-nums">₹{(cart?.deliveryFeeInr ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Handling Fee</span>
                    <span className="tabular-nums">₹{(cart?.handlingFeeInr ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST (5%)</span>
                    <span className="tabular-nums">₹{(cart?.taxInr ?? 0).toFixed(2)}</span>
                  </div>
                  {(cart?.discountInr ?? 0) > 0 && (
                    <div className="flex justify-between font-semibold text-[#15803D]">
                      <span>Coupon ({cart?.appliedCoupon?.code})</span>
                      <span className="tabular-nums">-₹{cart?.discountInr.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-base font-bold text-[#1C1917]">
                    <span>Grocery Payable</span>
                    <span className="tabular-nums">₹{(cart?.payableInr ?? 0).toFixed(2)}</span>
                  </div>
                  {(cart?.foodSubtotalInr ?? 0) > 0 && (
                    <div className="mt-2 rounded-xl border border-[#EA580C]/20 bg-[#FFF7ED] p-2.5 text-[11px]">
                      <div className="flex justify-between text-[#57534E]">
                        <span>Food Cart Subtotal (separate order)</span>
                        <span className="tabular-nums">₹{cart?.foodSubtotalInr.toFixed(2)}</span>
                      </div>
                      <div className="mt-1 flex justify-between font-bold text-[#9A3412]">
                        <span>Combined Session Estimate</span>
                        <span className="tabular-nums">
                          ₹{((cart?.payableInr ?? 0) + (cart?.foodSubtotalInr ?? 0)).toFixed(2)}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-[#78716C]">
                        Restaurant orders keep their separate SHA-256 confirmation_id lock for safety.
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy || !cart || cart.items.length === 0 || address.trim().length < 5}
                  onClick={() => void placeOrder()}
                  className="mt-4 w-full rounded-xl bg-[#EA580C] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#C2410C] disabled:bg-[#E7E5E4] disabled:text-[#A8A29E]"
                >
                  {busy ? "Placing Demo Order…" : `Place Demo Order · ₹${(cart?.payableInr ?? 0).toFixed(2)}`}
                </button>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
