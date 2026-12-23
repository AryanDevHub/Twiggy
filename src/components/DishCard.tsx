"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Plus,
  Star,
  UtensilsCrossed,
} from "lucide-react";
import type { DishItem } from "@/types/twiggy";

interface DishCardProps {
  dish: DishItem;
  adding?: boolean;
  onAddToCart: (dishId: string) => void;
}

export function DishCard({ dish, adding = false, onAddToCart }: DishCardProps) {
  const [imgError, setImgError] = useState(false);

  const vegBorder =
    dish.vegType === "nonveg"
      ? "border-[var(--status-danger)]"
      : dish.vegType === "egg"
        ? "border-[var(--status-egg)]"
        : "border-[var(--status-veg)]";

  const vegDot =
    dish.vegType === "nonveg"
      ? "bg-[var(--status-danger)]"
      : dish.vegType === "egg"
        ? "bg-[var(--status-egg)]"
        : "bg-[var(--status-veg)]";

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--accent)]/40"
    >
      {/* Image frame */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-subtle)]">
        {!imgError && dish.imageUrl ? (
          <img
            src={dish.imageUrl}
            alt={dish.name}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--bg-subtle)] text-[var(--text-tertiary)]">
            <UtensilsCrossed className="h-6 w-6" strokeWidth={1.5} />
          </div>
        )}

        {/* Dietary square badge */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span
            className={`flex h-4.5 w-4.5 items-center justify-center rounded-[4px] border bg-[#FFFFFF]/95 p-0.5 backdrop-blur-sm ${vegBorder}`}
            title={dish.vegType}
          >
            <span className={`h-2 w-2 rounded-full ${vegDot}`} />
          </span>
          {dish.jainFriendly && (
            <span className="rounded bg-[#FFFFFF]/95 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-veg)] backdrop-blur-sm">
              Jain
            </span>
          )}
        </div>

        <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-[#1C1917]/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#FAF8F5] backdrop-blur-sm">
          <Star
            className="h-2.5 w-2.5 fill-[#D97706] text-[#D97706]"
            strokeWidth={1.75}
          />
          {dish.rating.toFixed(1)}
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <h4 className="line-clamp-2 min-w-0 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
            {dish.name}
          </h4>
          <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
            ₹{dish.price}
          </span>
        </div>

        {/* ETA + Spice meter bars */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1 font-mono text-[10px] tabular-nums">
            <Clock className="h-3 w-3" strokeWidth={1.75} />
            {dish.estimatedEtaMinutes ?? dish.prepMinutes}m
          </span>

          {dish.spiceLevel > 0 && (
            <div
              className="flex items-center gap-0.5"
              title={`Spice level ${dish.spiceLevel} of 5`}
            >
              {[1, 2, 3, 4, 5].map((lvl) => (
                <span
                  key={lvl}
                  className={`h-2 w-1 rounded-full ${
                    lvl <= dish.spiceLevel
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--bg-sunken)]"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Tags & Allergens */}
        {(dish.fitnessTags.length > 0 || dish.allergens.length > 0) && (
          <div className="flex flex-wrap gap-1">
            {dish.fitnessTags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded bg-[var(--status-veg-soft)] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[var(--status-veg)]"
              >
                {tag.replace("_", " ")}
              </span>
            ))}
            {dish.allergens.map((alg) => (
              <span
                key={alg}
                className="rounded bg-[var(--status-danger-soft)] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[var(--status-danger)]"
              >
                {alg.replace("_", " ")}
              </span>
            ))}
          </div>
        )}

        {/* Policy block warning if unsafe */}
        {dish.safeForUser === false && dish.safetyWarning && (
          <div className="flex items-start gap-1.5 rounded-lg bg-[var(--status-danger-soft)] p-2 text-[10px] leading-relaxed text-[var(--status-danger)]">
            <AlertTriangle
              className="mt-0.5 h-3 w-3 shrink-0"
              strokeWidth={1.75}
            />
            <span>{dish.safetyWarning.reason}</span>
          </div>
        )}

        <button
          type="button"
          disabled={adding || dish.safeForUser === false}
          onClick={() => onAddToCart(dish.id)}
          className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--text-primary)] px-3 py-2 text-xs font-semibold text-[var(--bg-canvas)] transition-colors hover:bg-[var(--accent)] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-tertiary)]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          {dish.safeForUser === false
            ? "Blocked by policy"
            : adding
              ? "Adding…"
              : "Add to tray"}
        </button>
      </div>
    </motion.article>
  );
}
