"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  Clock,
  History,
  LogOut,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Trash2,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  ALLERGENS,
  CITIES,
  type Diet,
  type FitnessGoal,
} from "@/types/twiggy";

interface TasteDnaDTO {
  user: {
    id: string;
    name: string;
    email: string | null;
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
    fitnessGoal: string | null;
    isGuest: boolean;
    isDemo: boolean;
    personalizationEnabled: boolean;
  };
  insights: {
    foodOrderCount: number;
    groceryOrderCount: number;
    avgFoodOrderInr: number | null;
    avgGroceryOrderInr: number | null;
    peakOrderWindow: string | null;
    topCuisines: Array<{ cuisine: string; count: number; explanation: string }>;
    topDishes: Array<{ name: string; count: number }>;
    topRestaurants: Array<{ id: string; name: string; count: number }>;
    frequentGroceries: Array<{ productId: string; name: string; count: number }>;
  };
  preferences: Array<{
    id: string;
    kind: string;
    value: string;
    source: string;
    isExplicit: boolean;
    supportingCount: number;
    effectiveConfidence: number;
    lastObservedAt: string;
  }>;
  safetyNote: string;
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

const DIET_OPTIONS: Array<{ value: Diet; label: string }> = [
  { value: "veg", label: "Pure Veg" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];

const FITNESS_OPTIONS: Array<{ value: FitnessGoal; label: string }> = [
  { value: "balanced", label: "Balanced" },
  { value: "high_protein", label: "High Protein" },
  { value: "calorie_deficit", label: "Light Meal" },
];

const TOP_UP_PRESETS = [100, 250, 500, 1000] as const;

function formatTxTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ProfileTasteDnaPage() {
  const router = useRouter();
  const [dna, setDna] = useState<TasteDnaDTO | null>(null);
  const [wallet, setWallet] = useState<WalletDTO | null>(null);
  const [loading, setLoading] = useState(true);

  // Preferences state
  const [newKind, setNewKind] = useState("cuisine");
  const [newValue, setNewValue] = useState("");
  const [busy, setBusy] = useState(false);

  // Wallet state
  const [customAmount, setCustomAmount] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [showAllTx, setShowAllTx] = useState(false);

  // Account & Safety settings state
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("Bengaluru");
  const [editDiet, setEditDiet] = useState<Diet>("veg");
  const [editBudget, setEditBudget] = useState(500);
  const [editGoal, setEditGoal] = useState<FitnessGoal>("balanced");
  const [editAllergens, setEditAllergens] = useState<string[]>([]);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const syncFormFromDna = useCallback((data: TasteDnaDTO) => {
    setEditName(data.user.name);
    setEditCity(data.user.city);
    setEditDiet((data.user.diet as Diet) || "veg");
    setEditBudget(data.user.budget || 500);
    setEditGoal((data.user.fitnessGoal as FitnessGoal) || "balanced");
    setEditAllergens(data.user.allergens ?? []);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, wRes] = await Promise.all([
        fetch("/api/personalization", { cache: "no-store" }),
        fetch("/api/grocery/wallet", { cache: "no-store" }),
      ]);
      if (pRes.status === 401) {
        setDna(null);
        return;
      }
      if (pRes.ok) {
        const data = (await pRes.json()) as TasteDnaDTO;
        setDna(data);
        syncFormFromDna(data);
      }
      if (wRes.ok) {
        setWallet((await wRes.json()) as WalletDTO);
      }
    } finally {
      setLoading(false);
    }
  }, [syncFormFromDna]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTopUp = async (amountInr: number) => {
    setWalletMsg(null);
    const rounded = Math.round(amountInr);
    if (!Number.isFinite(rounded) || rounded < 10 || rounded > 5000) {
      setWalletMsg({
        kind: "error",
        text: "Enter an amount between ₹10 and ₹5,000.",
      });
      return;
    }
    setWalletBusy(true);
    try {
      const res = await fetch("/api/grocery/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountInr: rounded }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWalletMsg({
          kind: "error",
          text: data?.message ?? "Could not add money to wallet.",
        });
        return;
      }
      setWallet(data as WalletDTO);
      setCustomAmount("");
      setWalletMsg({
        kind: "success",
        text: `Added ₹${rounded} demo funds to your Genie Wallet!`,
      });
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
    } catch {
      setWalletMsg({
        kind: "error",
        text: "Network error while adding funds. Please try again.",
      });
    } finally {
      setWalletBusy(false);
    }
  };

  const toggleAllergen = (a: string) => {
    setEditAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a],
    );
  };

  const saveAccountSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    setAccountMsg(null);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim() || undefined,
          city: editCity,
          diet: editDiet,
          budget: Math.max(100, Math.min(50000, Math.round(editBudget))),
          fitnessGoal: editGoal,
          allergens: editAllergens,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAccountMsg({
          kind: "error",
          text: data?.message ?? "Could not save profile settings.",
        });
        return;
      }
      // Re-fetch DNA so header banner & safety summary stay 100% in sync
      const dnaRes = await fetch("/api/personalization", { cache: "no-store" });
      if (dnaRes.ok) {
        const refreshed = (await dnaRes.json()) as TasteDnaDTO;
        setDna(refreshed);
        syncFormFromDna(refreshed);
      }
      setAccountMsg({
        kind: "success",
        text: "Profile, diet, and safety guardrails updated.",
      });
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
    } catch {
      setAccountMsg({
        kind: "error",
        text: "Network error while saving settings.",
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const addPreference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newValue.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/personalization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: newKind, value: newValue.trim() }),
      });
      if (res.ok) {
        setDna((await res.json()) as TasteDnaDTO);
        setNewValue("");
      }
    } finally {
      setBusy(false);
    }
  };

  const removePref = async (id: string) => {
    const res = await fetch(
      `/api/personalization?preferenceId=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    if (res.ok) setDna((await res.json()) as TasteDnaDTO);
  };

  const clearInferred = async () => {
    const res = await fetch("/api/personalization?clearInferred=true", {
      method: "DELETE",
    });
    if (res.ok) setDna((await res.json()) as TasteDnaDTO);
  };

  const togglePersonalization = async () => {
    if (!dna) return;
    const res = await fetch("/api/personalization", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizationEnabled: !dna.user.personalizationEnabled,
      }),
    });
    if (res.ok) setDna((await res.json()) as TasteDnaDTO);
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const txList = wallet?.transactions ?? [];
  const visibleTxs = showAllTx ? txList : txList.slice(0, 5);
  const totalAdded = txList
    .filter((t) => t.type === "CREDIT")
    .reduce((s, t) => s + t.amountInr, 0);
  const totalRefunds = txList
    .filter((t) => t.type === "REFUND")
    .reduce((s, t) => s + t.amountInr, 0);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Marketplace</span>
            <span className="sm:hidden">Home</span>
          </Link>
          <p className="font-serif text-base font-bold sm:text-lg">
            Your Profile &amp; Wallet
          </p>
          <div className="flex items-center gap-2">
            <Link
              href="/orders"
              className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C] sm:inline-flex"
            >
              <Package className="h-3.5 w-3.5" />
              Orders
            </Link>
            {dna ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#B91C1C] hover:text-[#B91C1C]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <Link
                href="/login"
                className="rounded-full bg-[#EA580C] px-4 py-1.5 text-xs font-bold text-white"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 pb-24">
        {loading ? (
          <div className="space-y-4">
            <div className="h-28 animate-pulse rounded-3xl bg-white" />
            <div className="h-52 animate-pulse rounded-3xl bg-white" />
          </div>
        ) : !dna ? (
          <div className="mx-auto max-w-md rounded-3xl border border-[var(--border-hairline)] bg-white p-8 text-center">
            <Sparkles className="mx-auto h-9 w-9 text-[#EA580C]" />
            <h1 className="mt-3 font-serif text-2xl font-bold">
              Sign in to view your Profile &amp; Wallet
            </h1>
            <p className="mt-1 text-xs text-[#78716C]">
              Create an account, sign in, or continue as a guest to manage your
              Genie Wallet, diet guardrails, and Taste DNA.
            </p>
            <Link
              href="/login"
              className="mt-5 inline-block rounded-xl bg-[#EA580C] px-6 py-2.5 text-sm font-bold text-white"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Identity Banner */}
            <section className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#EA580C] to-[#9A3412] p-6 text-white sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-serif text-2xl font-bold">{dna.user.name}</h1>
                  {dna.user.isDemo && (
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                      Judge Demo Data
                    </span>
                  )}
                  {dna.user.isGuest && (
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                      Guest Session
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-orange-50">
                  {dna.user.email ?? "Isolated guest profile"} · {dna.user.city} ·
                  Diet: <strong className="uppercase">{dna.user.diet}</strong> ·
                  Budget: ₹{dna.user.budget}
                  {dna.user.allergens.length > 0 &&
                    ` · Avoiding: ${dna.user.allergens.join(", ")}`}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href="/orders"
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                  >
                    <Package className="h-3 w-3" /> Track Orders
                  </Link>
                  <Link
                    href="/orders?tab=history"
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                  >
                    <History className="h-3 w-3" /> Order History
                  </Link>
                  <Link
                    href="/checkout"
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                  >
                    <ShoppingBag className="h-3 w-3" /> Checkout
                  </Link>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void togglePersonalization()}
                className={`shrink-0 self-start rounded-full px-4 py-2 text-xs font-bold transition sm:self-center ${
                  dna.user.personalizationEnabled
                    ? "bg-white text-[#EA580C]"
                    : "bg-white/20 text-white"
                }`}
              >
                Personalization: {dna.user.personalizationEnabled ? "ON" : "OFF"}
              </button>
            </section>

            {/* Genie Wallet & Add Money Card */}
            <section className="rounded-3xl border border-[var(--border-hairline)] bg-white p-5 shadow-xs sm:p-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                {/* Left: Balance + Quick Stats */}
                <div className="flex flex-col justify-between rounded-2xl border border-[#EA580C]/20 bg-gradient-to-br from-[#FFF7ED] via-white to-[#FEF3C7]/40 p-5 lg:col-span-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-bold text-[#9A3412]">
                        <Wallet className="h-4 w-4 text-[#EA580C]" />
                        Genie Wallet
                      </span>
                      <span className="rounded-full bg-[#EA580C]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#EA580C]">
                        Demo Funds
                      </span>
                    </div>
                    <p className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-[#1C1917] sm:text-4xl">
                      ₹{(wallet?.balanceInr ?? 0).toFixed(2)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#78716C]">
                      Instant 1-tap checkout for restaurants &amp; Genie Grocery (no
                      real money charged).
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#EA580C]/15 pt-3 text-[11px]">
                    <div>
                      <p className="text-[#78716C]">Total Added</p>
                      <p className="font-mono font-bold tabular-nums text-[#15803D]">
                        ₹{totalAdded.toFixed(0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Refunds Received</p>
                      <p className="font-mono font-bold tabular-nums text-[#1C1917]">
                        ₹{totalRefunds.toFixed(0)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right: Add Money Form & Presets */}
                <div className="flex flex-col justify-between space-y-4 lg:col-span-3">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-[#1C1917]">
                      Add Money to Wallet
                    </h2>
                    <p className="mt-0.5 text-xs text-[#78716C]">
                      Choose a quick amount or enter any value between ₹10 and ₹5,000.
                    </p>

                    <div className="mt-3 grid grid-cols-4 gap-2">
                      {TOP_UP_PRESETS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={walletBusy}
                          onClick={() => void handleTopUp(amt)}
                          className="rounded-xl border border-[#EA580C]/30 bg-[#FFF7ED] py-2.5 font-mono text-xs font-bold text-[#EA580C] transition hover:bg-[#EA580C] hover:text-white active:scale-95 disabled:opacity-50 sm:text-sm"
                        >
                          +₹{amt}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleTopUp(Number(customAmount));
                      }}
                      className="mt-3 flex gap-2"
                    >
                      <div className="flex flex-1 items-center rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 focus-within:border-[#EA580C]">
                        <span className="font-mono text-sm font-bold text-[#57534E]">
                          ₹
                        </span>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          step={1}
                          value={customAmount}
                          onChange={(e) => setCustomAmount(e.target.value)}
                          placeholder="Enter custom amount (10–5000)"
                          className="w-full bg-transparent px-2 py-2.5 font-mono text-sm outline-none placeholder:font-sans placeholder:text-xs placeholder:text-[#78716C]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={walletBusy || !customAmount}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#EA580C] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#C2410C] active:scale-95 disabled:opacity-50 sm:px-5 sm:text-sm"
                      >
                        <Plus className="h-4 w-4" />
                        {walletBusy ? "Adding..." : "Add Money"}
                      </button>
                    </form>

                    {walletMsg && (
                      <p
                        className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                          walletMsg.kind === "success"
                            ? "bg-[#F0FDF4] text-[#15803D]"
                            : "bg-[#FEF2F2] text-[#B91C1C]"
                        }`}
                      >
                        {walletMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Transaction History */}
                  <div className="border-t border-[var(--border-hairline)] pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-[#78716C]">
                        Recent Wallet Transactions ({txList.length})
                      </p>
                      {txList.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setShowAllTx((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA580C] hover:underline"
                        >
                          {showAllTx ? "Show less" : "View all"}
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              showAllTx ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {txList.length === 0 ? (
                      <p className="rounded-xl bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#78716C]">
                        No wallet activity yet. Add demo funds above to get started.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3">
                        {visibleTxs.map((tx) => {
                          const isCredit =
                            tx.type === "CREDIT" || tx.type === "REFUND";
                          return (
                            <li
                              key={tx.id}
                              className="flex items-center justify-between gap-3 py-2.5 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                                    tx.type === "REFUND"
                                      ? "bg-blue-50 text-blue-600"
                                      : isCredit
                                        ? "bg-[#F0FDF4] text-[#15803D]"
                                        : "bg-[#FEF2F2] text-[#B91C1C]"
                                  }`}
                                >
                                  {tx.type === "REFUND" ? (
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  ) : isCredit ? (
                                    <ArrowDownLeft className="h-3.5 w-3.5" />
                                  ) : (
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#1C1917]">
                                    {tx.description}
                                  </p>
                                  <p className="text-[10px] text-[#78716C]">
                                    {tx.type} · {formatTxTime(tx.createdAt)}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 font-mono font-bold tabular-nums ${
                                  isCredit ? "text-[#15803D]" : "text-[#B91C1C]"
                                }`}
                              >
                                {isCredit ? "+" : "-"}₹{tx.amountInr.toFixed(2)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Real Activity Metrics */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Link
                href="/orders?tab=history"
                className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4 transition hover:border-[#EA580C]/40"
              >
                <Utensils className="h-4 w-4 text-[#EA580C]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {dna.insights.foodOrderCount}
                </p>
                <p className="text-[11px] text-[#78716C]">Food orders</p>
              </Link>
              <Link
                href="/orders?tab=history"
                className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4 transition hover:border-[#15803D]/40"
              >
                <ShoppingBasket className="h-4 w-4 text-[#15803D]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {dna.insights.groceryOrderCount}
                </p>
                <p className="text-[11px] text-[#78716C]">Grocery orders</p>
              </Link>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <Sparkles className="h-4 w-4 text-[#D97706]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {dna.insights.avgFoodOrderInr
                    ? `₹${dna.insights.avgFoodOrderInr}`
                    : "—"}
                </p>
                <p className="text-[11px] text-[#78716C]">Avg food order</p>
              </div>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <Clock className="h-4 w-4 text-[#57534E]" />
                <p className="mt-2 text-2xl font-bold">
                  {dna.insights.peakOrderWindow ?? "—"}
                </p>
                <p className="text-[11px] text-[#78716C]">Usual meal window</p>
              </div>
            </div>

            {/* Account, Diet & Safety Guardrails Editor */}
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-bold">
                    Account, Diet &amp; Allergen Safety
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Enforced server-side on every restaurant search, cart add, and
                    MCP tool call.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[10px] font-bold text-[#15803D]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Hard Block Active
                </span>
              </div>

              <form onSubmit={saveAccountSettings} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="block text-xs">
                    <span className="mb-1 block font-semibold text-[#57534E]">
                      Display Name
                    </span>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-sm outline-none focus:border-[#EA580C]"
                    />
                  </label>

                  <label className="block text-xs">
                    <span className="mb-1 block font-semibold text-[#57534E]">
                      City
                    </span>
                    <select
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-sm outline-none focus:border-[#EA580C]"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="mb-1 block font-semibold text-[#57534E]">
                      Meal Budget Target (₹)
                    </span>
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      step={50}
                      value={editBudget}
                      onChange={(e) => setEditBudget(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 font-mono text-sm outline-none focus:border-[#EA580C]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-[#57534E]">
                      Dietary Preference
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {DIET_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEditDiet(opt.value)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                            editDiet === opt.value
                              ? "bg-[#1C1917] text-white"
                              : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#EA580C]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-[#57534E]">
                      Fitness Goal
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {FITNESS_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEditGoal(opt.value)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                            editGoal === opt.value
                              ? "bg-[#EA580C] text-white"
                              : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#EA580C]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#57534E]">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#B91C1C]" />
                    Allergens to Block
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGENS.map((allergen) => {
                      const active = editAllergens.includes(allergen);
                      return (
                        <button
                          key={allergen}
                          type="button"
                          onClick={() => toggleAllergen(allergen)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                            active
                              ? "border border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
                              : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#B91C1C]/40"
                          }`}
                        >
                          {allergen.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {accountMsg ? (
                    <p
                      className={`text-xs font-semibold ${
                        accountMsg.kind === "success"
                          ? "text-[#15803D]"
                          : "text-[#B91C1C]"
                      }`}
                    >
                      {accountMsg.text}
                    </p>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#EA580C] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingAccount ? "Saving..." : "Save Settings"}
                  </button>
                </div>
              </form>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Preferences with Source + Confidence */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-serif text-lg font-bold">
                    Saved Preferences
                  </h2>
                  <button
                    type="button"
                    onClick={() => void clearInferred()}
                    className="text-[11px] font-semibold text-[#B91C1C] hover:underline"
                  >
                    Clear inferred history
                  </button>
                </div>

                <form onSubmit={addPreference} className="mb-4 flex gap-2">
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value)}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-2 text-xs font-semibold outline-none"
                  >
                    <option value="cuisine">Cuisine</option>
                    <option value="ingredient">Ingredient</option>
                    <option value="dislike">Dislike</option>
                    <option value="spice">Spice</option>
                    <option value="nutrition_goal">Goal</option>
                  </select>
                  <input
                    value={newValue}
                    onChange={(e) => setNewValue(e.target.value)}
                    placeholder="Add explicit preference (e.g. paneer, mild)"
                    className="flex-1 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs outline-none focus:border-[#EA580C]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#EA580C] px-3 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </form>

                {dna.preferences.length === 0 ? (
                  <p className="py-4 text-xs text-[#78716C]">
                    No saved preferences yet. Order food or add explicit
                    preferences above.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {dna.preferences.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-bold capitalize">{p.value}</span>
                          <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-medium capitalize text-[#57534E]">
                            {p.kind.replace(/_/g, " ")}
                          </span>
                          <span
                            className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              p.isExplicit
                                ? "bg-[#15803D]/10 text-[#15803D]"
                                : "bg-[#D97706]/10 text-[#92400E]"
                            }`}
                          >
                            {p.isExplicit
                              ? "Explicit"
                              : `Inferred · ${Math.round(p.effectiveConfidence * 100)}%`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removePref(p.id)}
                          aria-label={`Remove ${p.value}`}
                          className="text-[#78716C] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <p className="mt-4 flex items-start gap-1.5 rounded-xl bg-[#F0FDF4] p-2.5 text-[10px] text-[#15803D]">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {dna.safetyNote}
                </p>
              </section>

              {/* Cuisines, Dishes & Groceries from REAL History */}
              <section className="space-y-4">
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                  <h2 className="mb-3 font-serif text-lg font-bold">
                    Top Cuisines &amp; Dishes
                  </h2>
                  {dna.insights.topCuisines.length === 0 ? (
                    <p className="text-xs text-[#78716C]">
                      No order history yet — Genie never fabricates past orders.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {dna.insights.topCuisines.map((c) => (
                        <li
                          key={c.cuisine}
                          className="flex items-center justify-between"
                        >
                          <span className="font-semibold">{c.cuisine}</span>
                          <span className="text-[11px] text-[#78716C]">
                            {c.explanation}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {dna.insights.topDishes.length > 0 && (
                    <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                        Most ordered dishes
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {dna.insights.topDishes.map((d) => (
                          <span
                            key={d.name}
                            className="rounded-full bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-semibold text-[#9A3412]"
                          >
                            {d.name} ×{d.count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                  <h2 className="mb-2 font-serif text-lg font-bold">
                    Frequently Purchased Groceries
                  </h2>
                  {dna.insights.frequentGroceries.length === 0 ? (
                    <p className="text-xs text-[#78716C]">
                      Complete a demo grocery order to see repeat pantry staples
                      here.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {dna.insights.frequentGroceries.map((g) => (
                        <span
                          key={g.productId}
                          className="rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]"
                        >
                          {g.name} ×{g.count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
