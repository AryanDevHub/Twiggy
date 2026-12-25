"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GenieWaiterInline } from "@/components/GenieWaiterLoader";
import {
  ArrowLeft,
  Clock,
  Minus,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Tag,
  Wallet,
} from "lucide-react";

interface GroceryProductDTO {
  id: string;
  name: string;
  category: string;
  description: string;
  imageUrl: string;
  unit: string;
  pricePaise: number;
  priceInr: number;
  originalPriceInr: number | null;
  discountPct: number;
  stockQty: number;
  isAvailable: boolean;
  isFeatured: boolean;
}

interface GroceryCategoryDTO {
  id: string;
  label: string;
}

interface GroceryCartDTO {
  items: Array<{
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    unitPriceInr: number;
    lineTotalInr: number;
  }>;
  itemCount: number;
  grocerySubtotalInr: number;
  foodSubtotalInr: number;
  payableInr: number;
  bestCoupon: { code: string; title: string; discountInr: number } | null;
}

interface WalletDTO {
  balanceInr: number;
  isDemoFunds: boolean;
}

export default function GroceryStorePage() {
  const [products, setProducts] = useState<GroceryProductDTO[]>([]);
  const [categories, setCategories] = useState<GroceryCategoryDTO[]>([]);
  const [cart, setCart] = useState<GroceryCartDTO | null>(null);
  const [wallet, setWallet] = useState<WalletDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sort, setSort] = useState<string>("featured");

  const loadCart = useCallback(async () => {
    const res = await fetch("/api/grocery/cart", { cache: "no-store" });
    if (res.ok) setCart((await res.json()) as GroceryCartDTO);
  }, []);

  const loadWallet = useCallback(async () => {
    const res = await fetch("/api/grocery/wallet", { cache: "no-store" });
    if (res.ok) setWallet((await res.json()) as WalletDTO);
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set("q", query.trim());
      if (selectedCategory !== "all" && selectedCategory !== "featured") {
        sp.set("category", selectedCategory);
      }
      if (selectedCategory === "featured") sp.set("featured", "true");
      if (sort) sp.set("sort", sort);
      const res = await fetch(`/api/grocery/products?${sp.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load grocery products.");
      const data = await res.json();
      setProducts(data.products ?? []);
      setCategories(data.categories ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load groceries.");
    } finally {
      setLoading(false);
    }
  }, [query, selectedCategory, sort]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadCart();
    void loadWallet();
  }, [loadCart, loadWallet]);

  const qtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of cart?.items ?? []) {
      map.set(it.productId, it.quantity);
    }
    return map;
  }, [cart]);

  const updateQty = async (productId: string, nextQty: number) => {
    setBusyId(productId);
    setError(null);
    try {
      const res = await fetch("/api/grocery/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, quantity: Math.max(0, nextQty) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? "Could not update cart.");
        return;
      }
      setCart(data as GroceryCartDTO);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-semibold text-[#57534E] transition hover:border-[#EA580C] hover:text-[#EA580C]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Restaurants
            </Link>
            <img
              src="/images/twiggy-genie-logo.jpg"
              alt="Twiggy Genie"
              className="h-9 w-9 shrink-0 rounded-xl border border-[var(--border-hairline)] bg-white object-contain p-0.5 shadow-xs"
            />
            <div>
              <p className="font-serif text-lg font-bold leading-none text-[#1C1917]">
                Genie Grocery
              </p>
              <p className="text-[10px] font-medium text-[#15803D]">
                10–15 min delivery · Demo simulation
              </p>
            </div>
          </div>

          <div className="hidden flex-1 max-w-md md:block">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search potatoes, flour, paneer, pasta, ajwain…"
                className="w-full rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] py-2 pl-9 pr-4 text-xs outline-none focus:border-[#EA580C] focus:bg-white"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/checkout"
              className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FFF7ED] px-3 py-1.5 text-xs font-semibold text-[#9A3412] sm:inline-flex"
            >
              <Wallet className="h-3.5 w-3.5 text-[#EA580C]" />
              ₹{wallet?.balanceInr?.toFixed(0) ?? "…"}
              <span className="text-[9px] uppercase opacity-75">demo</span>
            </Link>

            <Link
              href="/checkout"
              className="inline-flex items-center gap-2 rounded-full bg-[#EA580C] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#C2410C]"
            >
              <ShoppingBasket className="h-4 w-4" />
              <span>
                {cart?.itemCount ?? 0} {(cart?.itemCount ?? 0) === 1 ? "item" : "items"}
              </span>
              <span className="rounded-full bg-white/20 px-2 py-0.5 tabular-nums">
                ₹{(cart?.grocerySubtotalInr ?? 0).toFixed(0)}
              </span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Hero Promo Banner */}
        <section className="mb-6 flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#EA580C] via-[#DC4C0E] to-[#9A3412] p-6 text-white sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              <Clock className="h-3.5 w-3.5" />
              Demo Quick Commerce · Seeded PostgreSQL Inventory
            </span>
            <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight">
              Fresh produce & recipe essentials, in minutes.
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-orange-50/90">
              Browse {products.length || 85} stocked demo products across 12 categories. Combine with restaurant food in one unified checkout with coupons and demo wallet.
            </p>
          </div>
          {cart?.bestCoupon && (
            <Link
              href="/checkout"
              className="shrink-0 rounded-2xl bg-white/15 p-4 backdrop-blur transition hover:bg-white/25"
            >
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-orange-100">
                <Tag className="h-3.5 w-3.5" />
                Best Offer Unlocked
              </p>
              <p className="mt-1 text-xl font-bold">{cart.bestCoupon.code}</p>
              <p className="text-xs text-orange-50">
                Save ₹{cart.bestCoupon.discountInr} on your basket →
              </p>
            </Link>
          )}
        </section>

        {/* Mobile Search */}
        <div className="mb-4 md:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search groceries…"
              className="w-full rounded-full border border-[var(--border-hairline)] bg-white py-2.5 pl-9 pr-4 text-xs outline-none focus:border-[#EA580C]"
            />
          </div>
        </div>

        {/* Category Filter Chips + Sort */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[
              { id: "all", label: "All Items" },
              { id: "featured", label: "Featured" },
              ...categories,
            ].map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#1C1917] text-white"
                      : "border border-[var(--border-hairline)] bg-white text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort grocery products"
            className="shrink-0 rounded-full border border-[var(--border-hairline)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] outline-none focus:border-[#EA580C]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name">Name: A to Z</option>
          </select>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Product Grid */}
        {loading ? (
          <GenieWaiterInline label="Genie Waiter is stocking your pantry…" />
        ) : products.length === 0 ? (
          <div className="rounded-3xl border border-[var(--border-hairline)] bg-white p-12 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-[#EA580C]" />
            <p className="mt-3 font-serif text-xl font-bold">No groceries matched</p>
            <p className="mt-1 text-xs text-[#78716C]">
              Try clearing filters or searching for everyday staples like flour, paneer, or potatoes.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((p) => {
              const qty = qtyByProduct.get(p.id) ?? 0;
              const isBusy = busyId === p.id;
              return (
                <article
                  key={p.id}
                  className={`flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:shadow-md ${
                    p.isAvailable
                      ? "border-[var(--border-hairline)] hover:border-[#EA580C]/40"
                      : "border-[var(--border-hairline)] opacity-70"
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F5F2EC]">
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    {p.discountPct > 0 && p.isAvailable && (
                      <span className="absolute left-2 top-2 rounded-full bg-[#15803D] px-2 py-0.5 text-[10px] font-bold text-white">
                        {p.discountPct}% OFF
                      </span>
                    )}
                    {!p.isAvailable && (
                      <span className="absolute inset-0 flex items-center justify-center bg-[#1C1917]/55 text-xs font-bold text-white">
                        OUT OF STOCK
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                      {p.unit}
                    </p>
                    <h2 className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug text-[#1C1917]">
                      {p.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#78716C]">
                      {p.description}
                    </p>

                    <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                      <div>
                        <p className="text-sm font-bold tabular-nums text-[#1C1917]">
                          ₹{p.priceInr}
                        </p>
                        {p.originalPriceInr && (
                          <p className="text-[10px] tabular-nums text-[#78716C] line-through">
                            ₹{p.originalPriceInr}
                          </p>
                        )}
                      </div>

                      {qty > 0 ? (
                        <div className="inline-flex shrink-0 items-center rounded-xl border border-[#EA580C] bg-[#FFF7ED] text-[#EA580C]">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateQty(p.id, qty - 1)}
                            aria-label={`Decrease quantity of ${p.name}`}
                            className="px-1.5 py-1.5 hover:bg-[#FFEDD5] disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-[18px] text-center text-xs font-bold tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy || qty >= p.stockQty}
                            onClick={() => void updateQty(p.id, qty + 1)}
                            aria-label={`Increase quantity of ${p.name}`}
                            className="px-1.5 py-1.5 hover:bg-[#FFEDD5] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!p.isAvailable || isBusy}
                          onClick={() => void updateQty(p.id, 1)}
                          className="rounded-xl border border-[#EA580C] bg-white px-3.5 py-1.5 text-xs font-bold text-[#EA580C] transition hover:bg-[#EA580C] hover:text-white disabled:border-[#E7E5E4] disabled:bg-[#F5F5F4] disabled:text-[#A8A29E]"
                        >
                          {p.isAvailable ? "ADD" : "N/A"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
