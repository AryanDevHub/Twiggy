"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  MapPin,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import {
  ALLERGENS,
  CITIES,
  type Diet,
  type FitnessGoal,
  type UserProfile,
} from "@/types/twiggy";

interface ProfileBarProps {
  profile: UserProfile | null;
  saving: boolean;
  onUpdateProfile: (patch: {
    city?: string;
    diet?: Diet;
    allergens?: string[];
    budget?: number;
    fitnessGoal?: FitnessGoal;
  }) => Promise<void>;
  onResetSession: () => Promise<void>;
}

const DIET_LABELS: Record<Diet, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

const FITNESS_LABELS: Record<FitnessGoal, string> = {
  balanced: "Balanced",
  high_protein: "High protein",
  calorie_deficit: "Light meal",
};

export function ProfileBar({
  profile,
  saving,
  onUpdateProfile,
  onResetSession,
}: ProfileBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!profile) {
    return (
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-4 py-3 backdrop-blur-md lg:px-8">
        <div className="mx-auto flex max-w-[1480px] items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[#FFFFFF]">
              <Utensils className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <h1 className="font-serif text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Twiggy Genie
            </h1>
          </div>
          <span className="text-xs text-[var(--text-tertiary)]">
            Connecting kitchen…
          </span>
        </div>
      </header>
    );
  }

  const toggleAllergen = (allergen: string) => {
    const next = profile.allergens.includes(allergen)
      ? profile.allergens.filter((a) => a !== allergen)
      : [...profile.allergens, allergen];
    void onUpdateProfile({ allergens: next });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-8">
        {/* Editorial Brand Wordmark */}
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[#FFFFFF]">
            <Utensils className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-serif text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Twiggy Genie
            </h1>
            <span className="hidden text-xs text-[var(--text-tertiary)] sm:inline">
              Culinary concierge
            </span>
          </div>
        </div>

        {/* Active Constraint Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]">
            <MapPin
              className="h-3.5 w-3.5 text-[var(--accent)]"
              strokeWidth={1.75}
            />
            <select
              aria-label="City"
              value={profile.city}
              disabled={saving}
              onChange={(e) => void onUpdateProfile({ city: e.target.value })}
              className="cursor-pointer bg-transparent font-medium outline-none"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]">
            <select
              aria-label="Diet"
              value={profile.diet}
              disabled={saving}
              onChange={(e) =>
                void onUpdateProfile({ diet: e.target.value as Diet })
              }
              className="cursor-pointer bg-transparent font-medium outline-none"
            >
              {(Object.keys(DIET_LABELS) as Diet[]).map((d) => (
                <option key={d} value={d}>
                  {DIET_LABELS[d]}
                </option>
              ))}
            </select>
          </label>

          <span className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono font-medium tabular-nums text-[var(--text-primary)]">
            <Wallet
              className="h-3.5 w-3.5 text-[var(--accent-warm)]"
              strokeWidth={1.75}
            />
            ₹{profile.budget}
          </span>

          {profile.allergens.length > 0 && (
            <span className="flex items-center gap-1.5 rounded-full border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] px-3 py-1.5 font-medium text-[var(--status-danger)]">
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              No {profile.allergens.join(", ")}
            </span>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition-colors active:scale-[0.98] ${
              drawerOpen
                ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            }`}
          >
            {drawerOpen ? (
              <>
                <X className="h-3.5 w-3.5" strokeWidth={1.75} /> Close
              </>
            ) : (
              <>
                <SlidersHorizontal
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                />{" "}
                Filters
              </>
            )}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void onResetSession()}
            title="Start a fresh eval session & user token"
            className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 font-medium text-[var(--bg-canvas)] transition-colors hover:bg-[var(--accent)] active:scale-[0.98] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${saving ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            New session
          </button>
        </div>
      </div>

      {/* Expandable Constraints Drawer */}
      <AnimatePresence initial={false}>
        {drawerOpen && (
          <motion.div
            key="constraints-drawer"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          >
            <div className="mx-auto grid max-w-[1480px] gap-6 px-4 py-4 md:grid-cols-3 lg:px-8">
              {/* Allergens */}
              <div>
                <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Avoided allergens (blocked server-side)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((allergen) => {
                    const active = profile.allergens.includes(allergen);
                    return (
                      <button
                        key={allergen}
                        type="button"
                        disabled={saving}
                        onClick={() => toggleAllergen(allergen)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-colors active:scale-[0.97] ${
                          active
                            ? "border border-[var(--status-danger)]/40 bg-[var(--status-danger)] text-[#FFFFFF]"
                            : "border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--status-danger)]/35 hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {allergen.replace("_", " ")}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Budget */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Order budget
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--accent)]">
                    ₹{profile.budget}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={150}
                    max={3000}
                    step={50}
                    value={profile.budget}
                    disabled={saving}
                    onChange={(e) =>
                      void onUpdateProfile({ budget: Number(e.target.value) })
                    }
                    className="w-full cursor-pointer accent-[#EA580C]"
                  />
                  <input
                    type="number"
                    min={50}
                    max={10000}
                    value={profile.budget}
                    disabled={saving}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val >= 50) void onUpdateProfile({ budget: val });
                    }}
                    className="w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Fitness Goal */}
              <div>
                <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Dining goal
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(FITNESS_LABELS) as FitnessGoal[]).map(
                    (goal) => {
                      const active =
                        (profile.fitnessGoal ?? "balanced") === goal;
                      return (
                        <button
                          key={goal}
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void onUpdateProfile({ fitnessGoal: goal })
                          }
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors active:scale-[0.97] ${
                            active
                              ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                              : "border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {FITNESS_LABELS[goal]}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
