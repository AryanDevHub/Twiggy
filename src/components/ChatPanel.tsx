"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "ai/react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Send,
  ShieldAlert,
  ShieldCheck,
  Store,
  Utensils,
} from "lucide-react";
import type { DishItem, RestaurantSummary, TraceEntry } from "@/types/twiggy";
import { DishCard } from "./DishCard";
import { HairlineWelcome } from "./HairlineWelcome";
import { VoiceOrb } from "./VoiceOrb";

interface ChatPanelProps {
  addingDishId: string | null;
  onAddToCart: (dishId: string) => Promise<void>;
  onCartChanged: () => Promise<void>;
  onOrdersChanged: () => Promise<void>;
  onTracesEmitted: (entries: TraceEntry[]) => void;
}

const QUICK_PROMPTS = [
  "Gym ke baad high protein veg dinner dikhao 300 ke andar",
  "Show me a light Jain lunch under ₹250",
  "Top rated open kitchens near me",
  "Preview my tray and total",
];

export function ChatPanel({
  addingDishId,
  onAddToCart,
  onCartChanged,
  onOrdersChanged,
  onTracesEmitted,
}: ChatPanelProps) {
  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    isLoading,
    error,
  } = useChat({
    api: "/api/chat",
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenInvocationsRef = useRef<Set<string>>(new Set());
  const [lastAssistantText, setLastAssistantText] = useState<string | null>(
    null,
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Emit tool invocations into the Guardrails trace & sync cart/orders
  useEffect(() => {
    const newEntries: TraceEntry[] = [];
    let shouldRefreshCart = false;
    let shouldRefreshOrders = false;

    for (const msg of messages) {
      if (msg.role === "assistant" && msg.content.trim()) {
        setLastAssistantText(msg.content);
      }

      const invocations = msg.toolInvocations ?? [];
      for (const inv of invocations) {
        if (inv.state !== "result") continue;
        if (seenInvocationsRef.current.has(inv.toolCallId)) continue;
        seenInvocationsRef.current.add(inv.toolCallId);

        const res = (inv.result ?? {}) as Record<string, unknown>;
        const isBlocked = res.blocked === true || res.ok === false;
        const hasSanitizedXml = typeof res.sanitizedXmlPreview === "string";

        let status: TraceEntry["status"] = "ok";
        if (isBlocked) status = "blocked";
        else if (hasSanitizedXml) status = "sanitized";

        let summary = `${inv.toolName} completed`;
        if (isBlocked) {
          summary = String(res.message ?? res.error ?? "Blocked by policy");
        } else if (inv.toolName === "search_restaurants") {
          summary = `Returned ${String(res.count ?? 0)} kitchens (descriptions sanitized & XML-wrapped)`;
        } else if (inv.toolName === "get_menu") {
          summary = `Loaded ${String(res.dishCount ?? 0)} policy-safe dishes`;
        } else if (inv.toolName === "add_to_cart") {
          summary = "Item passed policy checks and joined your tray";
          shouldRefreshCart = true;
        } else if (inv.toolName === "view_cart") {
          shouldRefreshCart = true;
        } else if (inv.toolName === "preview_order") {
          summary = "Issued 5-min SHA-256 confirmation lock";
        } else if (inv.toolName === "place_order") {
          summary = "Order placed and lock consumed atomically";
          shouldRefreshCart = true;
          shouldRefreshOrders = true;
        } else if (inv.toolName === "cancel_order") {
          summary = "Order cancelled";
          shouldRefreshOrders = true;
        }

        newEntries.push({
          id: inv.toolCallId,
          toolName: inv.toolName,
          args: (inv.args ?? {}) as Record<string, unknown>,
          status,
          code: typeof res.error === "string" ? res.error : undefined,
          summary,
          latencyMs:
            typeof res.latencyMs === "number" ? res.latencyMs : undefined,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
        });
      }
    }

    if (newEntries.length > 0) {
      onTracesEmitted(newEntries);
    }
    if (shouldRefreshCart) void onCartChanged();
    if (shouldRefreshOrders) void onOrdersChanged();
  }, [messages, onCartChanged, onOrdersChanged, onTracesEmitted]);

  const sendPrompt = (text: string) => {
    void append({ role: "user", content: text });
  };

  return (
    <section className="flex min-h-[calc(100vh-116px)] flex-col justify-between gap-4">
      {/* Scrollable Editorial Feed */}
      <div className="flex-1 space-y-6 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="grid items-center gap-8 border-b border-[var(--border-hairline)] py-8 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:py-12"
          >
            <div className="min-w-0 space-y-4">
              <h2
                className="font-serif text-4xl font-medium leading-[1.08] tracking-tight text-[var(--text-primary)] sm:text-5xl"
                style={{ overflowWrap: "break-word" }}
              >
                What sounds good tonight?
              </h2>
              <p className="max-w-lg text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Ask in English or Hinglish. Dietary filters, allergen blocks,
                and closed-kitchen checks run deterministically before anything
                reaches your tray.
              </p>
            </div>

            <HairlineWelcome />
          </motion.div>
        )}

        {messages.map((msg) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className={`flex gap-3 ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            {msg.role !== "user" && (
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                <Utensils className="h-3.5 w-3.5" strokeWidth={1.75} />
              </span>
            )}

            <div
              className={`max-w-[90%] space-y-3 ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              {msg.content && (
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-card)]"
                  }`}
                >
                  {msg.content}
                </div>
              )}

              {/* Inline Tool Result Cards */}
              {msg.toolInvocations?.map((inv) => {
                if (inv.state !== "result") {
                  return (
                    <div
                      key={inv.toolCallId}
                      className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      <ShieldCheck
                        className="h-3.5 w-3.5 animate-pulse text-[var(--accent)]"
                        strokeWidth={1.75}
                      />
                      Running {inv.toolName}…
                    </div>
                  );
                }

                const result = (inv.result ?? {}) as Record<string, unknown>;

                if (result.blocked === true) {
                  return (
                    <div
                      key={inv.toolCallId}
                      className="flex items-start gap-2 rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
                    >
                      <ShieldAlert
                        className="mt-0.5 h-4 w-4 shrink-0"
                        strokeWidth={1.75}
                      />
                      <div>
                        <span className="font-semibold">
                          Policy block ({String(result.error)})
                        </span>
                        <p className="mt-0.5 text-[var(--text-primary)]">
                          {String(result.message)}
                        </p>
                      </div>
                    </div>
                  );
                }

                if (
                  inv.toolName === "get_menu" &&
                  Array.isArray(result.dishes) &&
                  result.dishes.length > 0
                ) {
                  const dishes = result.dishes as DishItem[];
                  return (
                    <div
                      key={inv.toolCallId}
                      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
                    >
                      {dishes.slice(0, 6).map((dish) => (
                        <DishCard
                          key={dish.id}
                          dish={dish}
                          adding={addingDishId === dish.id}
                          onAddToCart={(id) => void onAddToCart(id)}
                        />
                      ))}
                    </div>
                  );
                }

                if (
                  inv.toolName === "search_restaurants" &&
                  Array.isArray(result.restaurants) &&
                  result.restaurants.length > 0
                ) {
                  const restaurants = result.restaurants as RestaurantSummary[];
                  return (
                    <div
                      key={inv.toolCallId}
                      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                    >
                      {restaurants.slice(0, 4).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() =>
                            sendPrompt(`Show menu for ${r.name} (${r.id})`)
                          }
                          className="group flex flex-col items-start rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--accent)]/45 active:scale-[0.99]"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                              <Store
                                className="h-3.5 w-3.5 text-[var(--accent)]"
                                strokeWidth={1.75}
                              />
                              {r.name}
                            </span>
                            <span className="rounded bg-[var(--status-egg-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--status-egg)]">
                              {r.rating.toFixed(1)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                            {r.cuisine}, {r.estimatedEtaMinutes ?? "–"} min, from{" "}
                            <span className="font-mono tabular-nums">
                              ₹{r.minDishPrice ?? "–"}
                            </span>
                          </p>
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {r.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  );
                }

                return null;
              })}
            </div>
          </motion.div>
        ))}

        {error && (
          <div className="rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
            Could not reach Genie: {error.message}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Anchored Editorial Prompt Chips + Compact Voice Pill + Command Bar */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendPrompt(prompt)}
                className="group inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/45 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.98]"
              >
                <span>{prompt}</span>
                <ArrowUpRight
                  className="h-3 w-3 text-[var(--text-tertiary)] transition-colors group-hover:text-[var(--accent)]"
                  strokeWidth={1.75}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-card)] sm:flex-row sm:items-center">
          <form
            onSubmit={handleSubmit}
            className="flex flex-1 items-center gap-2 pl-2"
          >
            <input
              value={input}
              onChange={handleInputChange}
              placeholder="Ask in English or Hinglish… (e.g. spicy paneer under ₹300)"
              className="flex-1 bg-transparent py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Send</span>
            </button>
          </form>
        </div>

        {/* Compact Acoustic Concierge Audio Pill */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <VoiceOrb
            isThinking={isLoading}
            textToSpeak={lastAssistantText}
            onTranscript={sendPrompt}
          />
          <span className="text-[11px] text-[var(--text-tertiary)]">
            Powered by Gemini 2.5 Flash with deterministic policy locks
          </span>
        </div>
      </div>
    </section>
  );
}
