"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Check,
  Copy,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";

interface GroupParticipant {
  participantId: string;
  userId: string;
  displayName: string;
  diet: string;
  allergens: string[];
  isHost: boolean;
  subtotalInr: number;
  itemCount: number;
}

interface GroupItem {
  id: string;
  userId: string;
  canEdit: boolean;
  participantName: string;
  dishId: string;
  dishName: string;
  price: number;
  vegType: string;
  quantity: number;
  lineTotalInr: number;
  specialInstructions: string | null;
}

interface GroupOrderDTO {
  id: string;
  code: string;
  sharePath: string;
  isHost: boolean;
  status: string;
  placedOrderId: string | null;
  expiresAt: string;
  restaurant: { id: string; name: string; city: string; cuisine: string; isOpen: boolean };
  participants: GroupParticipant[];
  items: GroupItem[];
  subtotalInr: number;
  taxesInr: number;
  deliveryFeeInr: number;
  grandTotalInr: number;
}

interface MenuDish {
  id: string;
  name: string;
  price: number;
  vegType: string;
  allergens: string[];
  isAvailable: boolean;
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code ?? "").toUpperCase();

  const [group, setGroup] = useState<GroupOrderDTO | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);

  const loadGroup = useCallback(async () => {
    if (!code) return;
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setError("Please sign in or enter Guest Demo on /login first to join this group order.");
        setLoading(false);
        return;
      }
      const data = (await res.json()) as { groupOrder?: GroupOrderDTO; message?: string };
      if (!res.ok || !data.groupOrder) {
        setError(data.message ?? "Unable to load group order.");
        setLoading(false);
        return;
      }
      setGroup(data.groupOrder);
      setError(null);
    } catch {
      setError("Network error while loading group order.");
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void loadGroup();
    const id = window.setInterval(() => {
      void loadGroup();
    }, 3500);
    return () => window.clearInterval(id);
  }, [loadGroup]);

  useEffect(() => {
    if (!group?.restaurant?.id) return;
    void fetch(`/api/commerce/menu?restaurantId=${encodeURIComponent(group.restaurant.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { dishes?: MenuDish[] } | null) => {
        if (d?.dishes) setMenu(d.dishes.filter((x) => x.isAvailable !== false));
      })
      .catch(() => undefined);
  }, [group?.restaurant?.id]);

  const handleCopyLink = () => {
    if (typeof window === "undefined") return;
    void navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddItem = async (dishId: string) => {
    setBusyId(dishId);
    setError(null);
    setPreviewConfId(null);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity: 1 }),
      });
      const data = (await res.json()) as { groupOrder?: GroupOrderDTO; message?: string };
      if (!res.ok || !data.groupOrder) {
        setError(data.message ?? "Blocked by policy.");
        return;
      }
      setGroup(data.groupOrder);
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    setBusyId(itemId);
    setError(null);
    setPreviewConfId(null);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, quantity }),
      });
      const data = (await res.json()) as { groupOrder?: GroupOrderDTO; message?: string };
      if (!res.ok || !data.groupOrder) {
        setError(data.message ?? "Unable to update item.");
        return;
      }
      setGroup(data.groupOrder);
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async () => {
    setBusyId("preview");
    setError(null);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview" }),
      });
      const data = (await res.json()) as {
        preview?: { confirmationId: string };
        message?: string;
      };
      if (!res.ok || !data.preview?.confirmationId) {
        setError(data.message ?? "Preview failed.");
        return;
      }
      setPreviewConfId(data.preview.confirmationId);
    } finally {
      setBusyId(null);
    }
  };

  const handlePlaceOrder = async () => {
    if (!previewConfId) return;
    setBusyId("place");
    setError(null);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "place", confirmationId: previewConfId }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message ?? "Order placement failed.");
        return;
      }
      setPreviewConfId(null);
      await loadGroup();
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-[#78716C]">
        Loading shared group order…
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--border-hairline)] bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#EA580C]">
            <Users className="h-4 w-4" />
            <span>GROUP ORDER · {code}</span>
          </div>
          <h1 className="mt-1 font-serif text-2xl font-bold text-[#1C1917]">
            {group?.restaurant.name ?? "Group Order"}
          </h1>
          <p className="text-xs text-[#78716C]">
            {group?.restaurant.city} · {group?.restaurant.cuisine} · Status:{" "}
            <strong className="text-[#1C1917]">{group?.status ?? "—"}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EA580C]/30 bg-[#FFF7ED] px-4 py-2 text-xs font-bold text-[#9A3412] hover:bg-[#FFEDD5]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Link Copied" : "Copy Share Link"}
          </button>
          <Link
            href="/"
            className="rounded-full border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
          >
            ← Back to Storefront
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          {error}
        </div>
      )}

      {group?.placedOrderId && (
        <div className="rounded-2xl border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          Group Order Placed! Order ID: <span className="font-mono">{group.placedOrderId}</span>
        </div>
      )}

      {group && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left 2 cols: Menu */}
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-white p-5">
              <h2 className="font-serif text-lg font-bold text-[#1C1917]">
                Add Your Dishes (Protected by Your Diet &amp; Allergens)
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {menu.slice(0, 16).map((dish) => (
                  <div
                    key={dish.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1C1917]">{dish.name}</p>
                      <p className="text-[11px] text-[#78716C]">
                        ₹{dish.price} · {dish.vegType}
                        {dish.allergens.length > 0 ? ` · ${dish.allergens.join(", ")}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={group.status !== "OPEN" || busyId === dish.id}
                      onClick={() => void handleAddItem(dish.id)}
                      className="shrink-0 rounded-full bg-[#EA580C] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#C2410C] disabled:opacity-40"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right col: Participants + Shared Cart + Host Checkout */}
          <div className="space-y-4">
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-white p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#1C1917]">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Participants ({group.participants.length})
              </h2>
              <div className="mt-3 space-y-2">
                {group.participants.map((p) => (
                  <div
                    key={p.participantId}
                    className="flex items-center justify-between rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#1C1917]">
                        {p.displayName} {p.isHost ? "(Host)" : ""}
                      </p>
                      <p className="text-[10px] text-[#78716C]">
                        {p.diet}
                        {p.allergens.length > 0 ? ` · avoids ${p.allergens.join(", ")}` : ""}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-[#EA580C]">
                      ₹{p.subtotalInr} ({p.itemCount})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--border-hairline)] bg-white p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#1C1917]">
                <ShoppingBag className="h-4 w-4 text-[#EA580C]" />
                Shared Cart ({group.items.length})
              </h2>
              <div className="mt-3 space-y-2">
                {group.items.length === 0 ? (
                  <p className="text-xs text-[#78716C]">No items added yet.</p>
                ) : (
                  group.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#1C1917]">{item.dishName}</p>
                        <p className="text-[10px] text-[#78716C]">
                          by {item.participantName} · ₹{item.lineTotalInr}
                        </p>
                      </div>
                      {item.canEdit && group.status === "OPEN" && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleUpdateQty(item.id, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="rounded-full border border-[var(--border-hairline)] p-1 hover:bg-[#FAF8F5]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-mono font-bold">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => void handleUpdateQty(item.id, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="rounded-full border border-[var(--border-hairline)] p-1 hover:bg-[#FAF8F5]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateQty(item.id, 0)}
                            aria-label="Remove item"
                            className="rounded-full p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 space-y-1 border-t border-[var(--border-hairline)] pt-3 text-xs">
                <div className="flex justify-between text-[#78716C]">
                  <span>Subtotal</span>
                  <span>₹{group.subtotalInr}</span>
                </div>
                <div className="flex justify-between text-[#78716C]">
                  <span>GST (5%) + Delivery</span>
                  <span>₹{group.taxesInr + group.deliveryFeeInr}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#1C1917]">
                  <span>Combined Total</span>
                  <span>₹{group.grandTotalInr}</span>
                </div>
              </div>

              {group.isHost && group.status === "OPEN" && group.items.length > 0 && (
                <div className="mt-4 space-y-2">
                  {!previewConfId ? (
                    <button
                      type="button"
                      disabled={busyId === "preview"}
                      onClick={() => void handlePreview()}
                      className="w-full rounded-full bg-[#1C1917] py-2.5 text-xs font-bold text-white hover:bg-black"
                    >
                      Preview Combined Order
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === "place"}
                      onClick={() => void handlePlaceOrder()}
                      className="w-full rounded-full bg-[#EA580C] py-2.5 text-xs font-bold text-white hover:bg-[#C2410C]"
                    >
                      Confirm &amp; Place Group Order (₹{group.grandTotalInr})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
