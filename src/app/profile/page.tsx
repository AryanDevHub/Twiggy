"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock,
  LogOut,
  Plus,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Trash2,
  Utensils,
} from "lucide-react";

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

export default function ProfileTasteDnaPage() {
  const router = useRouter();
  const [dna, setDna] = useState<TasteDnaDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [newKind, setNewKind] = useState("cuisine");
  const [newValue, setNewValue] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/personalization", { cache: "no-store" });
      if (res.status === 401) {
        setDna(null);
        return;
      }
      if (res.ok) setDna((await res.json()) as TasteDnaDTO);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
    const res = await fetch(`/api/personalization?preferenceId=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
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

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Marketplace
          </Link>
          <p className="font-serif text-lg font-bold">Your Genie Taste DNA</p>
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
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {loading ? (
          <div className="h-64 animate-pulse rounded-3xl bg-white" />
        ) : !dna ? (
          <div className="mx-auto max-w-md rounded-3xl border border-[var(--border-hairline)] bg-white p-8 text-center">
            <Sparkles className="mx-auto h-9 w-9 text-[#EA580C]" />
            <h1 className="mt-3 font-serif text-2xl font-bold">Sign in to view your Taste DNA</h1>
            <p className="mt-1 text-xs text-[#78716C]">
              Create an account, sign in, or continue as a guest to track your personal food and grocery preferences.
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
                  {dna.user.email ?? "Isolated guest profile"} · {dna.user.city} · Diet:{" "}
                  <strong className="uppercase">{dna.user.diet}</strong> · Budget: ₹{dna.user.budget}
                  {dna.user.allergens.length > 0 && ` · Avoiding: ${dna.user.allergens.join(", ")}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void togglePersonalization()}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  dna.user.personalizationEnabled
                    ? "bg-white text-[#EA580C]"
                    : "bg-white/20 text-white"
                }`}
              >
                Personalization: {dna.user.personalizationEnabled ? "ON" : "OFF"}
              </button>
            </section>

            {/* Real Activity Metrics */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <Utensils className="h-4 w-4 text-[#EA580C]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">{dna.insights.foodOrderCount}</p>
                <p className="text-[11px] text-[#78716C]">Food orders</p>
              </div>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <ShoppingBasket className="h-4 w-4 text-[#15803D]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">{dna.insights.groceryOrderCount}</p>
                <p className="text-[11px] text-[#78716C]">Grocery orders</p>
              </div>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <Sparkles className="h-4 w-4 text-[#D97706]" />
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {dna.insights.avgFoodOrderInr ? `₹${dna.insights.avgFoodOrderInr}` : "—"}
                </p>
                <p className="text-[11px] text-[#78716C]">Avg food order</p>
              </div>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
                <Clock className="h-4 w-4 text-[#57534E]" />
                <p className="mt-2 text-2xl font-bold">{dna.insights.peakOrderWindow ?? "—"}</p>
                <p className="text-[11px] text-[#78716C]">Usual meal window</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Preferences with Source + Confidence */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-serif text-lg font-bold">Saved Preferences</h2>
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
                    No saved preferences yet. Order food or add explicit preferences above.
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
                  <h2 className="mb-3 font-serif text-lg font-bold">Top Cuisines & Dishes</h2>
                  {dna.insights.topCuisines.length === 0 ? (
                    <p className="text-xs text-[#78716C]">
                      No order history yet — Genie never fabricates past orders.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {dna.insights.topCuisines.map((c) => (
                        <li key={c.cuisine} className="flex items-center justify-between">
                          <span className="font-semibold">{c.cuisine}</span>
                          <span className="text-[11px] text-[#78716C]">{c.explanation}</span>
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
                  <h2 className="mb-2 font-serif text-lg font-bold">Frequently Purchased Groceries</h2>
                  {dna.insights.frequentGroceries.length === 0 ? (
                    <p className="text-xs text-[#78716C]">
                      Complete a demo grocery order to see repeat pantry staples here.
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
