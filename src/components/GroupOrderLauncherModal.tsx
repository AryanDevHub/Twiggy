"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Link2, Sparkles, Users, X } from "lucide-react";

interface GroupOrderLauncherModalProps {
  open: boolean;
  onClose: () => void;
}

function extractGroupCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/GRP-[A-Z0-9]{4,12}/i);
  if (match) return match[0].toUpperCase();
  const clean = trimmed.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  return clean.length >= 4 ? clean : null;
}

export function GroupOrderLauncherModal({
  open,
  onClose,
}: GroupOrderLauncherModalProps) {
  const router = useRouter();
  const [joinInput, setJoinInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/group-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.status === 401) {
        setError("Please sign in or enter Guest Demo first to start a group order.");
        return;
      }
      const data = (await res.json()) as {
        groupOrder?: { sharePath: string };
        message?: string;
      };
      if (!res.ok || !data.groupOrder?.sharePath) {
        setError(data.message ?? "Could not create a group order room.");
        return;
      }
      onClose();
      router.push(data.groupOrder.sharePath);
    } catch {
      setError("Network error while creating group room. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = extractGroupCode(joinInput);
    if (!code) {
      setError("Enter a valid group code (e.g. GRP-A1B2C3D4) or paste the invite link.");
      return;
    }
    onClose();
    router.push(`/group/${encodeURIComponent(code)}`);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Start or join a group order"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1C1917]/50 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#EA580C]">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#1C1917]">
                    Group Food Order
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Everyone picks any restaurant &amp; dish of their choice.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close group order dialog"
                className="rounded-full p-1.5 text-[#78716C] hover:bg-[#FAF8F5] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Create Open Multi-Restaurant Room */}
              <div className="rounded-2xl border border-[#EA580C]/25 bg-gradient-to-br from-[#FFF7ED] to-white p-4">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A3412]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Host a Shared Room
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                  Creates an open link valid for 2 hours. Friends join, browse any open
                  kitchen, keep their own diet &amp; allergen rules, and split the bill
                  automatically.
                </p>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreate()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#C2410C] active:scale-[0.98] disabled:opacity-50"
                >
                  <Users className="h-4 w-4" />
                  {creating ? "Creating group link…" : "Create Shareable Group Link"}
                  {!creating && <ArrowRight className="h-4 w-4" />}
                </button>
              </div>

              {/* Divider */}
              <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E]">
                <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                <span>or join a friend</span>
                <span className="h-px flex-1 bg-[var(--border-hairline)]" />
              </div>

              {/* Join Existing Code or URL */}
              <form onSubmit={handleJoin} className="space-y-2.5">
                <label className="block">
                  <span className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E]">
                    <Link2 className="h-3.5 w-3.5 text-[#EA580C]" />
                    Invite code or link
                  </span>
                  <input
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder="GRP-A1B2C3D4 or paste share link…"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 font-mono text-xs text-[#1C1917] outline-none focus:border-[#EA580C]"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full rounded-xl border border-[#1C1917] bg-white px-4 py-2.5 text-xs font-bold text-[#1C1917] transition hover:bg-[#1C1917] hover:text-white"
                >
                  Join Group Room
                </button>
              </form>

              {error && (
                <p className="rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
                  {error}
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
