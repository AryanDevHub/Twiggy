"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { estimateCartNutrition } from "@/lib/intelligence";
import { OrderReviewForm } from "@/components/OrderReviewForm";
import type {
  CartState,
  OrderRecord,
  OrderStatus,
  PreviewState,
} from "@/types/twiggy";

interface CartDrawerProps {
  open: boolean;
  cart: CartState | null;
  preview: PreviewState | null;
  orders: OrderRecord[];
  busy: boolean;
  onClose: () => void;
  onAddQuantity: (dishId: string, quantity: number) => Promise<void>;
  onSetDishQty?: (dishId: string, quantity: number) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPreviewOrder: (deliveryAddress: string) => Promise<void>;
  onPlaceOrder: (
    confirmationId: string,
    deliveryAddress: string,
  ) => Promise<boolean>;
  onCancelOrder: (orderId: string) => Promise<void>;
}

const ORDER_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "On the way" },
  { key: "DELIVERED", label: "Delivered" },
];

function formatCountdown(expiresAt: string): {
  label: string;
  expired: boolean;
} {
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return { label: "Expired", expired: true };
  const secs = Math.floor(diff / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return {
    label: `${mins}:${String(rem).padStart(2, "0")}`,
    expired: false,
  };
}

export function CartDrawer({
  open,
  cart,
  preview,
  orders,
  busy,
  onClose,
  onAddQuantity,
  onSetDishQty,
  onClearCart,
  onPreviewOrder,
  onPlaceOrder,
  onCancelOrder,
}: CartDrawerProps) {
  const [tab, setTab] = useState<"cart" | "orders">("cart");
  const [address, setAddress] = useState(
    "Indiranagar 100 Feet Road, Bengaluru",
  );
  const [highValueAck, setHighValueAck] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setHighValueAck(false);
  }, [preview?.confirmation_id]);

  useEffect(() => {
    if (!preview || !open) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [preview, open]);

  void tick;
  const countdown = preview ? formatCountdown(preview.expires_at) : null;
  const itemCount =
    cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
  const cartNutrition = cart ? estimateCartNutrition(cart.items) : null;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="Cart and orders drawer"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1C1917]/45 backdrop-blur-xs"
          />

          {/* Slide-over panel */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 36 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col bg-[#FFFFFF] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab("cart")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    tab === "cart"
                      ? "bg-[#1C1917] text-[#FAF8F5]"
                      : "bg-[#F3EFE9] text-[#57534E]"
                  }`}
                >
                  Cart ({itemCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("orders")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    tab === "orders"
                      ? "bg-[#1C1917] text-[#FAF8F5]"
                      : "bg-[#F3EFE9] text-[#57534E]"
                  }`}
                >
                  Orders ({orders.length})
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close cart drawer"
                className="rounded-full p-1.5 text-[#57534E] hover:bg-[#F3EFE9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {tab === "cart" && (
                <div className="space-y-4">
                  {!cart || cart.items.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                      <ShoppingBag className="mb-3 h-10 w-10 text-[#78716C]/50" />
                      <p className="font-serif text-xl font-medium text-[#1C1917]">
                        Your cart is empty
                      </p>
                      <p className="mt-1 text-xs text-[#78716C]">
                        Explore restaurants and add dishes to get started.
                      </p>
                    </div>
                  ) : (
                    <>
                      {(() => {
                        const groups =
                          cart.restaurants && cart.restaurants.length > 0
                            ? cart.restaurants
                            : cart.restaurant
                              ? [
                                  {
                                    ...cart.restaurant,
                                    subtotal: cart.subtotal,
                                    taxAmount: cart.taxAmount,
                                    deliveryFee: cart.deliveryFee,
                                    totalAmount: cart.totalAmount,
                                    estimatedEtaMinutes:
                                      cart.estimatedEtaMinutes ?? 28,
                                    items: cart.items,
                                  },
                                ]
                              : [];
                        return (
                          <>
                            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                              <div>
                                <p className="text-sm font-bold text-[#1C1917]">
                                  {groups.length > 1
                                    ? `${groups.length} Restaurants in Cart`
                                    : groups[0]?.name ?? cart.restaurant?.name}
                                </p>
                                <p className="text-xs text-[#78716C]">
                                  {groups.length > 1
                                    ? `Separate kitchen orders · Max ETA `
                                    : `${groups[0]?.cuisine ?? cart.restaurant?.cuisine ?? ""} · ETA `}
                                  <span className="font-mono tabular-nums">
                                    {cart.estimatedEtaMinutes ?? "–"} min
                                  </span>
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void onClearCart()}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Clear
                              </button>
                            </div>

                            <div className="space-y-4">
                              {groups.map((group) => (
                                <div key={group.id}>
                                  {groups.length > 1 && (
                                    <div className="mb-1.5 flex items-center justify-between rounded-lg bg-[#FFF7ED] px-2.5 py-1.5 text-[11px]">
                                      <span className="font-bold text-[#9A3412]">
                                        {group.name}
                                      </span>
                                      <span className="font-mono text-[#78716C]">
                                        {group.estimatedEtaMinutes} min · ₹{group.subtotal}
                                      </span>
                                    </div>
                                  )}
                                  <ul className="divide-y divide-[var(--border-hairline)]">
                                    {group.items.map((item) => (
                                      <li
                                        key={item.dishId}
                                        className="flex items-center justify-between gap-3 py-3"
                                      >
                                        <div className="min-w-0">
                                          <p className="truncate text-sm font-medium text-[#1C1917]">
                                            {item.name}
                                          </p>
                                          <p className="font-mono text-xs tabular-nums text-[#78716C]">
                                            ₹{item.unitPrice} × {item.quantity}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2.5">
                                          <span className="font-mono text-sm font-semibold tabular-nums text-[#1C1917]">
                                            ₹{item.lineTotal}
                                          </span>
                                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#15803D] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-xs font-bold text-[#15803D] shadow-xs">
                                            <button
                                              type="button"
                                              aria-label={`Decrease quantity of ${item.name}`}
                                              onClick={() =>
                                                onSetDishQty
                                                  ? void onSetDishQty(
                                                      item.dishId,
                                                      item.quantity - 1,
                                                    )
                                                  : void onAddQuantity(
                                                      item.dishId,
                                                      -1,
                                                    )
                                              }
                                              className="flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#DCFCE7] active:scale-90"
                                            >
                                              <Minus className="h-3 w-3" />
                                            </button>
                                            <span className="min-w-[1.5ch] text-center tabular-nums">
                                              {item.quantity}
                                            </span>
                                            <button
                                              type="button"
                                              aria-label={`Increase quantity of ${item.name}`}
                                              onClick={() =>
                                                onSetDishQty
                                                  ? void onSetDishQty(
                                                      item.dishId,
                                                      item.quantity + 1,
                                                    )
                                                  : void onAddQuantity(
                                                      item.dishId,
                                                      1,
                                                    )
                                              }
                                              className="flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#DCFCE7] active:scale-90"
                                            >
                                              <Plus className="h-3 w-3" />
                                            </button>
                                          </div>
                                        </div>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>

                            {/* Bill Breakdown */}
                            <div className="space-y-1.5 rounded-xl bg-[#FAF8F5] p-4 text-xs">
                              <div className="flex justify-between text-[#57534E]">
                                <span>
                                  Item total
                                  {groups.length > 1
                                    ? ` (${groups.length} kitchens)`
                                    : ""}
                                </span>
                                <span className="font-mono tabular-nums">
                                  ₹{cart.subtotal}
                                </span>
                              </div>
                              <div className="flex justify-between text-[#57534E]">
                                <span>
                                  Delivery fee
                                  {groups.length > 1
                                    ? ` (₹30 × ${groups.length})`
                                    : ""}
                                </span>
                                <span className="font-mono tabular-nums">
                                  ₹{cart.deliveryFee}
                                </span>
                              </div>
                              <div className="flex justify-between text-[#57534E]">
                                <span>Taxes & charges (5% GST)</span>
                                <span className="font-mono tabular-nums">
                                  ₹{cart.taxAmount}
                                </span>
                              </div>
                              <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-sm font-bold text-[#1C1917]">
                                <span>To pay</span>
                                <span className="font-mono tabular-nums">
                                  ₹{cart.totalAmount}
                                </span>
                              </div>
                              {cartNutrition && (
                                <div className="border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[#57534E]">
                                  <div className="flex justify-between font-medium">
                                    <span>Estimated meal total</span>
                                    <span className="font-mono tabular-nums text-[#15803D]">
                                      {cartNutrition.kcalLabel}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[10px] text-[#78716C]">
                                    {cartNutrition.disclaimer}
                                  </p>
                                </div>
                              )}
                            </div>
                          </>
                        );
                      })()}

                      {/* Delivery Address */}
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-[#57534E]">
                          Delivery address
                        </label>
                        <input
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Enter street address…"
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-[#EA580C]"
                        />
                      </div>

                      {!preview && (
                        <div className="space-y-2">
                          <Link
                            href="/checkout"
                            onClick={onClose}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#EA580C] py-3 text-sm font-bold text-[#FFFFFF] shadow-sm transition-colors hover:bg-[#C2410C] active:scale-[0.98]"
                          >
                            Proceed to Checkout (UPI / Card / Wallet) →
                          </Link>
                          <button
                            type="button"
                            disabled={busy || address.trim().length < 3}
                            onClick={() => void onPreviewOrder(address.trim())}
                            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] py-2.5 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#EA580C] hover:text-[#EA580C] active:scale-[0.98] disabled:opacity-40"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Quick Preview &amp; Lock Bill
                          </button>
                        </div>
                      )}

                      {preview && countdown && (
                        <div className="space-y-3 rounded-2xl border border-[#15803D]/30 bg-[#15803D]/5 p-4 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
                              <CheckCircle2 className="h-4 w-4" />
                              Order verified & locked
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#15803D]">
                              <Clock className="h-3 w-3" />
                              {countdown.label}
                            </span>
                          </div>

                          <div className="space-y-0.5 font-mono text-[10px] text-[#57534E]">
                            <p className="truncate">
                              ID: {preview.confirmation_id}
                            </p>
                            <p className="truncate">
                              SHA-256: {preview.cart_hash.slice(0, 24)}…
                            </p>
                          </div>

                          {preview.warnings.length > 0 && (
                            <div className="space-y-2 rounded-xl bg-[#D97706]/10 p-3 text-[#B45309]">
                              {preview.warnings.map((w) => (
                                <p key={w} className="flex items-start gap-1.5">
                                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>{w}</span>
                                </p>
                              ))}
                              {preview.requiresExplicitBudgetApproval && (
                                <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold text-[#1C1917]">
                                  <input
                                    type="checkbox"
                                    checked={highValueAck}
                                    onChange={(e) =>
                                      setHighValueAck(e.target.checked)
                                    }
                                    className="accent-[#EA580C]"
                                  />
                                  I confirm this order total (₹
                                  {preview.summary.totalAmount})
                                </label>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={
                              busy ||
                              countdown.expired ||
                              (preview.requiresExplicitBudgetApproval &&
                                !highValueAck)
                            }
                            onClick={() => {
                              void onPlaceOrder(
                                preview.confirmation_id,
                                preview.summary.deliveryAddress,
                              ).then((ok) => {
                                if (ok) setTab("orders");
                              });
                            }}
                            className="w-full rounded-xl bg-[#15803D] py-3 text-sm font-bold text-[#FFFFFF] transition-colors hover:bg-[#166534] active:scale-[0.98] disabled:opacity-45"
                          >
                            Place Order · ₹{preview.summary.totalAmount}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {tab === "orders" && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Link
                      href="/orders"
                      onClick={onClose}
                      className="flex-1 rounded-xl bg-[#282C3F] px-3 py-2.5 text-center text-xs font-bold text-white transition hover:bg-[#EA580C]"
                    >
                      Live Driver Map →
                    </Link>
                    <Link
                      href="/orders?tab=history"
                      onClick={onClose}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#EA580C] hover:text-[#EA580C]"
                    >
                      History
                    </Link>
                  </div>

                  {orders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center">
                      <Package className="mb-3 h-10 w-10 text-[#78716C]/50" />
                      <p className="font-serif text-xl font-medium text-[#1C1917]">
                        No orders yet
                      </p>
                      <p className="mt-1 text-xs text-[#78716C]">
                        Place an order to track kitchen progress live.
                      </p>
                    </div>
                  ) : (
                    orders.map((order) => {
                      const stepIdx = ORDER_STEPS.findIndex(
                        (s) => s.key === order.status,
                      );
                      const isActive =
                        order.status !== "DELIVERED" &&
                        order.status !== "CANCELLED";
                      const cancellable =
                        order.status === "PLACED" ||
                        order.status === "CONFIRMED" ||
                        order.status === "PREPARING";

                      return (
                        <div
                          key={order.order_id}
                          className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-4 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-[#1C1917]">
                                {order.restaurant.name}
                              </p>
                              <p className="font-mono text-[10px] text-[#78716C]">
                                {order.order_id}
                              </p>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                order.status === "CANCELLED"
                                  ? "bg-[#B91C1C]/10 text-[#B91C1C]"
                                  : order.status === "DELIVERED"
                                    ? "bg-[#15803D]/10 text-[#15803D]"
                                    : "bg-[#EA580C]/10 text-[#EA580C]"
                              }`}
                            >
                              {ORDER_STEPS.find((s) => s.key === order.status)
                                ?.label ?? order.status}
                            </span>
                          </div>

                          {order.status !== "CANCELLED" && (
                            <div className="grid grid-cols-5 gap-1">
                              {ORDER_STEPS.map((st, idx) => (
                                <div key={st.key} className="space-y-1">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      idx <= stepIdx
                                        ? "bg-[#EA580C]"
                                        : "bg-[#EBE5DC]"
                                    }`}
                                  />
                                  <p className="truncate text-[9px] text-[#57534E]">
                                    {st.label}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[#57534E]">
                            <span className="font-semibold text-[#1C1917]">
                              ₹{order.totalAmount}
                            </span>
                            <span>
                              {order.status === "DELIVERED" ||
                              order.status === "CANCELLED"
                                ? "Complete"
                                : `ETA ${order.remainingEtaMinutes} min`}
                            </span>
                          </div>

                          {isActive && (
                            <Link
                              href={`/orders?orderId=${encodeURIComponent(order.order_id)}`}
                              onClick={onClose}
                              className="flex w-full items-center justify-center rounded-xl bg-[#EA580C] py-2 text-xs font-bold text-white transition hover:bg-[#C2410C]"
                            >
                              Track Driver on Map →
                            </Link>
                          )}

                          {cancellable && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onCancelOrder(order.order_id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#B91C1C]/25 bg-[#FFFFFF] py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#B91C1C]/5"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Cancel order
                            </button>
                          )}

                          {order.status === "DELIVERED" && (
                            <OrderReviewForm
                              orderId={order.order_id}
                              restaurantName={order.restaurant.name}
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Footer Guardrail Note */}
            <div className="flex items-center justify-center gap-1.5 border-t border-[var(--border-hairline)] bg-[#FAF8F5] px-4 py-2.5 text-[11px] text-[#78716C]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
              Diet, allergen & SHA-256 locks enforced server-side
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
