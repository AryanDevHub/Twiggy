"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Plus,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import { CITIES } from "@/types/twiggy";

interface SampleDishDraft {
  name: string;
  category: string;
  price: number;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
  prepMinutes: number;
}

const DEFAULT_DISH: SampleDishDraft = {
  name: "Smoked Paneer Tikka Platter",
  category: "Starters",
  price: 280,
  vegType: "veg",
  jainFriendly: false,
  allergens: ["dairy"],
  prepMinutes: 16,
};

function PartnerApplyInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isDemoMode = searchParams.get("demo") === "1";

  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [description, setDescription] = useState("");
  const [openHours, setOpenHours] = useState("10:00-23:30");
  const [fssaiNumber, setFssaiNumber] = useState("");
  const [dishes, setDishes] = useState<SampleDishDraft[]>([DEFAULT_DISH]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);

  const autoFillDemoRestaurant = () => {
    setRestaurantName("Saffron & Clay Kitchen");
    setOwnerName("Vikramaditya Rao");
    setPhone("+91 80 4000 1234");
    setCity("Bengaluru");
    setAddress("100 Feet Road, Indiranagar, Bengaluru");
    setCuisine("North Indian, Tandoor");
    setDescription(
      "Artisanal wood-fired tandoor, slow-simmered dals, and sattvic Jain thalis crafted fresh.",
    );
    setOpenHours("10:00-23:30");
    setFssaiNumber("11223344556677");
    setDishes([
      {
        name: "Smoked Paneer Tikka Platter",
        category: "Starters",
        price: 280,
        vegType: "veg",
        jainFriendly: false,
        allergens: ["dairy"],
        prepMinutes: 16,
      },
      {
        name: "Dal Makhani & Garlic Naan Bowl",
        category: "Mains",
        price: 240,
        vegType: "veg",
        jainFriendly: false,
        allergens: ["dairy", "gluten"],
        prepMinutes: 18,
      },
      {
        name: "Jain Sattvic Thali",
        category: "Thalis",
        price: 260,
        vegType: "veg",
        jainFriendly: true,
        allergens: ["dairy"],
        prepMinutes: 20,
      },
    ]);
    setError(null);
  };

  const addDishRow = () => {
    setDishes((prev) => [
      ...prev,
      {
        name: "",
        category: "Mains",
        price: 200,
        vegType: "veg",
        jainFriendly: false,
        allergens: [],
        prepMinutes: 18,
      },
    ]);
  };

  const updateDishRow = (idx: number, patch: Partial<SampleDishDraft>) => {
    setDishes((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)),
    );
  };

  const removeDishRow = (idx: number) => {
    setDishes((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const payload = {
      restaurantName,
      ownerName,
      phone,
      city,
      address,
      cuisine,
      description,
      openHours,
      fssaiNumber,
      initialMenu: dishes,
    };

    try {
      if (isDemoMode) {
        const res = await fetch("/api/partner/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.message ?? "Could not start demo restaurant session.");
          return;
        }
        router.push("/partner?demo=1");
        router.refresh();
        return;
      }

      const res = await fetch("/api/partner/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        setError(data?.message ?? "Application submission failed.");
        return;
      }
      setSubmittedAppId(data.application?.id ?? "SUBMITTED");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (submittedAppId) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] px-4 py-12 text-[#1C1917]">
        <div className="mx-auto max-w-lg rounded-3xl border border-[var(--border-hairline)] bg-[#FFFFFF]/80 p-8 text-center shadow-2xl backdrop-blur">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#15803D]" />
          <h1 className="mt-4 font-serif text-2xl font-bold">
            Application Submitted
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Your restaurant onboarding application (<span className="font-mono text-[#1C1917]">{submittedAppId}</span>) is now{" "}
            <span className="font-semibold text-[#B45309]">PENDING</span> admin review. It remains hidden from customers until approved by a Platform Admin.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/partner"
              className="rounded-xl bg-[#EA580C] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#EA580C]"
            >
              Open Partner Console
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[var(--border-hairline)] px-5 py-2.5 text-sm font-semibold text-[#44403C] hover:border-zinc-500"
            >
              Back to Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-8 text-[#1C1917] sm:px-6">
      <div className="mx-auto max-w-3xl">
        {isDemoMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2.5 text-xs backdrop-blur">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#EA580C]">
              <FlaskConical className="h-4 w-4 text-[#EA580C]" />
              DEMO MODE · Isolated Guest Restaurant Sandbox
            </span>
            <span className="text-[11px] text-[#57534E]">
              Does NOT submit a real application or affect live kitchens
            </span>
          </div>
        )}

        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>
          <Link
            href="/partner"
            className="text-xs font-semibold text-[#EA580C] hover:text-[#C2410C]"
          >
            Already approved? Partner Console →
          </Link>
        </div>

        <div className="rounded-3xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-6 shadow-2xl backdrop-blur sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EA580C]/10 px-3 py-1 text-[11px] font-bold text-[#EA580C]">
                <Store className="h-3.5 w-3.5" />
                {isDemoMode ? "Guest Restaurant Demo" : "Restaurant Partner Onboarding"}
              </span>
              <h1 className="mt-2.5 font-serif text-2xl font-bold tracking-tight sm:text-3xl">
                {isDemoMode
                  ? "Preview & Customize Demo Restaurant"
                  : "Register Your Kitchen on Twiggy Genie"}
              </h1>
              <p className="mt-1 text-xs text-[#57534E]">
                {isDemoMode
                  ? "Inspect or edit sample restaurant & menu details, then launch your isolated partner dashboard."
                  : "Submit your kitchen profile, FSSAI license, and initial menu for Platform Admin approval."}
              </p>
            </div>

            {isDemoMode && (
              <button
                type="button"
                onClick={autoFillDemoRestaurant}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EA580C]/25 bg-[#FFF7ED] px-3.5 py-2 text-xs font-bold text-[#EA580C] transition hover:bg-[#FFEDD5] hover:text-[#1C1917]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Auto-fill Demo Restaurant Details
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  Restaurant Name
                </label>
                <input
                  required
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="e.g. Saffron & Clay Kitchen"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  Owner / Authorized Contact
                </label>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  Phone
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 80 4000 1234"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  City
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  Operating Hours (24h)
                </label>
                <input
                  required
                  value={openHours}
                  onChange={(e) => setOpenHours(e.target.value)}
                  placeholder="10:00-23:30"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  Cuisine Categories
                </label>
                <input
                  required
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                  placeholder="North Indian, Tandoor"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                  FSSAI License Number (14 digits)
                </label>
                <input
                  required
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  placeholder="11223344556677"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm font-mono text-white outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                Full Kitchen Address
              </label>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, neighborhood, landmark"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#44403C]">
                Kitchen Description
              </label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your specialty dishes and hygiene standards..."
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none focus:border-orange-500"
              />
            </div>

            {/* Sample / Initial Menu Builder */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5]/70 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold text-[#1C1917]">
                  Initial Menu Dishes ({dishes.length})
                </span>
                <button
                  type="button"
                  onClick={addDishRow}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-semibold text-[#44403C] hover:border-orange-500 hover:text-[#EA580C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Dish
                </button>
              </div>

              <div className="space-y-3">
                {dishes.map((dish, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF]/70 p-3 sm:grid-cols-12"
                  >
                    <input
                      required
                      value={dish.name}
                      onChange={(e) => updateDishRow(idx, { name: e.target.value })}
                      placeholder="Dish name"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#1C1917] sm:col-span-4"
                    />
                    <input
                      required
                      value={dish.category}
                      onChange={(e) => updateDishRow(idx, { category: e.target.value })}
                      placeholder="Category"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#1C1917] sm:col-span-2"
                    />
                    <input
                      required
                      type="number"
                      min={10}
                      max={50000}
                      value={dish.price}
                      onChange={(e) => updateDishRow(idx, { price: Number(e.target.value) })}
                      placeholder="₹ Price"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#1C1917] sm:col-span-2"
                    />
                    <select
                      value={dish.vegType}
                      onChange={(e) =>
                        updateDishRow(idx, {
                          vegType: e.target.value as "veg" | "egg" | "nonveg",
                        })
                      }
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2 py-1.5 text-xs text-white sm:col-span-2"
                    >
                      <option value="veg">Veg</option>
                      <option value="egg">Egg</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                    <div className="flex items-center justify-between gap-2 sm:col-span-2">
                      <label className="flex items-center gap-1 text-[11px] text-[#57534E]">
                        <input
                          type="checkbox"
                          checked={dish.jainFriendly}
                          disabled={dish.vegType !== "veg"}
                          onChange={(e) =>
                            updateDishRow(idx, { jainFriendly: e.target.checked })
                          }
                        />
                        Jain
                      </label>
                      <button
                        type="button"
                        onClick={() => removeDishRow(idx)}
                        aria-label="Remove dish"
                        className="text-[#78716C] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-[#1C1917] transition disabled:opacity-50 ${
                isDemoMode
                  ? "bg-gradient-to-r from-orange-500 to-violet-600 hover:opacity-95"
                  : "bg-[#EA580C] hover:bg-[#EA580C]"
              }`}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {isDemoMode
                ? "Enter Restaurant Demo Dashboard →"
                : "Submit Restaurant Application"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function PartnerApplyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-[#57534E]">
          Loading onboarding form...
        </div>
      }
    >
      <PartnerApplyInner />
    </Suspense>
  );
}
