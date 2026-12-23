"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  CartState,
  OrderRecord,
  OrderStatus,
  PreviewState,
  TraceEntry,
} from "@/types/twiggy";

interface RightWorkspaceProps {
  cart: CartState | null;
  preview: PreviewState | null;
  orders: OrderRecord[];
  traces: TraceEntry[];
  busy: boolean;
  onAddQuantity: (dishId: string, quantity: number) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPreviewOrder: (deliveryAddress: string) => Promise<void>;
  onPlaceOrder: (
    confirmationId: string,
    deliveryAddress: string,
  ) => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
}

type TabId = "cart" | "orders" | "trace";

const ORDER_STEPS: OrderStatus[] = [
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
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

export function RightWorkspace({
  cart,
  preview,
  orders,
  traces,
  busy,
  onAddQuantity,
  onClearCart,
  onPreviewOrder,
  onPlaceOrder,
  onCancelOrder,
}: RightWorkspaceProps) {
  const [tab, setTab] = useState<TabId>("cart");
  const [address, setAddress] = useState(
    "Indiranagar 100 Feet Road, Bengaluru",
  );
  const [countdownTick, setCountdownTick] = useState(0);

  useEffect(() => {
    if (!preview) return;
    const id = window.setInterval(() => setCountdownTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [preview]);

  void countdownTick;
  const countdown = preview ? formatCountdown(preview.expires_at) : null;

  const itemCount =
    cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const tabs: Array<{
    id: TabId;
    label: string;
    count: number;
    icon: typeof ShoppingBag;
  }> = [
    { id: "cart", label: "Tray", count: itemCount, icon: ShoppingBag },
    { id: "orders", label: "Orders", count: orders.length, icon: Package },
    { id: "trace", label: "Guardrails", count: traces.length, icon: ShieldCheck },
  ];

  return (
    <aside className="flex min-h-[580px] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-card)] lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-100px)]">
      {/* Shared-element Tabs */}
      <div className="grid grid-cols-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5 text-xs font-medium">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2 transition-colors ${
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="right-workspace-tab"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-[var(--shadow-card)]"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="relative z-10">{t.label}</span>
              {t.count > 0 && (
                <span className="relative z-10 rounded-full bg-[var(--accent-soft)] px-1.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {/* TAB 1: TRAY & CHECKOUT */}
        {tab === "cart" && (
          <div className="space-y-4">
            {!cart || cart.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <ShoppingBag
                  className="mb-3 h-7 w-7 text-[var(--text-tertiary)]"
                  strokeWidth={1.5}
                />
                <p className="font-serif text-lg font-medium text-[var(--text-primary)]">
                  Your tray is empty
                </p>
                <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[var(--text-tertiary)]">
                  Add a dish from Genie or ask for recommendations on the left.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {cart.restaurant?.name}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      {cart.restaurant?.cuisine}, ETA{" "}
                      <span className="font-mono tabular-nums">
                        {cart.estimatedEtaMinutes ?? "–"} min
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onClearCart()}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} /> Clear
                  </button>
                </div>

                {/* Items */}
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {cart.items.map((item) => (
                    <li
                      key={item.dishId}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[var(--text-tertiary)]">
                          ₹{item.unitPrice} × {item.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                          ₹{item.lineTotal}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onAddQuantity(item.dishId, 1)}
                          className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/50 active:scale-[0.95]"
                        >
                          +1
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Totals */}
                <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-xs">
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      ₹{cart.subtotal}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>Taxes (5% GST)</span>
                    <span className="font-mono tabular-nums">
                      ₹{cart.taxAmount}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>Delivery fee</span>
                    <span className="font-mono tabular-nums">
                      ₹{cart.deliveryFee}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-sm font-bold text-[var(--text-primary)]">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">
                      ₹{cart.totalAmount}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] font-medium ${
                      cart.budget.withinBudget
                        ? "text-[var(--status-veg)]"
                        : "text-[var(--status-egg)]"
                    }`}
                  >
                    {cart.budget.withinBudget
                      ? `Within budget (₹${cart.budget.delta} left of ₹${cart.budget.userBudget})`
                      : `Over budget by ₹${Math.abs(cart.budget.delta)} (target ₹${cart.budget.userBudget})`}
                  </p>
                </div>

                {/* Delivery Address */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Delivery address
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Enter street address…"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)]"
                  />
                </div>

                <button
                  type="button"
                  disabled={busy || address.trim().length < 3}
                  onClick={() => void onPreviewOrder(address.trim())}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] py-2.5 text-xs font-semibold text-[var(--bg-canvas)] transition-colors hover:bg-[var(--accent)] active:scale-[0.98] disabled:opacity-40"
                >
                  <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Preview order (SHA-256 lock)
                </button>

                {/* Cryptographic Confirmation Receipt */}
                {preview && countdown && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-3 rounded-xl border border-[var(--status-veg)]/25 bg-[var(--status-veg-soft)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold text-[var(--status-veg)]">
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                        Confirmation active
                      </span>
                      <span
                        className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          countdown.expired
                            ? "bg-[var(--status-danger-soft)] text-[var(--status-danger)]"
                            : "bg-[#FFFFFF] text-[var(--status-veg)]"
                        }`}
                      >
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        {countdown.label}
                      </span>
                    </div>

                    <div className="space-y-1 font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
                      <p className="truncate">
                        ID: {preview.confirmation_id}
                      </p>
                      <p className="truncate">
                        SHA-256: {preview.cart_hash.slice(0, 24)}…
                      </p>
                    </div>

                    {preview.warnings.length > 0 && (
                      <div className="space-y-1 rounded-lg bg-[var(--status-egg-soft)] p-2 text-[11px] text-[var(--status-egg)]">
                        {preview.warnings.map((w) => (
                          <p key={w} className="flex items-start gap-1.5">
                            <AlertTriangle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>{w}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={busy || countdown.expired}
                      onClick={() =>
                        void onPlaceOrder(
                          preview.confirmation_id,
                          preview.summary.deliveryAddress,
                        )
                      }
                      className="w-full rounded-xl bg-[var(--status-veg)] py-2.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
                    >
                      Confirm and place order (₹{preview.summary.totalAmount})
                    </button>
                  </motion.div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: ORDER TRACKER */}
        {tab === "orders" && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <Package
                  className="mb-3 h-7 w-7 text-[var(--text-tertiary)]"
                  strokeWidth={1.5}
                />
                <p className="font-serif text-lg font-medium text-[var(--text-primary)]">
                  No active orders
                </p>
                <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[var(--text-tertiary)]">
                  Confirm a preview to start live delivery tracking.
                </p>
              </div>
            ) : (
              orders.map((order) => {
                const stepIdx = ORDER_STEPS.indexOf(order.status);
                const cancellable =
                  order.status === "PLACED" ||
                  order.status === "CONFIRMED" ||
                  order.status === "PREPARING";

                return (
                  <motion.div
                    key={order.order_id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-3 border-b border-[var(--border-hairline)] pb-4 text-xs last:border-b-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          {order.restaurant.name}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
                          {order.order_id}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          order.status === "CANCELLED"
                            ? "bg-[var(--status-danger-soft)] text-[var(--status-danger)]"
                            : order.status === "DELIVERED"
                              ? "bg-[var(--status-veg-soft)] text-[var(--status-veg)]"
                              : "bg-[var(--status-egg-soft)] text-[var(--status-egg)]"
                        }`}
                      >
                        {order.status.replace(/_/g, " ").toLowerCase()}
                      </span>
                    </div>

                    {order.status !== "CANCELLED" && (
                      <div className="grid grid-cols-5 gap-1.5">
                        {ORDER_STEPS.map((st, idx) => (
                          <div key={st} className="space-y-1">
                            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-sunken)]">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: idx <= stepIdx ? 1 : 0 }}
                                transition={{
                                  duration: 0.4,
                                  ease: [0.22, 1, 0.36, 1],
                                }}
                                style={{ transformOrigin: "left" }}
                                className="h-full w-full bg-[var(--accent)]"
                              />
                            </div>
                            <p className="truncate text-[9px] capitalize text-[var(--text-tertiary)]">
                              {st.replace(/_/g, " ").toLowerCase()}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      <span>₹{order.totalAmount}</span>
                      <span>
                        {order.status === "DELIVERED" ||
                        order.status === "CANCELLED"
                          ? "Complete"
                          : `ETA ${order.remainingEtaMinutes} min`}
                      </span>
                    </div>

                    {cancellable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onCancelOrder(order.order_id)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--status-danger)]/25 py-1.5 text-xs font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-soft)] active:scale-[0.98]"
                      >
                        <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Cancel order
                      </button>
                    )}
                  </motion.div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: GLASS-BOX GUARDRAILS */}
        {tab === "trace" && (
          <div className="space-y-2.5">
            {traces.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <ShieldCheck
                  className="mb-3 h-7 w-7 text-[var(--text-tertiary)]"
                  strokeWidth={1.5}
                />
                <p className="font-serif text-lg font-medium text-[var(--text-primary)]">
                  Guardrails standing by
                </p>
                <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[var(--text-tertiary)]">
                  Tool calls, prompt-injection alerts, and policy blocks stream
                  here live.
                </p>
              </div>
            ) : (
              traces.map((entry) => (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className={`rounded-xl border p-3 text-xs ${
                    entry.status === "blocked"
                      ? "border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)]"
                      : entry.status === "sanitized"
                        ? "border-[var(--status-egg)]/25 bg-[var(--status-egg-soft)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                      {entry.status === "blocked" ? (
                        <ShieldAlert
                          className="h-3.5 w-3.5 text-[var(--status-danger)]"
                          strokeWidth={1.75}
                        />
                      ) : entry.status === "sanitized" ? (
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-[var(--status-egg)]"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-[var(--status-veg)]"
                          strokeWidth={1.75}
                        />
                      )}
                      {entry.toolName}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[var(--text-tertiary)]">
                      {entry.latencyMs !== undefined
                        ? `${entry.latencyMs}ms `
                        : ""}
                      {entry.timestamp}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {entry.summary}
                  </p>
                  {entry.code && (
                    <span className="mt-1.5 inline-block rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-danger)]">
                      {entry.code}
                    </span>
                  )}
                </motion.div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
