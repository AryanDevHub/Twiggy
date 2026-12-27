"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  ShoppingBag,
  ShoppingBasket,
  User,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { GroupOrderLauncherModal } from "@/components/GroupOrderLauncherModal";
import {
  ALLERGENS,
  CITIES,
  type Diet,
  type FitnessGoal,
  type UserProfile,
} from "@/types/twiggy";
import { NotificationBell } from "@/components/NotificationBell";

interface MarketplaceNavbarProps {
  profile: UserProfile | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  cartCount: number;
  cartTotal: number;
  savingProfile: boolean;
  onUpdateProfile: (patch: {
    city?: string;
    diet?: Diet;
    allergens?: string[];
    budget?: number;
    fitnessGoal?: FitnessGoal;
  }) => Promise<void>;
  onResetSession: () => Promise<void>;
  onOpenCart: () => void;
}

const DIET_LABELS: Record<Diet, string> = {
  veg: "Pure Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

const FITNESS_LABELS: Record<FitnessGoal, string> = {
  balanced: "Balanced",
  high_protein: "High Protein",
  calorie_deficit: "Light Meal",
};

export function MarketplaceNavbar({
  profile,
  searchQuery,
  onSearchChange,
  cartCount,
  cartTotal,
  savingProfile,
  onUpdateProfile,
  onResetSession,
  onOpenCart,
}: MarketplaceNavbarProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);

  const toggleAllergen = (allergen: string) => {
    if (!profile) return;
    const next = profile.allergens.includes(allergen)
      ? profile.allergens.filter((a) => a !== allergen)
      : [...profile.allergens, allergen];
    void onUpdateProfile({ allergens: next });
  };

  const dietColor =
    profile?.diet === "nonveg"
      ? "bg-[#B91C1C]"
      : profile?.diet === "eggetarian"
        ? "bg-[#D97706]"
        : "bg-[#15803D]";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-8">
        {/* Left: Brand + Location Selector */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/twiggy-genie-logo.jpg"
              alt="Twiggy Genie"
              className="h-10 w-10 shrink-0 rounded-xl border border-[var(--border-hairline)] bg-white object-contain p-0.5 shadow-xs"
            />
            <div className="leading-tight">
              <span className="font-serif text-xl font-semibold tracking-tight text-[#1C1917]">
                Twiggy Genie
              </span>
              <span className="block text-[10px] font-medium text-[#78716C]">
                Safe dining &amp; grocery AI
              </span>
            </div>
          </div>

          {profile && (
            <label className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 text-xs text-[#1C1917] transition-colors hover:border-[#EA580C]/40 sm:flex">
              <MapPin
                className="h-3.5 w-3.5 shrink-0 text-[#EA580C]"
                strokeWidth={2}
              />
              <select
                aria-label="City"
                value={profile.city}
                disabled={savingProfile}
                onChange={(e) => void onUpdateProfile({ city: e.target.value })}
                className="cursor-pointer bg-transparent font-semibold outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Center: Live Restaurant & Dish Search */}
        <div className="order-3 flex w-full items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2 transition-colors focus-within:border-[#EA580C] md:order-2 md:max-w-md md:flex-1">
          <Search
            className="h-4 w-4 shrink-0 text-[#78716C]"
            strokeWidth={1.75}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search restaurants, cuisines, or dishes…"
            aria-label="Search restaurants and dishes"
            className="w-full bg-transparent text-sm text-[#1C1917] outline-none placeholder:text-[#78716C]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="rounded-full p-0.5 text-[#78716C] hover:bg-[#EBE5DC] hover:text-[#1C1917]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: Diet & Allergen Pill + Cart Button */}
        <div className="order-2 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2.5 md:order-3">
          {profile && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#1C1917]/25 active:scale-[0.98] sm:gap-2 sm:px-3"
              >
                <span className={`h-2 w-2 rounded-full ${dietColor}`} />
                <span className="font-semibold">
                  {DIET_LABELS[profile.diet]}
                </span>
                <span className="hidden font-mono text-[11px] tabular-nums text-[#57534E] sm:inline">
                  ₹{profile.budget}
                </span>
                {profile.allergens.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#B91C1C]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                    <ShieldAlert className="h-3 w-3" />
                    {profile.allergens.length}
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 text-[#78716C]" />
              </button>

              {/* Profile Popover */}
              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="fixed inset-x-3 top-16 z-50 max-h-[80dvh] overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-4 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80"
                  >
                    <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                      <span className="text-sm font-semibold text-[#1C1917]">
                        Dining & safety profile
                      </span>
                      <button
                        type="button"
                        onClick={() => setProfileOpen(false)}
                        aria-label="Close profile menu"
                        className="rounded-lg p-1 text-[#78716C] hover:bg-[#F3EFE9]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* City on mobile */}
                    <div className="mb-3 sm:hidden">
                      <p className="mb-1 text-xs font-medium text-[#57534E]">
                        City
                      </p>
                      <select
                        value={profile.city}
                        disabled={savingProfile}
                        onChange={(e) =>
                          void onUpdateProfile({ city: e.target.value })
                        }
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#1C1917]"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Diet */}
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-medium text-[#57534E]">
                        Diet preference
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(DIET_LABELS) as Diet[]).map((d) => {
                          const active = profile.diet === d;
                          return (
                            <button
                              key={d}
                              type="button"
                              disabled={savingProfile}
                              onClick={() => void onUpdateProfile({ diet: d })}
                              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? "bg-[#1C1917] text-[#FAF8F5]"
                                  : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]"
                              }`}
                            >
                              {DIET_LABELS[d]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Allergens */}
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-medium text-[#57534E]">
                        Allergens (hard-blocked at cart)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ALLERGENS.map((alg) => {
                          const active = profile.allergens.includes(alg);
                          return (
                            <button
                              key={alg}
                              type="button"
                              disabled={savingProfile}
                              onClick={() => toggleAllergen(alg)}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                                active
                                  ? "bg-[#B91C1C] text-[#FFFFFF]"
                                  : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E] hover:border-[#B91C1C]/40"
                              }`}
                            >
                              {alg.replace("_", " ")}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Budget */}
                    <div className="mb-3">
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-[#57534E]">
                          Budget target
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#EA580C]">
                          ₹{profile.budget}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={150}
                        max={3000}
                        step={50}
                        value={profile.budget}
                        disabled={savingProfile}
                        onChange={(e) =>
                          void onUpdateProfile({
                            budget: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#EA580C]"
                      />
                    </div>

                    {/* Fitness Goal */}
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-medium text-[#57534E]">
                        Dining goal
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(FITNESS_LABELS) as FitnessGoal[]).map(
                          (g) => {
                            const active =
                              (profile.fitnessGoal ?? "balanced") === g;
                            return (
                              <button
                                key={g}
                                type="button"
                                disabled={savingProfile}
                                onClick={() =>
                                  void onUpdateProfile({ fitnessGoal: g })
                                }
                                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                                  active
                                    ? "bg-[#EA580C] text-[#FFFFFF]"
                                    : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E]"
                                }`}
                              >
                                {FITNESS_LABELS[g]}
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => {
                        setProfileOpen(false);
                        void onResetSession();
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#EBE5DC]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${savingProfile ? "animate-spin" : ""}`}
                      />
                      Start new eval session
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Genie Grocery Link */}
          <Link
            href="/grocery"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#15803D]/25 bg-[#F0FDF4] px-3.5 py-2 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
          >
            <ShoppingBasket className="h-4 w-4" strokeWidth={2} />
            <span>Grocery</span>
          </Link>

          {/* Group Order Link / Launcher */}
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            title="Start or Join a Group Order"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EA580C]/25 bg-[#FFF7ED] px-3 py-2 text-xs font-semibold text-[#9A3412] transition-colors hover:bg-[#FFEDD5]"
          >
            <Users className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Group</span>
          </button>

          {/* Your Orders & Order History Link */}
          <Link
            href="/orders"
            title="Your Orders & History"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#57534E] transition-colors hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <Package className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Orders</span>
          </Link>

          {/* Profile & Taste DNA Link */}
          <Link
            href="/profile"
            title="Profile & Taste DNA"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#57534E] transition-colors hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <User className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Profile</span>
          </Link>

          {/* In-app Notifications */}
          <NotificationBell />

          {/* Live Cart Button */}
          <button
            type="button"
            onClick={onOpenCart}
            className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#EA580C] px-3 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#C2410C] active:scale-[0.98] sm:gap-2 sm:px-4"
          >
            <ShoppingBag className="h-4 w-4" strokeWidth={2} />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="rounded-full bg-[#FFFFFF]/20 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                {cartCount} · ₹{cartTotal}
              </span>
            )}
          </button>
        </div>
      </div>
      <GroupOrderLauncherModal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
      />
    </header>
  );
}
