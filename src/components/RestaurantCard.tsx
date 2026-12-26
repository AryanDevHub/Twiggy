"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Clock, Star, UtensilsCrossed } from "lucide-react";
import type { RestaurantSummary } from "@/types/twiggy";

const CUISINE_ART: Record<string, string> = {
  "south indian":
    "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80",
  "north indian":
    "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
  biryani:
    "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
  chinese:
    "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80",
  "street food":
    "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80",
  desserts:
    "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80",
  healthy:
    "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80",
  seafood:
    "https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=800&q=80",
};

const DEFAULT_ART =
  "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80";

interface RestaurantCardProps {
  restaurant: RestaurantSummary;
  onSelect: (restaurant: RestaurantSummary) => void;
}

export function RestaurantCard({
  restaurant,
  onSelect,
}: RestaurantCardProps) {
  const [imgError, setImgError] = useState(false);
  const photo =
    CUISINE_ART[restaurant.cuisine.trim().toLowerCase()] ?? DEFAULT_ART;

  const approxKm = restaurant.travelMinutes
    ? Math.max(0.8, ((restaurant.travelMinutes - 4) * 22) / 60).toFixed(1)
    : null;

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(restaurant)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`group flex w-full flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] text-left shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#EA580C]/35 hover:shadow-[var(--shadow-hover)] active:scale-[0.99] ${
        !restaurant.isOpen ? "opacity-70" : ""
      }`}
    >
      {/* Image Frame */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3EFE9]">
        {!imgError ? (
          <img
            src={photo.includes("?") ? `${photo}&fm=webp` : photo}
            alt={restaurant.name}
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] ${
              !restaurant.isOpen ? "grayscale" : ""
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#FFF7ED] text-[#EA580C]">
            <UtensilsCrossed className="h-8 w-8" />
          </div>
        )}

        {/* Bottom subtle gradient for price & availability callout */}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#1C1917]/85 via-[#1C1917]/35 to-transparent" />

        <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
          {restaurant.minDishPrice !== undefined ? (
            <span className="font-mono text-xs font-bold tracking-tight text-[#FAF8F5] tabular-nums drop-shadow-sm">
              Dishes from ₹{restaurant.minDishPrice}
            </span>
          ) : (
            <span />
          )}
          {restaurant.isOpen && (
            <span className="rounded-full bg-[#FFFFFF]/20 px-2 py-0.5 text-[10px] font-semibold text-[#FAF8F5] backdrop-blur-sm">
              Open Now
            </span>
          )}
        </div>

        {!restaurant.isOpen && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1C1917]/55 backdrop-blur-[1px]">
            <span className="rounded-full bg-[#FFFFFF] px-3 py-1 text-xs font-bold text-[#B91C1C] shadow">
              Closed · Opens {restaurant.openHours.split("-")[0]}
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-[15px] font-bold tracking-tight text-[#1C1917]">
            {restaurant.name}
          </h3>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#15803D] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#FFFFFF]">
            <Star className="h-3 w-3 fill-current" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <p className="line-clamp-1 text-xs font-medium text-[#57534E]">
          {restaurant.cuisine} · {restaurant.city}
        </p>

        <div className="mt-1 flex items-center justify-between text-xs text-[#78716C]">
          <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-[#1C1917]">
            <Clock className="h-3.5 w-3.5 text-[#EA580C]" strokeWidth={1.75} />
            {restaurant.estimatedEtaMinutes ?? "–"} mins
            {approxKm && (
              <span className="text-[#78716C]"> · {approxKm} km</span>
            )}
          </span>

          {typeof restaurant.compatibleDishCount === "number" && (
            <span className="rounded-full bg-[#F3EFE9] px-2 py-0.5 text-[10px] font-semibold text-[#57534E]">
              {restaurant.compatibleDishCount} safe items
            </span>
          )}
        </div>
      </div>
    </motion.button>
  );
}
