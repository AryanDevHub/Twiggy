"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  FlaskConical,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { ALLERGENS, CITIES, type Diet, type FitnessGoal } from "@/types/twiggy";
import { DEMO_CUSTOMER_PROFILE } from "@/lib/demo-fixtures";

export default function GuestCustomerDemoPage() {
  const router = useRouter();
  const [name, setName] = useState<string>(DEMO_CUSTOMER_PROFILE.name);
  const [city, setCity] = useState<string>(DEMO_CUSTOMER_PROFILE.city);
  const [diet, setDiet] = useState<Diet>(DEMO_CUSTOMER_PROFILE.diet);
  const [allergens, setAllergens] = useState<string[]>(DEMO_CUSTOMER_PROFILE.allergens);
  const [budget, setBudget] = useState<number>(DEMO_CUSTOMER_PROFILE.budget);
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>(DEMO_CUSTOMER_PROFILE.fitnessGoal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const autoFillDemo = () => {
    setName(DEMO_CUSTOMER_PROFILE.name);
    setCity(DEMO_CUSTOMER_PROFILE.city);
    setDiet(DEMO_CUSTOMER_PROFILE.diet);
    setAllergens([...DEMO_CUSTOMER_PROFILE.allergens]);
    setBudget(DEMO_CUSTOMER_PROFILE.budget);
    setFitnessGoal(DEMO_CUSTOMER_PROFILE.fitnessGoal);
    setError(null);
  };

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const enterDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const guestRes = await fetch("/api/auth/guest?demo=1", { method: "POST" });
      if (!guestRes.ok) {
        setError("Could not initialize isolated guest session.");
        return;
      }
      const profileRes = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "Guest Diner",
          city,
          diet,
          allergens,
          budget: Number(budget) || 500,
          fitnessGoal,
        }),
      });
      if (!profileRes.ok) {
        setError("Could not save demo dietary preferences.");
        return;
      }
      window.dispatchEvent(new CustomEvent("twiggy:commerce-updated"));
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while starting customer demo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-8 text-[#1C1917] sm:px-6">
      <div className="mx-auto max-w-xl">
        {/* Clear Demo Banner */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EA580C]/30 bg-[#FFF7ED] px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#9A3412]">
            <FlaskConical className="h-4 w-4 text-[#EA580C]" />
            DEMO MODE · Isolated Customer Experience
          </span>
          <span className="text-[11px] text-[#78716C]">
            No OTP, no real payments, no production impact
          </span>
        </div>

        <Link
          href="/login"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sign In
        </Link>

        <div className="rounded-3xl border border-[var(--border-hairline)] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-serif text-2xl font-bold tracking-tight">
                Customer Demo Profile
              </h1>
              <p className="mt-1 text-xs text-[#78716C]">
                Inspect or customize dietary guardrails before entering the customer marketplace.
              </p>
            </div>
            <button
              type="button"
              onClick={autoFillDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EA580C]/30 bg-[#FFF7ED] px-3 py-2 text-xs font-bold text-[#EA580C] transition hover:bg-[#EA580C] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auto-fill Demo Details
            </button>
          </div>

          <form onSubmit={enterDemo} className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                  Display Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                  City
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                  Diet Guardrail
                </label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
                >
                  <option value="veg">Pure Veg</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                  Order Budget (₹)
                </label>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                  Fitness Goal
                </label>
                <select
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value as FitnessGoal)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
                >
                  <option value="balanced">Balanced</option>
                  <option value="high_protein">High Protein</option>
                  <option value="calorie_deficit">Light / Calorie Deficit</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#57534E]">
                Allergens (Hard-Blocked Server-Side)
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((item) => {
                  const active = allergens.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAllergen(item)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? "border-[#EA580C] bg-[#EA580C] text-white"
                          : "border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#EA580C]"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-2xl bg-[#F5F2EC] px-3.5 py-2.5 text-xs text-[#57534E]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#15803D]" />
              <span>
                Allergen &amp; diet restrictions are enforced deterministically on the backend across both UI &amp; Genie AI.
              </span>
            </div>

            {error && (
              <p className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-3 text-sm font-bold text-white transition hover:bg-[#EA580C] disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}
              Enter Customer Demo →
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
