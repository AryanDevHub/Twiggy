"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  Minus,
  Navigation,
  PhoneCall,
  Plus,
  ShieldCheck,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { recalculateCartOptimistic } from "@/lib/cart-optimistic";
import type { CartState } from "@/types/twiggy";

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
  appliedCoupon: {
    code: string;
    title: string;
    discountInr: number;
    reason: string;
  } | null;
  bestCoupon: {
    code: string;
    title: string;
    discountInr: number;
    reason: string;
  } | null;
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

interface PlacedGroceryOrderDTO {
  id: string;
  status: string;
  etaLabel: string;
  payableInr: number;
  walletUsedInr: number;
  discountInr: number;
  couponCode: string | null;
  deliveryAddress: string;
  paymentMethod: string;
  items: Array<{
    productName: string;
    unit: string;
    quantity: number;
    lineTotalInr: number;
  }>;
}

interface PlacedFoodOrderDTO {
  id: string;
  restaurantName: string;
  totalAmount: number;
  etaMinutes: number;
  status: string;
  deliveryAddress: string;
  subOrders?: Array<{
    id: string;
    restaurantName: string;
    totalAmount: number;
    etaMinutes: number;
  }>;
}

type PaymentUiChoice = "UPI" | "CARD" | "COD" | "WALLET";

const SPELL_PARTICLES = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx / 24) * Math.PI * 2;
  const radius = 90 + (idx % 3) * 38;
  return {
    id: idx,
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
    symbol: idx % 3 === 0 ? "✦" : idx % 3 === 1 ? "✧" : "✨",
    color:
      idx % 3 === 0
        ? "#FACC15"
        : idx % 3 === 1
          ? "#38BDF8"
          : "#EA580C",
    delay: (idx % 6) * 0.12,
  };
});

/** 3.5-second Genie Spell-Casting & Magical Sprinkle Celebration after payment. */
function GenieSpellCelebration() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center justify-center overflow-hidden rounded-3xl border border-[#3B82F6]/25 bg-gradient-to-b from-[#EFF6FF] via-[#FFFDF9] to-[#FFF7ED] px-6 py-14 text-center shadow-lg">
      <div className="relative flex h-52 w-52 items-center justify-center">
        {/* Expanding Magical Aura Rings */}
        <motion.span
          animate={{ scale: [0.8, 1.55], opacity: [0.65, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
          className="absolute h-36 w-36 rounded-full border-2 border-[#3B82F6]"
        />
        <motion.span
          animate={{ scale: [0.8, 1.85], opacity: [0.5, 0] }}
          transition={{
            duration: 1.4,
            delay: 0.45,
            repeat: Infinity,
            ease: "easeOut",
          }}
          className="absolute h-36 w-36 rounded-full border-2 border-[#FACC15]"
        />

        {/* Bursting Magical Sprinkles */}
        {SPELL_PARTICLES.map((p) => (
          <motion.span
            key={p.id}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
            animate={{
              x: [0, p.x * 0.7, p.x],
              y: [0, p.y * 0.7, p.y],
              opacity: [0, 1, 0],
              scale: [0.5, 1.25, 0.7],
              rotate: [0, 180],
            }}
            transition={{
              duration: 1.6,
              delay: p.delay,
              repeat: Infinity,
              ease: "easeOut",
            }}
            style={{ color: p.color }}
            className="pointer-events-none absolute text-base font-bold"
          >
            {p.symbol}
          </motion.span>
        ))}

        {/* Spell-Casting Floating Blue Genie */}
        <motion.div
          animate={{ y: [0, -10, 0], scale: [1, 1.05, 1] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
          className="relative z-10 h-36 w-32 drop-shadow-[0_14px_26px_rgba(37,99,235,0.45)]"
        >
          <svg
            viewBox="0 0 120 140"
            className="h-full w-full overflow-visible"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="spellBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#60a5fa" />
                <stop offset="45%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1e3a8a" />
              </linearGradient>
              <linearGradient id="spellMist" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="60%" stopColor="#38bdf8" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#bae6fd" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M42 78 C36 96, 76 102, 62 120 C54 130, 44 124, 52 114 C60 104, 42 96, 56 78 Z"
              fill="url(#spellMist)"
            />
            <path
              d="M28 50 C24 64, 36 79, 46 80 L74 80 C84 79, 96 64, 92 50 C82 43, 38 43, 28 50 Z"
              fill="url(#spellBody)"
            />
            {/* Both Arms Raised Casting Magic */}
            <path
              d="M29 52 C14 40, 14 22, 24 14"
              stroke="#60a5fa"
              strokeWidth="9.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M91 52 C106 40, 106 22, 96 14"
              stroke="#60a5fa"
              strokeWidth="9.5"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="24" cy="12" r="6" fill="#FACC15" opacity="0.9" />
            <circle cx="96" cy="12" r="6" fill="#FACC15" opacity="0.9" />
            <path
              d="M44 76 Q60 82 76 76"
              stroke="#facc15"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="60" cy="34" r="18" fill="#60a5fa" />
            <circle cx="60" cy="34" r="16.5" fill="url(#spellBody)" />
            <path
              d="M56 17 C53 6, 70 2, 74 13 C69 15, 65 16, 62 19 Z"
              fill="#1e3a8a"
            />
            <ellipse cx="60" cy="17" rx="5.5" ry="2.5" fill="#facc15" />
            <path
              d="M49 33 Q53 29 57 33"
              stroke="#0f172a"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M63 33 Q67 29 71 33"
              stroke="#0f172a"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M52 40 Q60 47 68 40"
              stroke="#0f172a"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </motion.div>
      </div>

      <motion.h2
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="mt-4 font-serif text-2xl font-bold text-[#1C1917]"
      >
        ✨ Genie is casting a spell on your order…
      </motion.h2>
      <p className="mt-1.5 text-xs font-medium text-[#57534E]">
        Payment confirmed! Assigning your express rider and preparing live map tracking.
      </p>
    </div>
  );
}

/** Zomato / Swiggy-style interactive SVG Rider Tracking Map. */
function LiveRiderMap({
  address,
  kitchenLabel,
  etaMinutes,
  status,
}: {
  address: string;
  kitchenLabel: string;
  etaMinutes: number;
  status: string;
}) {
  const [progress, setProgress] = useState(0.18);
  const [secondsLeft, setSecondsLeft] = useState(Math.max(120, etaMinutes * 60));

  useEffect(() => {
    if (status === "CANCELLED") return;
    const id = window.setInterval(() => {
      setProgress((p) => (p >= 0.88 ? 0.22 : p + 0.015));
      setSecondsLeft((s) => Math.max(60, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  // Cubic Bezier interpolation along the map route (58,155) -> (180,65) -> (290,145) -> (420,58)
  const t = progress;
  const x =
    Math.pow(1 - t, 3) * 58 +
    3 * Math.pow(1 - t, 2) * t * 180 +
    3 * (1 - t) * Math.pow(t, 2) * 290 +
    Math.pow(t, 3) * 420;
  const y =
    Math.pow(1 - t, 3) * 155 +
    3 * Math.pow(1 - t, 2) * t * 65 +
    3 * (1 - t) * Math.pow(t, 2) * 145 +
    Math.pow(t, 3) * 58;

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const steps = ["Confirmed", "Preparing", "Out for Delivery", "Arriving"];
  const activeStep =
    status === "CANCELLED"
      ? -1
      : progress > 0.65
        ? 3
        : progress > 0.35
          ? 2
          : 1;

  return (
    <div className="space-y-4">
      {/* Vector City Map */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#F5F2EB]">
        <svg
          viewBox="0 0 480 210"
          className="h-56 w-full"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Park & River Zones */}
          <rect x="0" y="0" width="480" height="210" fill="#F4F1EA" />
          <path
            d="M0 175 Q140 140 280 185 T480 165 L480 210 L0 210 Z"
            fill="#DBEAFE"
            opacity="0.7"
          />
          <rect
            x="30"
            y="22"
            width="95"
            height="54"
            rx="12"
            fill="#DCFCE7"
            opacity="0.85"
          />
          <rect
            x="325"
            y="120"
            width="115"
            height="52"
            rx="12"
            fill="#DCFCE7"
            opacity="0.8"
          />

          {/* City Street Grid */}
          <g stroke="#E5E0D5" strokeWidth="6" strokeLinecap="round">
            <line x1="0" y1="55" x2="480" y2="55" />
            <line x1="0" y1="115" x2="480" y2="115" />
            <line x1="0" y1="160" x2="480" y2="160" />
            <line x1="90" y1="0" x2="90" y2="210" />
            <line x1="215" y1="0" x2="215" y2="210" />
            <line x1="340" y1="0" x2="340" y2="210" />
          </g>

          {/* Route Shadow & Dashed Active Route */}
          <path
            d="M58 155 C180 65, 290 145, 420 58"
            fill="none"
            stroke="#FED7AA"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M58 155 C180 65, 290 145, 420 58"
            fill="none"
            stroke="#EA580C"
            strokeWidth="3.5"
            strokeDasharray="8 6"
            strokeLinecap="round"
          />

          {/* Origin Kitchen / Store Pin */}
          <g transform="translate(58, 155)">
            <circle r="13" fill="#1C1917" />
            <circle r="5" fill="#FDBA74" />
          </g>

          {/* Destination Home Pin */}
          <g transform="translate(420, 58)">
            <circle r="14" fill="#15803D" />
            <circle r="5" fill="#FFFFFF" />
          </g>

          {/* Moving Delivery Rider Marker */}
          {status !== "CANCELLED" && (
            <g transform={`translate(${x}, ${y})`}>
              <circle r="18" fill="#EA580C" opacity="0.22" />
              <circle
                r="13"
                fill="#EA580C"
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
              <text
                x="0"
                y="4.5"
                textAnchor="middle"
                fontSize="12"
                fill="#FFFFFF"
              >
                🛵
              </text>
            </g>
          )}
        </svg>

        {/* Floating Map Top Badges */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-[#1C1917] shadow-sm backdrop-blur">
            <Navigation className="h-3.5 w-3.5 text-[#EA580C]" />
            {status === "CANCELLED"
              ? "Delivery Cancelled"
              : `${kitchenLabel} → Home`}
          </span>
          {status !== "CANCELLED" && (
            <span className="rounded-full bg-[#15803D] px-3 py-1 font-mono text-xs font-bold tabular-nums text-white shadow-sm">
              ETA {mins}:{secs}
            </span>
          )}
        </div>

        {/* Bottom Address Strip */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-white/95 px-3.5 py-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 truncate font-semibold text-[#1C1917]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
            <span className="truncate">{address}</span>
          </span>
          <span className="shrink-0 font-semibold text-[#78716C]">
            Live GPS Demo
          </span>
        </div>
      </div>

      {/* Status Stepper */}
      {status !== "CANCELLED" && (
        <div className="grid grid-cols-4 gap-2">
          {steps.map((label, idx) => {
            const done = idx <= activeStep;
            return (
              <div key={label} className="space-y-1 text-center">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    done ? "bg-[#15803D]" : "bg-[#E7E5E4]"
                  }`}
                />
                <p
                  className={`text-[10px] font-bold ${
                    done ? "text-[#15803D]" : "text-[#78716C]"
                  }`}
                >
                  {label}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Rider Card */}
      {status !== "CANCELLED" && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EA580C]/10 text-lg">
              🛵
            </div>
            <div>
              <p className="text-xs font-bold text-[#1C1917]">
                Arjun K. · Delivery Partner
              </p>
              <p className="flex items-center gap-1 text-[11px] text-[#57534E]">
                <Star className="h-3 w-3 fill-[#15803D] text-[#15803D]" />
                4.9 · Insulated hot bag · On the way
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1C1917]">
            <PhoneCall className="h-3 w-3 text-[#15803D]" />
            Contact
          </span>
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  const [groceryCart, setGroceryCart] = useState<GroceryCartDTO | null>(null);
  const [foodCart, setFoodCart] = useState<CartState | null>(null);
  const foodReqSeqRef = useRef<Map<string, number>>(new Map());
  const [wallet, setWallet] = useState<WalletDTO | null>(null);

  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [address, setAddress] = useState("Indiranagar 100 Feet Road, Bengaluru");
  const [instructions, setInstructions] = useState("Leave at the door (demo)");

  const [paymentChoice, setPaymentChoice] = useState<PaymentUiChoice>("UPI");
  const [upiApp, setUpiApp] = useState<"GPay" | "PhonePe" | "Paytm">("GPay");
  const [upiId, setUpiId] = useState("aryan@okicici");
  const [cardLast4, setCardLast4] = useState("4242");
  const [useWallet, setUseWallet] = useState(true);
  const [includeCutlery, setIncludeCutlery] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spellCasting, setSpellCasting] = useState(false);
  const [placedGroceryOrder, setPlacedGroceryOrder] =
    useState<PlacedGroceryOrderDTO | null>(null);
  const [placedFoodOrder, setPlacedFoodOrder] =
    useState<PlacedFoodOrderDTO | null>(null);

  const loadAll = useCallback(async (coupon?: string | null) => {
    const qs = coupon ? `?coupon=${encodeURIComponent(coupon)}` : "";
    try {
      const [gRes, fRes, wRes] = await Promise.all([
        fetch(`/api/grocery/cart${qs}`, { cache: "no-store" }),
        fetch("/api/commerce/cart", { cache: "no-store" }),
        fetch("/api/grocery/wallet", { cache: "no-store" }),
      ]);
      if (gRes.ok) {
        setGroceryCart((await gRes.json()) as GroceryCartDTO);
      } else {
        setError("Could not load Genie Grocery cart. Please tap Retry or refresh.");
      }
      if (fRes.ok) {
        setFoodCart((await fRes.json()) as CartState);
      } else {
        setError("Could not load restaurant food cart. Please refresh.");
      }
      if (wRes.ok) setWallet((await wRes.json()) as WalletDTO);
    } catch {
      setError("Network error while loading your carts. Please check your connection.");
    }
  }, []);

  useEffect(() => {
    void loadAll(appliedCode);
  }, [appliedCode, loadAll]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("track") !== "1") return;
    window.history.replaceState({}, "", "/checkout");
    void (async () => {
      try {
        const res = await fetch("/api/commerce/orders", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          orders?: Array<{
            id: string;
            restaurant?: { name: string };
            totalAmount: number;
            etaMinutes: number;
            status: string;
            deliveryAddress: string;
          }>;
        };
        const latest = data.orders?.[0];
        if (latest) {
          setPlacedFoodOrder({
            id: latest.id,
            restaurantName: latest.restaurant?.name ?? "Kitchen",
            totalAmount: latest.totalAmount,
            etaMinutes: latest.etaMinutes,
            status: latest.status,
            deliveryAddress: latest.deliveryAddress,
          });
          setSpellCasting(true);
          window.setTimeout(() => setSpellCasting(false), 3500);
        }
      } catch {
        // Non-blocking
      }
    })();
  }, []);

  useEffect(() => {
    const onUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ source?: string; cart?: CartState } | undefined>
      ).detail;
      if (detail?.cart) {
        setFoodCart(detail.cart);
        if (detail.source === "food") return;
      }
      void loadAll(appliedCode);
    };
    window.addEventListener("twiggy:commerce-updated", onUpdated);
    return () =>
      window.removeEventListener("twiggy:commerce-updated", onUpdated);
  }, [appliedCode, loadAll]);

  const mutateGroceryQty = async (productId: string, qty: number) => {
    setError(null);
    const res = await fetch("/api/grocery/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, quantity: Math.max(0, qty) }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.message ?? "Failed to update grocery quantity.");
      return;
    }
    await loadAll(appliedCode);
    window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
  };

  const mutateFoodQty = async (dishId: string, qty: number) => {
    setError(null);
    const nextQty = Math.max(0, Math.min(20, Math.round(qty)));
    const seq = (foodReqSeqRef.current.get(dishId) ?? 0) + 1;
    foodReqSeqRef.current.set(dishId, seq);
    const prevFood = foodCart;
    if (prevFood) {
      const items =
        nextQty === 0
          ? prevFood.items.filter((i) => i.dishId !== dishId)
          : prevFood.items.map((i) =>
              i.dishId === dishId
                ? { ...i, quantity: nextQty, lineTotal: nextQty * i.unitPrice }
                : i,
            );
      const optimistic = recalculateCartOptimistic(prevFood, items);
      setFoodCart(optimistic);
      window.dispatchEvent(
        new CustomEvent("twiggy:commerce-updated", {
          detail: { source: "food", cart: optimistic },
        }),
      );
    }
    try {
      const res = await fetch("/api/commerce/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity: nextQty }),
      });
      const data = await res.json();
      if (foodReqSeqRef.current.get(dishId) !== seq) return;
      if (!res.ok) {
        setFoodCart(prevFood);
        if (prevFood) {
          window.dispatchEvent(
            new CustomEvent("twiggy:commerce-updated", {
              detail: { source: "food", cart: prevFood },
            }),
          );
        }
        setError(data?.message ?? "Failed to update food quantity.");
        return;
      }
      const updated = data as CartState;
      setFoodCart(updated);
      window.dispatchEvent(
        new CustomEvent("twiggy:commerce-updated", {
          detail: { source: "food", cart: updated },
        }),
      );
      await loadAll(appliedCode);
    } catch {
      if (foodReqSeqRef.current.get(dishId) !== seq) return;
      setFoodCart(prevFood);
      if (prevFood) {
        window.dispatchEvent(
          new CustomEvent("twiggy:commerce-updated", {
            detail: { source: "food", cart: prevFood },
          }),
        );
      }
      setError("Network error while updating quantity. Please try again.");
    }
  };

  const applyCoupon = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    setCouponInput(normalized);
    setAppliedCode(normalized || null);
    await loadAll(normalized || null);
  };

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

  const hasGrocery = (groceryCart?.items.length ?? 0) > 0;
  const hasFood = (foodCart?.items.length ?? 0) > 0;
  const foodGroups = useMemo(() => {
    if (!foodCart || foodCart.items.length === 0) return [];
    if (foodCart.restaurants && foodCart.restaurants.length > 0) {
      return foodCart.restaurants;
    }
    if (foodCart.restaurant) {
      return [
        {
          ...foodCart.restaurant,
          subtotal: foodCart.subtotal,
          taxAmount: foodCart.taxAmount,
          deliveryFee: foodCart.deliveryFee,
          totalAmount: foodCart.totalAmount,
          estimatedEtaMinutes: foodCart.estimatedEtaMinutes ?? 28,
          items: foodCart.items,
        },
      ];
    }
    return [];
  }, [foodCart]);

  const bill = useMemo(() => {
    const foodSubtotal = hasFood ? foodCart?.subtotal ?? 0 : 0;
    const foodTax = hasFood ? foodCart?.taxAmount ?? 0 : 0;
    const foodDelivery = hasFood ? foodCart?.deliveryFee ?? 0 : 0;
    const foodTotal = hasFood ? foodCart?.totalAmount ?? 0 : 0;

    const grocerySubtotal = hasGrocery ? groceryCart?.grocerySubtotalInr ?? 0 : 0;
    const groceryDelivery = hasGrocery ? groceryCart?.deliveryFeeInr ?? 0 : 0;
    const platformFee = hasGrocery ? groceryCart?.handlingFeeInr ?? 0 : 0;
    const groceryTax = hasGrocery ? groceryCart?.taxInr ?? 0 : 0;
    const discountTotal = hasGrocery ? groceryCart?.discountInr ?? 0 : 0;
    const groceryPayable = hasGrocery ? groceryCart?.payableInr ?? 0 : 0;

    const deliveryTotal = foodDelivery + groceryDelivery;
    const taxTotal = foodTax + groceryTax;
    const cutleryFee = 0;

    const combinedBeforeWallet = groceryPayable + foodTotal;
    const walletAvail = wallet?.balanceInr ?? 0;
    const walletApplied =
      useWallet || paymentChoice === "WALLET"
        ? Math.min(walletAvail, combinedBeforeWallet)
        : 0;
    const netPayable = Math.max(0, combinedBeforeWallet - walletApplied);
    return {
      foodSubtotal,
      foodTax,
      foodDelivery,
      foodTotal,
      grocerySubtotal,
      groceryDelivery,
      platformFee,
      groceryTax,
      discountTotal,
      groceryPayable,
      deliveryTotal,
      taxTotal,
      cutleryFee,
      combinedBeforeWallet,
      walletApplied,
      netPayable,
    };
  }, [hasGrocery, hasFood, groceryCart, foodCart, wallet, useWallet, paymentChoice]);

  const placeOrder = async () => {
    if (!hasGrocery && !hasFood) return;
    setBusy(true);
    setError(null);

    const apiPaymentMethod: "WALLET" | "COD" | "SIMULATED_ONLINE" =
      paymentChoice === "WALLET"
        ? "WALLET"
        : paymentChoice === "COD"
          ? "COD"
          : "SIMULATED_ONLINE";

    try {
      let nextFoodOrder: PlacedFoodOrderDTO | null = null;
      let nextGroceryOrder: PlacedGroceryOrderDTO | null = null;

      if (hasFood) {
        const prevRes = await fetch("/api/commerce/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deliveryAddress: address }),
        });
        const prevData = await prevRes.json();
        if (!prevRes.ok) {
          setError(
            prevData?.message ?? "Could not lock restaurant order preview.",
          );
          return;
        }
        const ordRes = await fetch("/api/commerce/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmationId: prevData.confirmation_id,
            deliveryAddress: address,
          }),
        });
        const ordData = await ordRes.json();
        if (!ordRes.ok) {
          setError(ordData?.message ?? "Could not place restaurant order.");
          return;
        }
        const ordList = (
          Array.isArray(ordData.orders) && ordData.orders.length > 0
            ? ordData.orders
            : [ordData]
        ) as Array<{
          order_id?: string;
          id?: string;
          restaurant?: { name?: string };
          totalAmount?: number;
          etaMinutes?: number;
          status?: string;
        }>;
        const primary = ordList[0] ?? {};
        const subOrders = ordList.map((o) => ({
          id: o.order_id ?? o.id ?? prevData.confirmation_id,
          restaurantName: o.restaurant?.name ?? "Kitchen",
          totalAmount: o.totalAmount ?? 0,
          etaMinutes: o.etaMinutes ?? 28,
        }));
        nextFoodOrder = {
          id: subOrders[0]?.id ?? prevData.confirmation_id,
          restaurantName:
            subOrders.length > 1
              ? subOrders.map((s) => s.restaurantName).join(" + ")
              : subOrders[0]?.restaurantName ??
                foodCart?.restaurant?.name ??
                "Kitchen",
          totalAmount:
            ordData.combinedTotalAmount ??
            foodCart?.totalAmount ??
            primary.totalAmount ??
            0,
          etaMinutes: Math.max(...subOrders.map((s) => s.etaMinutes), 28),
          status: primary.status ?? "PLACED",
          deliveryAddress: address,
          subOrders,
        };
      }

      if (hasGrocery) {
        const gRes = await fetch("/api/grocery/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idempotencyKey,
            deliveryAddress: address,
            instructions: `${instructions}${includeCutlery ? " · Include cutlery" : " · No cutlery (eco)"}`,
            paymentMethod: apiPaymentMethod,
            couponCode: groceryCart?.appliedCoupon?.code ?? null,
            useWallet: useWallet || paymentChoice === "WALLET",
          }),
        });
        const gData = await gRes.json();
        if (!gRes.ok) {
          setError(gData?.message ?? "Could not place grocery order.");
          return;
        }
        nextGroceryOrder = gData.order as PlacedGroceryOrderDTO;
      }

      setPlacedFoodOrder(nextFoodOrder);
      setPlacedGroceryOrder(nextGroceryOrder);
      setAppliedCode(null);
      setIdempotencyKey(
        `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      );
      await loadAll(null);
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));

      // Show 3.5-second Genie Spell-Casting celebration before Rider Tracking Map
      setSpellCasting(true);
      window.setTimeout(() => setSpellCasting(false), 3500);
    } finally {
      setBusy(false);
    }
  };

  const cancelPlacedGrocery = async () => {
    if (!placedGroceryOrder) return;
    setBusy(true);
    try {
      const res = await fetch("/api/grocery/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: placedGroceryOrder.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setPlacedGroceryOrder(data.order as PlacedGroceryOrderDTO);
        await loadAll(null);
      } else {
        setError(data?.message ?? "Could not cancel order.");
      }
    } finally {
      setBusy(false);
    }
  };

  const orderCompleted = Boolean(placedGroceryOrder || placedFoodOrder);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Storefront
          </Link>
          <p className="font-serif text-lg font-bold">Unified Checkout</p>
          <Link
            href="/grocery"
            className="text-xs font-semibold text-[#15803D] hover:underline"
          >
            Grocery →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 pb-28">
        {spellCasting ? (
          <GenieSpellCelebration />
        ) : orderCompleted ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-[#15803D]/25 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[#15803D]">
                <CheckCircle2 className="h-9 w-9 shrink-0" />
                <div>
                  <h1 className="font-serif text-2xl font-bold text-[#1C1917]">
                    {placedGroceryOrder?.status === "CANCELLED"
                      ? "Order Cancelled & Refunded"
                      : "Order Confirmed & Rider Assigned!"}
                  </h1>
                  <p className="text-xs text-[#57534E]">
                    {placedFoodOrder &&
                      (placedFoodOrder.subOrders &&
                      placedFoodOrder.subOrders.length > 1 ? (
                        <span>
                          Food Orders:{" "}
                          {placedFoodOrder.subOrders.map((s, idx) => (
                            <span key={s.id}>
                              {idx > 0 ? ", " : ""}
                              <strong className="font-mono">{s.id}</strong> (
                              {s.restaurantName})
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span>
                          Food Order{" "}
                          <strong className="font-mono">{placedFoodOrder.id}</strong>
                        </span>
                      ))}
                    {placedFoodOrder && placedGroceryOrder && " · "}
                    {placedGroceryOrder && (
                      <span>
                        Grocery Order{" "}
                        <strong className="font-mono">
                          {placedGroceryOrder.id}
                        </strong>
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-3 py-1 text-xs font-bold text-[#EA580C]">
                <Sparkles className="h-3.5 w-3.5" />
                Paid via {paymentChoice}
              </span>
            </div>

            <LiveRiderMap
              address={address}
              kitchenLabel={
                placedFoodOrder?.restaurantName ?? "Genie Express Store"
              }
              etaMinutes={placedFoodOrder?.etaMinutes ?? 14}
              status={
                placedGroceryOrder?.status ?? placedFoodOrder?.status ?? "PLACED"
              }
            />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/"
                className="rounded-xl bg-[#1C1917] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#EA580C]"
              >
                Back to Restaurants
              </Link>
              <Link
                href="/grocery"
                className="rounded-xl border border-[var(--border-hairline)] px-5 py-2.5 text-xs font-bold text-[#1C1917] hover:border-[#15803D]"
              >
                Shop More Groceries
              </Link>
              {placedGroceryOrder &&
                placedGroceryOrder.status !== "CANCELLED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelPlacedGrocery()}
                    className="rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2]"
                  >
                    Cancel Grocery &amp; Refund
                  </button>
                )}
            </div>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Left Column: Items, Address & Offers */}
            <div className="space-y-5 lg:col-span-2">
              {error && (
                <div className="rounded-2xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
                  {error}
                </div>
              )}

              {/* Restaurant Food Cart Sections (supports multiple restaurants) */}
              {hasFood &&
                foodGroups.map((group) => (
                  <section
                    key={group.id}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5"
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                        <UtensilsCrossed className="h-4 w-4 text-[#EA580C]" />
                        {group.name}
                      </h2>
                      <div className="flex items-center gap-2">
                        {foodGroups.length > 1 && (
                          <span className="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#57534E]">
                            Subtotal ₹{group.subtotal}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A3412]">
                          <Clock className="h-3 w-3" />
                          {group.estimatedEtaMinutes} mins
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-[var(--border-hairline)]">
                      {group.items.map((item) => (
                        <div
                          key={item.dishId}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[#1C1917]">
                              {item.name}
                            </p>
                            <p className="text-xs text-[#78716C]">
                              ₹{item.unitPrice} each
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-1.5 py-1">
                            <button
                              type="button"
                              onClick={() =>
                                void mutateFoodQty(item.dishId, item.quantity - 1)
                              }
                              aria-label={`Decrease ${item.name}`}
                              className="rounded p-1 hover:bg-[#FAF8F5]"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center text-xs font-bold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void mutateFoodQty(item.dishId, item.quantity + 1)
                              }
                              aria-label={`Increase ${item.name}`}
                              className="rounded p-1 hover:bg-[#FAF8F5]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <p className="w-16 text-right text-sm font-bold tabular-nums">
                            ₹{item.lineTotal}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}

              {/* Grocery Cart Items */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                    <ShoppingBasket className="h-4 w-4 text-[#15803D]" />
                    Genie Grocery ({groceryCart?.itemCount ?? 0} items)
                  </h2>
                  {groceryCart?.etaLabel && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                      <Clock className="h-3 w-3" />
                      {groceryCart.etaLabel}
                    </span>
                  )}
                </div>

                {!hasGrocery ? (
                  <div className="py-5 text-center text-xs text-[#78716C]">
                    <p>No grocery items in your cart.</p>
                    <Link
                      href="/grocery"
                      className="mt-2 inline-block font-semibold text-[#15803D] hover:underline"
                    >
                      Browse 10-min Groceries →
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {groceryCart!.items.map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-12 w-12 shrink-0 rounded-xl bg-[#FAF8F5] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[#1C1917]">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#78716C]">
                            {item.unit} · ₹{item.unitPriceInr.toFixed(0)} each
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-1.5 py-1">
                          <button
                            type="button"
                            onClick={() =>
                              void mutateGroceryQty(
                                item.productId,
                                item.quantity - 1,
                              )
                            }
                            aria-label={`Decrease ${item.name}`}
                            className="rounded p-1 hover:bg-[#FAF8F5]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void mutateGroceryQty(
                                item.productId,
                                item.quantity + 1,
                              )
                            }
                            aria-label={`Increase ${item.name}`}
                            className="rounded p-1 hover:bg-[#FAF8F5]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <p className="w-16 text-right text-sm font-bold tabular-nums">
                          ₹{item.lineTotalInr.toFixed(0)}
                        </p>

                        <button
                          type="button"
                          onClick={() => void mutateGroceryQty(item.productId, 0)}
                          aria-label={`Remove ${item.name}`}
                          className="text-[#A8A29E] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Delivery Address */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <h2 className="mb-3 font-serif text-lg font-bold">
                  Delivery Address
                </h2>
                <div className="space-y-3">
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Delivery address"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C]"
                  />
                  <input
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Delivery instructions (optional)"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2 text-xs outline-none focus:border-[#EA580C]"
                  />
                </div>
              </section>

              {/* Offers & Promo Codes */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 font-serif text-lg font-bold">
                    <Tag className="h-4 w-4 text-[#EA580C]" />
                    Offers &amp; Promo Codes
                  </h2>
                  {groceryCart?.bestCoupon && !groceryCart?.appliedCoupon && (
                    <button
                      type="button"
                      onClick={() =>
                        void applyCoupon(groceryCart.bestCoupon!.code)
                      }
                      className="rounded-full bg-[#FFF7ED] px-3 py-1 text-[11px] font-bold text-[#EA580C] hover:bg-[#FFEDD5]"
                    >
                      Apply Best ({groceryCart.bestCoupon.code})
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Enter promo code (e.g. GROCERY50, FRESH15, FREEDEL)"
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

                {groceryCart?.couponRejection && (
                  <p className="mt-2 text-xs font-medium text-[#B91C1C]">
                    {groceryCart.couponRejection}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(groceryCart?.coupons ?? []).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => void applyCoupon(c.code)}
                      className={`rounded-xl border p-3 text-left text-xs transition ${
                        groceryCart?.appliedCoupon?.code === c.code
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
                            Save ₹
                            {c.discountInr.toFixed(
                              c.discountInr % 1 === 0 ? 0 : 2,
                            )}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#78716C]">
                            Locked
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#57534E]">
                        {c.reason}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Summary Column: Wallet, Payment (UPI / Card / COD), Final Bill */}
            <div className="space-y-5">
              {/* Demo Wallet with Use Wallet Toggle */}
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

                <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold">
                  <span>Use Wallet Balance</span>
                  <input
                    type="checkbox"
                    checked={useWallet || paymentChoice === "WALLET"}
                    onChange={(e) => setUseWallet(e.target.checked)}
                    className="h-4 w-4 accent-[#EA580C]"
                  />
                </label>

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

              {/* Payment Method & Final Bill */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <h2 className="mb-3 font-serif text-lg font-bold">
                  Payment Method
                </h2>

                <div className="mb-4 space-y-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPaymentChoice("UPI")}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      paymentChoice === "UPI"
                        ? "border-[#EA580C] bg-[#FFF7ED] font-semibold"
                        : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-[#EA580C]" />
                      UPI (GPay / PhonePe / Paytm)
                    </span>
                    <span className="text-[10px] font-bold text-[#15803D]">
                      INSTANT
                    </span>
                  </button>

                  {paymentChoice === "UPI" && (
                    <div className="space-y-2 rounded-xl bg-[#FAF8F5] p-3">
                      <div className="flex gap-1.5">
                        {(["GPay", "PhonePe", "Paytm"] as const).map((app) => (
                          <button
                            key={app}
                            type="button"
                            onClick={() => setUpiApp(app)}
                            className={`flex-1 rounded-lg border py-1 text-[11px] font-bold ${
                              upiApp === app
                                ? "border-[#EA580C] bg-white text-[#EA580C]"
                                : "border-[var(--border-hairline)] text-[#57534E]"
                            }`}
                          >
                            {app}
                          </button>
                        ))}
                      </div>
                      <input
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="yourname@upi"
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setPaymentChoice("CARD")}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      paymentChoice === "CARD"
                        ? "border-[#EA580C] bg-[#FFF7ED] font-semibold"
                        : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#EA580C]" />
                      Credit / Debit Card
                    </span>
                    <span className="text-[10px] text-[#78716C]">VISA / MC</span>
                  </button>

                  {paymentChoice === "CARD" && (
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F5] p-3">
                      <input
                        value={`•••• •••• •••• ${cardLast4}`}
                        onChange={(e) =>
                          setCardLast4(e.target.value.slice(-4) || "4242")
                        }
                        aria-label="Demo card number"
                        className="col-span-3 rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 font-mono text-xs outline-none"
                      />
                      <input
                        defaultValue="09/28"
                        aria-label="Expiry"
                        className="col-span-2 rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 font-mono text-xs outline-none"
                      />
                      <input
                        defaultValue="•••"
                        aria-label="CVV"
                        className="rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 font-mono text-xs outline-none"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentChoice("WALLET");
                      setUseWallet(true);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      paymentChoice === "WALLET"
                        ? "border-[#EA580C] bg-[#FFF7ED] font-semibold"
                        : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-[#EA580C]" />
                      Genie Wallet Only
                    </span>
                    <span className="font-mono text-[11px] font-bold">
                      ₹{(wallet?.balanceInr ?? 0).toFixed(0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentChoice("COD")}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      paymentChoice === "COD"
                        ? "border-[#EA580C] bg-[#FFF7ED] font-semibold"
                        : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Banknote className="h-4 w-4 text-[#15803D]" />
                      Cash on Delivery (COD)
                    </span>
                  </button>
                </div>

                {/* Final Detailed Bill Breakdown */}
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[#57534E]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                    Detailed Bill Summary
                  </p>

                  {/* Food & Grocery Subtotals */}
                  <div className="flex justify-between">
                    <span>
                      Food Subtotal
                      {foodGroups.length > 1
                        ? ` (${foodGroups.length} kitchens)`
                        : ""}
                    </span>
                    <span className="tabular-nums text-[#1C1917]">
                      ₹{bill.foodSubtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Grocery Subtotal</span>
                    <span className="tabular-nums text-[#1C1917]">
                      ₹{bill.grocerySubtotal.toFixed(2)}
                    </span>
                  </div>

                  {/* Discount / Coupon */}
                  {bill.discountTotal > 0 ? (
                    <div className="flex justify-between font-semibold text-[#15803D]">
                      <span>
                        Discount {groceryCart?.appliedCoupon?.code ? `(${groceryCart.appliedCoupon.code})` : ""}
                      </span>
                      <span className="tabular-nums">
                        -₹{bill.discountTotal.toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Discount / Promo</span>
                      <span className="tabular-nums">₹0.00</span>
                    </div>
                  )}

                  {/* Delivery, Platform & Cutlery */}
                  <div className="flex justify-between">
                    <span>
                      Delivery Fee
                      {foodGroups.length > 1
                        ? hasGrocery
                          ? ` (${foodGroups.length} kitchens + Grocery)`
                          : ` (${foodGroups.length} kitchens × ₹30)`
                        : hasFood && hasGrocery
                          ? " (Food + Grocery)"
                          : ""}
                    </span>
                    <span className="tabular-nums text-[#1C1917]">
                      ₹{bill.deliveryTotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform &amp; Handling Fee</span>
                    <span className="tabular-nums text-[#1C1917]">
                      {bill.platformFee > 0 ? `₹${bill.platformFee.toFixed(2)}` : "₹0.00 (Waived)"}
                    </span>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-[#FAF8F5] px-2 py-1.5">
                    <span className="inline-flex items-center gap-2 text-[11px] text-[#44403C]">
                      <input
                        type="checkbox"
                        checked={includeCutlery}
                        onChange={(e) => setIncludeCutlery(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#EA580C]"
                      />
                      Cutlery &amp; Packaging{" "}
                      <span className="text-[#78716C]">
                        ({includeCutlery ? "Included" : "No cutlery · Eco"})
                      </span>
                    </span>
                    <span className="tabular-nums text-[11px] font-semibold text-[#15803D]">
                      Free
                    </span>
                  </label>

                  {/* Taxes */}
                  <div className="flex justify-between">
                    <span>Taxes &amp; GST (5%)</span>
                    <span className="tabular-nums text-[#1C1917]">
                      ₹{bill.taxTotal.toFixed(2)}
                    </span>
                  </div>

                  {/* Subtotal before wallet */}
                  <div className="flex justify-between border-t border-dashed border-[var(--border-hairline)] pt-1.5 font-semibold text-[#1C1917]">
                    <span>Total Bill</span>
                    <span className="tabular-nums">
                      ₹{bill.combinedBeforeWallet.toFixed(2)}
                    </span>
                  </div>

                  {bill.walletApplied > 0 && (
                    <div className="flex justify-between font-semibold text-[#15803D]">
                      <span>Wallet Applied</span>
                      <span className="tabular-nums">
                        -₹{bill.walletApplied.toFixed(2)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-base font-bold text-[#1C1917]">
                    <span>Final Payable</span>
                    <span className="tabular-nums">
                      ₹{bill.netPayable.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[#78716C]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
                  <span>
                    Restaurant orders are locked with SHA-256 confirmation_id.
                  </span>
                </div>

                <button
                  type="button"
                  disabled={
                    busy ||
                    (!hasGrocery && !hasFood) ||
                    address.trim().length < 5
                  }
                  onClick={() => void placeOrder()}
                  className="mt-4 w-full rounded-xl bg-[#EA580C] py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#C2410C] active:scale-[0.99] disabled:bg-[#E7E5E4] disabled:text-[#A8A29E]"
                >
                  {busy
                    ? "Confirming & Sealing Order…"
                    : `Pay ₹${bill.netPayable.toFixed(2)} & Place Order`}
                </button>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
