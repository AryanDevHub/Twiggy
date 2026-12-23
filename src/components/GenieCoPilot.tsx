"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "ai/react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  MessageSquare,
  Mic,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  Star,
  X,
  Zap,
} from "lucide-react";
import {
  deriveTasteMemory,
  detectLanguage,
  estimateDishNutrition,
  rankDishesForContext,
  type CompanionContext,
  type DetectedLanguage,
  type FuelMode,
  type LanguagePref,
  type MoodMode,
} from "@/lib/intelligence";
import type {
  CartState,
  DishItem,
  OrderRecord,
  TraceEntry,
} from "@/types/twiggy";
import { VoiceAuraOrb, type AuraMode } from "./VoiceAuraOrb";

interface GenieCoPilotProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: CartState | null;
  orders: OrderRecord[];
  busyDishId: string | null;
  happySignal: number;
  onAddToCart: (dishId: string) => Promise<void>;
  onCartChanged: () => Promise<void>;
  onOrdersChanged: () => Promise<void>;
  onTracesEmitted: (entries: TraceEntry[]) => void;
}

type PillarTab = "fuel" | "calorie" | "mood";

const LANG_STORAGE_KEY = "twiggy_genie_lang_v3";

const LANG_LABELS: Record<LanguagePref, string> = {
  auto: "Auto",
  en: "EN",
  hinglish: "Hinglish",
  hi: "हिंदी",
};

const FUEL_SUB_CHIPS: Array<{ id: FuelMode; label: string; prompt: string }> = [
  {
    id: "pre_workout",
    label: "Pre-workout",
    prompt: "Gym in an hour, what should I eat? Keep it light and carb-forward.",
  },
  {
    id: "post_workout",
    label: "Post-workout",
    prompt:
      "Gym ke baad high-protein veg combo chahiye ₹350 ke andar, 35 mins mein aa jaye",
  },
  {
    id: "running",
    label: "Running / Sports",
    prompt: "Returning from a run soon — suggest a digestible balanced meal.",
  },
  {
    id: "yoga_rest",
    label: "Yoga / Rest",
    prompt: "Rest day light meal under ₹300, low spice please.",
  },
];

const MOOD_SUB_CHIPS: Array<{ id: MoodMode; label: string; prompt: string }> = [
  {
    id: "rainy_cozy",
    label: "Rainy & Cozy",
    prompt: "It's raining, I'm feeling tired and I've got ₹600. Suggest comfort food.",
  },
  {
    id: "tired_comfort",
    label: "Tired & Comfort",
    prompt: "Baarish ho rahi hai, tired feel kar raha hoon—comfort food under ₹500",
  },
  {
    id: "spicy_craving",
    label: "Spicy Craving",
    prompt: "Kuch spicy aur mast khana dikhao ₹350 ke andar",
  },
  {
    id: "light_fresh",
    label: "Light & Fresh",
    prompt: "Show me something light and fresh under ₹250",
  },
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult:
    | ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void)
    | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function GenieCoPilot({
  open,
  onOpenChange,
  cart,
  orders,
  busyDishId,
  happySignal,
  onAddToCart,
  onCartChanged,
  onOrdersChanged,
  onTracesEmitted,
}: GenieCoPilotProps) {
  const [viewMode, setViewMode] = useState<"chat" | "voice">("chat");
  const [pillar, setPillar] = useState<PillarTab>("fuel");
  const [langPref, setLangPref] = useState<LanguagePref>("auto");

  const [fuelMode, setFuelMode] = useState<FuelMode | null>("post_workout");
  const [moodMode, setMoodMode] = useState<MoodMode | null>(null);
  const [caloriesRemaining, setCaloriesRemaining] = useState<string>("500");

  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState<string>("");
  const [pulseHappy, setPulseHappy] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenInvocationsRef = useRef<Set<string>>(new Set());
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastSpokenRef = useRef<string | null>(null);

  const tasteMemory = useMemo(() => deriveTasteMemory(orders), [orders]);

  const companionContext: CompanionContext = useMemo(
    () => ({
      fuelMode: pillar === "fuel" ? fuelMode : null,
      moodMode: pillar === "mood" ? moodMode : null,
      caloriesRemaining:
        pillar === "calorie" && caloriesRemaining
          ? Number(caloriesRemaining)
          : null,
    }),
    [caloriesRemaining, fuelMode, moodMode, pillar],
  );

  const memoryNote = useMemo(() => {
    if (tasteMemory.orderCount === 0) return null;
    return [
      `Past orders: ${tasteMemory.orderCount}`,
      tasteMemory.favoriteRestaurant
        ? `favorite: ${tasteMemory.favoriteRestaurant.name}`
        : null,
      tasteMemory.usualItems.length > 0
        ? `usual items: ${tasteMemory.usualItems.map((u) => u.name).join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join("; ");
  }, [tasteMemory]);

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
    body: {
      companionContext,
      languagePref: langPref,
      memoryNote,
      voiceMode: viewMode === "voice",
    },
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (
        saved === "auto" ||
        saved === "en" ||
        saved === "hinglish" ||
        saved === "hi"
      ) {
        setLangPref(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const chooseLang = (next: LanguagePref) => {
    setLangPref(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const effectiveLang: DetectedLanguage = useMemo(() => {
    if (langPref !== "auto") return langPref;
    const latestUser = [...messages]
      .reverse()
      .find((m) => m.role === "user" && m.content.trim());
    return detectLanguage(latestUser?.content ?? input);
  }, [input, langPref, messages]);

  useEffect(() => {
    if (happySignal <= 0) return;
    setPulseHappy(true);
    const id = window.setTimeout(() => setPulseHappy(false), 1200);
    return () => window.clearTimeout(id);
  }, [happySignal]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, open, viewMode]);

  const speakReply = useCallback(
    (rawText: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const clean = rawText
        .replace(/<[^>]+>/g, " ")
        .replace(/[`*_#>-]+/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (!clean) return;
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(clean.slice(0, 420));
      const detected = langPref === "auto" ? detectLanguage(clean) : langPref;
      utt.lang =
        detected === "hi" ? "hi-IN" : detected === "hinglish" ? "en-IN" : "en-US";
      utt.rate = 1.02;
      utt.onstart = () => setSpeaking(true);
      utt.onend = () => setSpeaking(false);
      utt.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utt);
    },
    [langPref],
  );

  useEffect(() => {
    const newEntries: TraceEntry[] = [];
    let refreshCart = false;
    let refreshOrders = false;

    for (const msg of messages) {
      if (
        msg.role === "assistant" &&
        msg.content.trim() &&
        viewMode === "voice" &&
        !isLoading
      ) {
        if (lastSpokenRef.current !== msg.content) {
          lastSpokenRef.current = msg.content;
          setCaption(msg.content.slice(0, 140));
          speakReply(msg.content);
        }
      }

      for (const inv of msg.toolInvocations ?? []) {
        if (inv.state !== "result") continue;
        if (seenInvocationsRef.current.has(inv.toolCallId)) continue;
        seenInvocationsRef.current.add(inv.toolCallId);

        const res = (inv.result ?? {}) as Record<string, unknown>;
        const blocked = res.blocked === true || res.ok === false;
        if (inv.toolName === "add_to_cart" && !blocked) refreshCart = true;
        if (inv.toolName === "view_cart") refreshCart = true;
        if (inv.toolName === "place_order" && !blocked) {
          refreshCart = true;
          refreshOrders = true;
        }
        if (inv.toolName === "cancel_order" && !blocked) refreshOrders = true;

        newEntries.push({
          id: inv.toolCallId,
          toolName: inv.toolName,
          args: (inv.args ?? {}) as Record<string, unknown>,
          status: blocked ? "blocked" : "ok",
          code: typeof res.error === "string" ? res.error : undefined,
          summary: blocked
            ? String(res.message ?? res.error ?? "Blocked by policy")
            : `${inv.toolName} passed policy checks`,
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

    if (newEntries.length > 0) onTracesEmitted(newEntries);
    if (refreshCart) void onCartChanged();
    if (refreshOrders) void onOrdersChanged();
  }, [
    isLoading,
    messages,
    onCartChanged,
    onOrdersChanged,
    onTracesEmitted,
    speakReply,
    viewMode,
  ]);

  const toggleVoiceMic = () => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setCaption("Speech service unavailable — tap a quick voice prompt below.");
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }

    const rec = new Ctor();
    rec.lang =
      effectiveLang === "hi"
        ? "hi-IN"
        : effectiveLang === "hinglish"
          ? "en-IN"
          : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setListening(true);
      setCaption(
        effectiveLang === "hinglish"
          ? "Sun raha hoon… bolo kya order karna hai"
          : effectiveLang === "hi"
            ? "सुन रहा हूँ… बोलिए क्या मँगवाना है"
            : "AI is listening…",
      );
    };
    rec.onend = () => setListening(false);
    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "network") {
        setCaption(
          "Live mic blocked in this embedded browser — open in Chrome or tap a chip below.",
        );
      } else if (ev.error === "not-allowed") {
        setCaption("Allow microphone access or tap a chip below.");
      } else {
        setCaption(`Mic error: ${ev.error}`);
      }
    };
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setCaption(`"${transcript}"`);
        void append({ role: "user", content: transcript });
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const cartDishIds = useMemo(
    () => new Set((cart?.items ?? []).map((i) => i.dishId)),
    [cart],
  );

  const auraMode: AuraMode = listening
    ? "listening"
    : isLoading
      ? "thinking"
      : speaking
        ? "speaking"
        : "idle";

  const sendPrompt = (text: string) => {
    void append({ role: "user", content: text });
  };

  const macroProfile =
    fuelMode === "pre_workout"
      ? {
          title: "Pre-workout: light + energy",
          carbs: { w: "78%", label: "High" },
          protein: { w: "42%", label: "Moderate" },
          fat: { w: "18%", label: "Low" },
        }
      : {
          title: "Post-workout: recover + refuel",
          carbs: { w: "52%", label: "Moderate" },
          protein: { w: "86%", label: "High" },
          fat: { w: "22%", label: "Low" },
        };

  return (
    <>
      {/* Warm Cream & Saffron AI Companion Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            aria-label="Twiggy AI Food Concierge"
            className="fixed bottom-[94px] right-4 z-50 flex max-h-[620px] w-[calc(100vw-2rem)] max-w-[400px] flex-col overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[#FFFDF9] shadow-[0_24px_60px_-16px_rgba(28,25,23,0.22)] sm:right-6"
          >
            {/* Header — Warm Paper + Orange Sparkle Icon */}
            <header className="border-b border-[var(--border-hairline)] bg-[#FAF8F5] px-4 pt-3.5 pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F97316] to-[#EA580C] text-white shadow-sm">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div className="leading-tight">
                    <h2 className="text-[15px] font-bold tracking-tight text-[#1C1917]">
                      Twiggy AI
                    </h2>
                    <p className="text-[11px] text-[#78716C]">
                      Ask for anything. Delivered in minutes.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setViewMode((v) => (v === "chat" ? "voice" : "chat"))
                    }
                    className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                      viewMode === "voice"
                        ? "border-[#EA580C] bg-[#EA580C] text-white"
                        : "border-[var(--border-hairline)] bg-white text-[#57534E] hover:border-[#EA580C]/50"
                    }`}
                  >
                    {viewMode === "voice" ? (
                      <>
                        <MessageSquare className="h-3 w-3" /> Chat
                      </>
                    ) : (
                      <>
                        <Mic className="h-3 w-3" /> Voice
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close Twiggy AI panel"
                    className="rounded-full p-1 text-[#78716C] hover:bg-[#EBE5DC] hover:text-[#1C1917]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 3 Iconic Mode Pills: Fuel Mode | Calorie Sense | Mood Mode */}
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPillar("fuel");
                    setViewMode("chat");
                  }}
                  className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                    pillar === "fuel"
                      ? "bg-[#EA580C] text-white shadow-sm"
                      : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                  }`}
                >
                  <Zap className="h-3 w-3" /> Fuel Mode
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPillar("calorie");
                    setViewMode("chat");
                  }}
                  className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                    pillar === "calorie"
                      ? "bg-[#EA580C] text-white shadow-sm"
                      : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                  }`}
                >
                  <Flame className="h-3 w-3" /> Calorie Sense
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPillar("mood");
                    setViewMode("chat");
                  }}
                  className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                    pillar === "mood"
                      ? "bg-[#EA580C] text-white shadow-sm"
                      : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                  }`}
                >
                  <Smile className="h-3 w-3" /> Mood Mode
                </button>
              </div>
            </header>

            {viewMode === "voice" ? (
              /* VOICE CHAT SCREEN (matches warm cream & golden waveform reference) */
              <div className="flex flex-1 flex-col items-center justify-between gap-3 bg-gradient-to-b from-[#FFFBF5] via-[#FFF6EB] to-[#FAF8F5] px-5 py-6 text-center">
                <div className="space-y-1">
                  <h3 className="font-serif text-2xl font-medium text-[#1C1917]">
                    Voice Chat
                  </h3>
                  <p className="text-[11px] font-medium text-[#78716C]">
                    AI-Powered Ordering · {LANG_LABELS[langPref]}
                    {langPref === "auto" ? ` (${LANG_LABELS[effectiveLang]})` : ""}
                  </p>
                </div>

                <VoiceAuraOrb mode={auraMode} onClick={toggleVoiceMic} />

                <p className="min-h-[36px] max-w-xs text-xs leading-relaxed text-[#57534E]">
                  {caption ||
                    (effectiveLang === "hinglish"
                      ? "AI is listening… bolo kya khana hai"
                      : effectiveLang === "hi"
                        ? "बोलिए आज क्या मँगवाना है…"
                        : "Tap the orb and tell me what you're craving")}
                </p>

                <div className="flex flex-wrap justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const text =
                        "Gym ke baad high-protein veg combo chahiye ₹350 ke andar";
                      setCaption(`"${text}"`);
                      sendPrompt(text);
                    }}
                    className="rounded-full border border-[#F59E0B]/40 bg-white px-3 py-1 text-[10px] font-semibold text-[#1C1917] hover:border-[#EA580C]"
                  >
                    Post-gym veg combo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const text = "Show me a light Jain lunch under ₹250";
                      setCaption(`"${text}"`);
                      sendPrompt(text);
                    }}
                    className="rounded-full border border-[#F59E0B]/40 bg-white px-3 py-1 text-[10px] font-semibold text-[#1C1917] hover:border-[#EA580C]"
                  >
                    Light Jain lunch
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleVoiceMic}
                  aria-label="Toggle microphone"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white shadow-lg transition hover:scale-105 active:scale-95"
                >
                  <Mic className="h-5 w-5" />
                </button>
              </div>
            ) : (
              /* CHAT / DISCOVERY SCREEN */
              <>
                <div className="flex-1 space-y-3.5 overflow-y-auto bg-[#FFFDF9] p-4">
                  {/* Contextual Quick Card based on active Pillar */}
                  {messages.length === 0 && pillar === "fuel" && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5">
                        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-[#1C1917]">
                          <Zap className="h-3.5 w-3.5 text-[#EA580C]" />
                          <span>{macroProfile.title}</span>
                        </div>
                        <div className="space-y-2 text-[11px]">
                          <div className="grid grid-cols-[54px_1fr_58px] items-center gap-2">
                            <span className="text-[#57534E]">Carbs</span>
                            <div className="h-2 overflow-hidden rounded-full bg-[#EBE5DC]">
                              <div
                                className="h-full rounded-full bg-[#EA580C]"
                                style={{ width: macroProfile.carbs.w }}
                              />
                            </div>
                            <span className="text-right font-semibold text-[#1C1917]">
                              {macroProfile.carbs.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-[54px_1fr_58px] items-center gap-2">
                            <span className="text-[#57534E]">Protein</span>
                            <div className="h-2 overflow-hidden rounded-full bg-[#EBE5DC]">
                              <div
                                className="h-full rounded-full bg-[#1C1917]"
                                style={{ width: macroProfile.protein.w }}
                              />
                            </div>
                            <span className="text-right font-semibold text-[#1C1917]">
                              {macroProfile.protein.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-[54px_1fr_58px] items-center gap-2">
                            <span className="text-[#57534E]">Fat</span>
                            <div className="h-2 overflow-hidden rounded-full bg-[#EBE5DC]">
                              <div
                                className="h-full rounded-full bg-[#D6D3D1]"
                                style={{ width: macroProfile.fat.w }}
                              />
                            </div>
                            <span className="text-right font-semibold text-[#1C1917]">
                              {macroProfile.fat.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {FUEL_SUB_CHIPS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setFuelMode(c.id);
                              sendPrompt(c.prompt);
                            }}
                            className="rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-[11px] font-medium text-[#1C1917] transition hover:border-[#EA580C] hover:bg-[#FFF7ED]"
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {messages.length === 0 && pillar === "calorie" && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5">
                        <p className="text-xs font-bold text-[#1C1917]">
                          Keep your next meal under target
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="number"
                            min={150}
                            max={1500}
                            step={50}
                            value={caloriesRemaining}
                            onChange={(e) => setCaloriesRemaining(e.target.value)}
                            className="w-24 rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#1C1917] outline-none focus:border-[#EA580C]"
                          />
                          <span className="text-xs text-[#57534E]">
                            kcal est. remaining
                          </span>
                        </div>
                        <p className="mt-2 text-[10px] text-[#78716C]">
                          Illustrative estimates only — never lab-verified macros.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          sendPrompt(
                            `Dinner under ${caloriesRemaining || 500} kcal. I'll take estimated calories.`,
                          )
                        }
                        className="w-full rounded-full bg-[#EA580C] py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                      >
                        Find dinner under {caloriesRemaining || 500} kcal
                      </button>
                    </div>
                  )}

                  {messages.length === 0 && pillar === "mood" && (
                    <div className="space-y-3">
                      <p className="text-xs text-[#57534E]">
                        Tell me how you&apos;re feeling — or tap a mood below:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {MOOD_SUB_CHIPS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setMoodMode(c.id);
                              sendPrompt(c.prompt);
                            }}
                            className="rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-[11px] font-medium text-[#1C1917] transition hover:border-[#EA580C] hover:bg-[#FFF7ED]"
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Chat Messages */}
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`space-y-2 ${msg.role === "user" ? "flex flex-col items-end" : ""}`}
                    >
                      {msg.content && (
                        <div
                          className={`flex items-start gap-2 ${msg.role === "user" ? "justify-end" : ""}`}
                        >
                          {msg.role !== "user" && (
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white">
                              <Sparkles className="h-3 w-3" />
                            </span>
                          )}
                          <div
                            className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                              msg.role === "user"
                                ? "bg-[#F97316] font-medium text-white shadow-xs"
                                : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#1C1917]"
                            }`}
                          >
                            {msg.content}
                          </div>
                        </div>
                      )}

                      {/* Tool Traces + Rich Dish Cards */}
                      {msg.toolInvocations?.map((inv) => {
                        if (inv.state !== "result") {
                          return (
                            <span
                              key={inv.toolCallId}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-1 text-[10px] font-semibold text-[#EA580C]"
                            >
                              <ShieldCheck className="h-3 w-3 animate-spin" />
                              Checking {inv.toolName}…
                            </span>
                          );
                        }

                        const res = (inv.result ?? {}) as Record<string, unknown>;
                        const blocked = res.blocked === true;
                        const expanded = Boolean(expandedTraces[inv.toolCallId]);

                        return (
                          <div key={inv.toolCallId} className="w-full space-y-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTraces((p) => ({
                                  ...p,
                                  [inv.toolCallId]: !p[inv.toolCallId],
                                }))
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                                blocked
                                  ? "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
                                  : "border-[var(--border-hairline)] bg-[#FAF8F5] text-[#57534E]"
                              }`}
                            >
                              {blocked ? (
                                <ShieldAlert className="h-3 w-3" />
                              ) : (
                                <ShieldCheck className="h-3 w-3 text-[#15803D]" />
                              )}
                              <span>
                                {inv.toolName}
                                {blocked ? ` · ${String(res.error)}` : " · verified"}
                              </span>
                              {expanded ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>

                            {expanded && (
                              <pre className="max-h-24 overflow-auto rounded-lg bg-[#1C1917] p-2 text-[9px] text-[#FAF8F5]">
                                {JSON.stringify(res, null, 2).slice(0, 400)}
                              </pre>
                            )}

                            {/* Rich Inline Dish Cards (ranked deterministically with real explanations) */}
                            {inv.toolName === "get_menu" &&
                              Array.isArray(res.dishes) &&
                              res.dishes.length > 0 && (
                                <div className="space-y-2">
                                  {rankDishesForContext(res.dishes as DishItem[], {
                                    budget: cart?.budget?.userBudget,
                                    context: companionContext,
                                  })
                                    .slice(0, 3)
                                    .map(({ dish, explanation }) => {
                                      const added = cartDishIds.has(dish.id);
                                      const est = estimateDishNutrition(dish);
                                      const withinKcal =
                                        caloriesRemaining &&
                                        est.maxKcal <= Number(caloriesRemaining);
                                      return (
                                        <div
                                          key={dish.id}
                                          className={`flex items-center gap-2.5 rounded-2xl border bg-white p-2.5 shadow-[var(--shadow-card)] ${
                                            withinKcal
                                              ? "border-[#15803D]/35"
                                              : "border-[var(--border-hairline)]"
                                          }`}
                                        >
                                          <img
                                            src={dish.imageUrl}
                                            alt={dish.name}
                                            className="h-14 w-14 shrink-0 rounded-xl object-cover"
                                          />
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate text-xs font-bold text-[#1C1917]">
                                              {dish.name}
                                            </p>
                                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                                              <span className="inline-flex items-center gap-0.5 rounded bg-[#15803D] px-1 py-0.5 font-mono text-[9px] font-bold text-white">
                                                <Star className="h-2.5 w-2.5 fill-current" />
                                                {dish.rating.toFixed(1)}
                                              </span>
                                              <span className="font-mono font-medium text-[#57534E]">
                                                {est.kcalLabel}
                                              </span>
                                            </div>
                                            <p className="mt-0.5 truncate text-[10px] text-[#78716C]">
                                              {explanation}
                                            </p>
                                            <p className="mt-0.5 font-mono text-xs font-bold text-[#1C1917]">
                                              ₹{dish.price}
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busyDishId === dish.id}
                                            onClick={() =>
                                              void onAddToCart(dish.id)
                                            }
                                            className={`shrink-0 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                                              added
                                                ? "border-[#15803D] bg-[#15803D] text-white"
                                                : "border-[#EA580C]/40 bg-white text-[#EA580C] hover:bg-[#EA580C] hover:text-white"
                                            }`}
                                          >
                                            {added ? (
                                              <span className="inline-flex items-center gap-0.5">
                                                <Check className="h-3 w-3" /> Added
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-0.5">
                                                <Plus className="h-3 w-3" /> ADD
                                              </span>
                                            )}
                                          </button>
                                        </div>
                                      );
                                    })}
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  ))}

                  {error && (
                    <p className="rounded-xl bg-[#B91C1C]/10 px-3 py-2 text-xs text-[#B91C1C]">
                      {error.message}
                    </p>
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Language row + Rounded Input Composer */}
                <div className="border-t border-[var(--border-hairline)] bg-[#FAF8F5] px-3 pt-2 pb-3">
                  <div className="mb-2 flex items-center justify-between text-[10px]">
                    <div className="inline-flex items-center gap-1 rounded-full bg-[#EBE5DC]/70 p-0.5 font-semibold">
                      {(["auto", "en", "hinglish", "hi"] as LanguagePref[]).map(
                        (l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => chooseLang(l)}
                            className={`rounded-full px-2 py-0.5 transition ${
                              langPref === l
                                ? "bg-white text-[#1C1917] shadow-xs"
                                : "text-[#78716C] hover:text-[#1C1917]"
                            }`}
                          >
                            {LANG_LABELS[l]}
                          </button>
                        ),
                      )}
                    </div>
                    <span className="text-[#78716C]">
                      {tasteMemory.orderCount > 0
                        ? `Remembers ${tasteMemory.orderCount} order${tasteMemory.orderCount > 1 ? "s" : ""}`
                        : "Illustrative kcal est."}
                    </span>
                  </div>

                  <form
                    onSubmit={handleSubmit}
                    className="flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-white py-1.5 pl-4 pr-1.5 shadow-xs focus-within:border-[#EA580C]"
                  >
                    <input
                      value={input}
                      onChange={handleInputChange}
                      placeholder={
                        effectiveLang === "hinglish"
                          ? "Bolo ya kuch bhi pucho…"
                          : effectiveLang === "hi"
                            ? "कुछ भी पूछें…"
                            : "Ask for anything…"
                      }
                      className="flex-1 bg-transparent text-xs text-[#1C1917] outline-none placeholder:text-[#78716C]"
                    />
                    <button
                      type="submit"
                      disabled={isLoading || !input.trim()}
                      aria-label="Send message"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white transition hover:bg-[#C2410C] disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
                    </button>
                  </form>
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Warm Saffron / Orange Floating Trigger Button */}
      <div className="fixed bottom-6 right-6 z-50">
        {isLoading && (
          <motion.span
            aria-hidden="true"
            animate={{ scale: 1.45, opacity: 0 }}
            initial={{ scale: 1, opacity: 0.55 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-[#EA580C]"
          />
        )}
        <motion.button
          type="button"
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          animate={pulseHappy ? { scale: [1, 1.18, 0.96, 1] } : { scale: 1 }}
          onClick={() => onOpenChange(!open)}
          aria-label={open ? "Close Twiggy AI" : "Open Twiggy AI"}
          className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F97316] to-[#EA580C] text-white shadow-[0_12px_30px_-6px_rgba(234,88,12,0.55)] ring-2 ring-white/80"
        >
          {open ? (
            <X className="h-6 w-6" strokeWidth={2} />
          ) : (
            <Sparkles className="h-6 w-6" strokeWidth={2} />
          )}
        </motion.button>
      </div>
    </>
  );
}
