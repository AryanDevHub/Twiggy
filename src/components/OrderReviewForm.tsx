"use client";

import { useState } from "react";
import { Loader2, Star } from "lucide-react";

interface OrderReviewFormProps {
  orderId: string;
  restaurantName: string;
  onSubmitted?: () => void;
}

export function OrderReviewForm({
  orderId,
  restaurantName,
  onSubmitted,
}: OrderReviewFormProps) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (submitted) {
    return (
      <div className="rounded-xl border border-[#15803D]/25 bg-[#15803D]/10 px-3 py-2 text-[11px] font-medium text-[#15803D]">
        Thanks for reviewing {restaurantName}!
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#EA580C]/30 bg-[#FFF7ED] py-2 text-xs font-semibold text-[#EA580C] hover:bg-[#FFEDD5]"
      >
        <Star className="h-3.5 w-3.5" /> Rate &amp; Review Order
      </button>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, rating, comment }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message ?? "Could not submit review.");
        return;
      }
      setSubmitted(true);
      onSubmitted?.();
    } catch {
      setError("Network error while submitting review.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[#1C1917]">
          Rate {restaurantName}
        </span>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              aria-label={`Rate ${star} stars`}
              className="p-0.5"
            >
              <Star
                className={`h-4 w-4 ${
                  star <= rating
                    ? "fill-[#EA580C] text-[#EA580C]"
                    : "text-[#D6D3D1]"
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="How was the food quality, packaging, and taste? (min 5 chars)"
        rows={2}
        required
        minLength={5}
        maxLength={600}
        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#1C1917] outline-none focus:border-[#EA580C]"
      />

      {error && (
        <p className="text-[11px] font-medium text-[#B91C1C]">{error}</p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:bg-[#EBE5DC]"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1 rounded-lg bg-[#EA580C] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-3 w-3 animate-spin" />}
          Submit Review
        </button>
      </div>
    </form>
  );
}
