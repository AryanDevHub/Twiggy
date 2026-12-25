"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "ai/react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  Flame,
  Loader2,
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
  type TastePreferenceSignal,
} from "@/lib/intelligence";
import type {
  CartState,
  DishItem,
  OrderRecord,
  TraceEntry,
} from "@/types/twiggy";
import { VoiceAuraOrb, type AuraMode } from "./VoiceAuraOrb";
import { FormattedMessage } from "./FormattedMessage";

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

function isNutritionQuery(text: string): boolean {
  return /(nutrition|nutritional|calorie|calories|kcal|macro|macros|protein|carb|carbs|fat|pre-?workout|post-?workout|fuel|dietary value)/i.test(
    text,
  );
}

interface MacroChartData {
  title: string;
  kcalLabel?: string;
  carbs: { w: string; label: string };
  protein: { w: string; label: string };
  fat: { w: string; label: string };
}

function deriveMacroChartData(
  queryText: string,
  dish?: DishItem,
  recipeNutrition?: {
    title: string;
    kcalMin: number;
    kcalMax: number;
    proteinGramsMin: number;
    proteinGramsMax: number;
  },
): MacroChartData {
  if (recipeNutrition) {
    const highProt = recipeNutrition.proteinGramsMax >= 18;
    return {
      title: `⚡ ${recipeNutrition.title} · Nutrition`,
      kcalLabel: `~${recipeNutrition.kcalMin}–${recipeNutrition.kcalMax} kcal · ${recipeNutrition.proteinGramsMin}–${recipeNutrition.proteinGramsMax}g protein`,
      carbs: { w: "58%", label: "Moderate" },
      protein: { w: highProt ? "82%" : "50%", label: highProt ? "High" : "Moderate" },
      fat: { w: "28%", label: "Low" },
    };
  }

  if (dish) {
    const est = estimateDishNutrition(dish);
    const n = dish.name.toLowerCase();
    const highProt =
      Boolean(est.proteinNote) ||
      /(paneer|chicken|egg|tikka|tandoori|dal|protein|fish|prawn)/i.test(n);
    const highCarb = /(biryani|rice|noodle|pasta|dosa|paratha|naan|burger|pizza)/i.test(
      n,
    );
    const richFat = /(butter|makhani|malai|cream|cheese|fried|korma)/i.test(n);

    return {
      title: `⚡ ${dish.name} · Nutrition`,
      kcalLabel: `${est.kcalLabel}${est.proteinNote ? ` · ${est.proteinNote}` : ""}`,
      carbs: {
        w: highCarb ? "76%" : "48%",
        label: highCarb ? "High" : "Moderate",
      },
      protein: {
        w: highProt ? "84%" : "44%",
        label: highProt ? "High" : "Moderate",
      },
      fat: {
        w: richFat ? "62%" : "26%",
        label: richFat ? "Moderate" : "Low",
      },
    };
  }

  const q = queryText.toLowerCase();
  if (/(pre-?workout|before gym|running|cardio)/i.test(q)) {
    return {
      title: "⚡ Pre-workout: light + energy",
      carbs: { w: "78%", label: "High" },
      protein: { w: "42%", label: "Moderate" },
      fat: { w: "18%", label: "Low" },
    };
  }
  if (/(biryani|rice|pasta|noodle|dosa|pizza|burger)/i.test(q)) {
    return {
      title: "⚡ Meal Macro Balance",
      carbs: { w: "74%", label: "High" },
      protein: { w: "46%", label: "Moderate" },
      fat: { w: "42%", label: "Moderate" },
    };
  }
  return {
    title: "⚡ Post-workout: recover + refuel",
    carbs: { w: "52%", label: "Moderate" },
    protein: { w: "86%", label: "High" },
    fat: { w: "22%", label: "Low" },
  };
}

/** Motion-animated horizontal macro bar chart rendered when users ask about nutrition. */
function AnimatedMacroChart({ data }: { data: MacroChartData }) {
  const rows = [
    { name: "Carbs", barColor: "bg-[#EA580C]", ...data.carbs },
    { name: "Protein", barColor: "bg-[#1C1917]", ...data.protein },
    { name: "Fat", barColor: "bg-[#A8A29E]", ...data.fat },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5 shadow-xs"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1C1917]">{data.title}</span>
        {data.kcalLabel && (
          <span className="font-mono text-[10px] font-semibold text-[#EA580C]">
            {data.kcalLabel}
          </span>
        )}
      </div>

      <div className="space-y-2 text-[11px]">
        {rows.map((row, idx) => (
          <div
            key={row.name}
            className="grid grid-cols-[54px_1fr_62px] items-center gap-2"
          >
            <span className="font-medium text-[#57534E]">{row.name}</span>
            <div className="h-2 overflow-hidden rounded-full bg-[#EBE5DC]">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: row.w }}
                transition={{
                  duration: 0.7,
                  delay: idx * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`h-full rounded-full ${row.barColor}`}
              />
            </div>
            <span className="text-right font-semibold text-[#1C1917]">
              {row.label}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-2 text-[9px] text-[#78716C]">
        Illustrative nutrition estimate only
      </p>
    </motion.div>
  );
}

/** Custom illustrated Floating Blue Genie SVG (emerging from ethereal mist — no lamp). */
function FloatingGenieSvg({
  idPrefix,
  className,
}: {
  idPrefix: string;
  className?: string;
}) {
  const bodyId = `${idPrefix}Body`;
  const headId = `${idPrefix}Head`;
  const mistId = `${idPrefix}Mist`;

  return (
    <svg
      viewBox="0 0 120 140"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={bodyId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="45%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
        <linearGradient id={headId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="100%" stopColor="#3b82f6" />
        </linearGradient>
        <linearGradient id={mistId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#bae6fd" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Glowing Mist / Ethereal Swirl Tail (Strictly NO Lamp) */}
      <g className="genie-mist">
        <path
          d="M42 78 C36 96, 76 102, 62 120 C54 130, 44 124, 52 114 C60 104, 42 96, 56 78 Z"
          fill={`url(#${mistId})`}
        />
        <path
          d="M32 90 C24 104, 46 112, 38 126"
          stroke="#7dd3fc"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
          opacity="0.72"
        />
        <path
          d="M82 86 C92 100, 72 110, 80 122"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.65"
        />
      </g>

      {/* Sleek Sculpted Torso */}
      <path
        d="M28 50 C24 64, 36 79, 46 80 L74 80 C84 79, 96 64, 92 50 C82 43, 38 43, 28 50 Z"
        fill={`url(#${bodyId})`}
      />

      {/* Waving & Friendly Arms */}
      <path
        d="M29 52 C17 59, 20 74, 38 71"
        stroke="#60a5fa"
        strokeWidth="9.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M91 52 C102 52, 104 40, 96 31"
        stroke="#60a5fa"
        strokeWidth="9.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Sleek Gold Cuffs & Sash Accent */}
      <rect
        x="26"
        y="64"
        width="9"
        height="4"
        rx="2"
        fill="#facc15"
        transform="rotate(-14 30 66)"
      />
      <rect
        x="92"
        y="34"
        width="9"
        height="4"
        rx="2"
        fill="#facc15"
        transform="rotate(22 96 36)"
      />
      <path
        d="M44 76 Q60 82 76 76"
        stroke="#facc15"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />

      {/* Head */}
      <circle cx="60" cy="34" r="18" fill={`url(#${headId})`} />

      {/* Floating Topknot */}
      <path
        d="M56 17 C53 6, 70 2, 74 13 C69 15, 65 16, 62 19 Z"
        fill="#1e3a8a"
      />
      <ellipse cx="60" cy="17" rx="5.5" ry="2.5" fill="#facc15" />

      {/* Friendly Eyes */}
      <ellipse cx="53" cy="33" rx="2.7" ry="3.4" fill="#0f172a" />
      <ellipse cx="67" cy="33" rx="2.7" ry="3.4" fill="#0f172a" />
      <circle cx="54" cy="31.5" r="1" fill="#ffffff" />
      <circle cx="68" cy="31.5" r="1" fill="#ffffff" />

      {/* Brows */}
      <path
        d="M48 27 Q53 24 57 27"
        stroke="#0f172a"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M63 27 Q67 24 72 27"
        stroke="#0f172a"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Warm Smile */}
      <path
        d="M52 40 Q60 47 68 40"
        stroke="#0f172a"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M55 41 Q60 45 65 41" fill="#ffffff" />

      {/* Subtle Cheeks */}
      <circle cx="47.5" cy="38.5" r="2.2" fill="#dbeafe" opacity="0.7" />
      <circle cx="72.5" cy="38.5" r="2.2" fill="#dbeafe" opacity="0.7" />
    </svg>
  );
}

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

  // Phase 1: Unified Vision + Recipe + Option A Grocery Checklist state
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [visionData, setVisionData] = useState<{
    analysis: {
      isFood: boolean;
      dishName: string;
      alternatives: string[];
      confidence: "high" | "medium" | "low";
      confidenceReason?: string;
      foodCategory?: string;
      cuisine?: string;
      cookingStyle?: string;
      apparentIngredients: string[];
      estimatedNutrition: {
        kcalMin: number;
        kcalMax: number;
        proteinGramsMin: number;
        proteinGramsMax: number;
        carbsGramsMin: number;
        carbsGramsMax: number;
        fatGramsMin: number;
        fatGramsMax: number;
        source: "model_estimate";
        uncertaintyNote: string;
      } | null;
      allergenWarning: string;
    };
    catalogMatch: {
      exactMatchFound: boolean;
      suggestRecipe: boolean;
      matchedDishes: Array<{
        dishId: string;
        name: string;
        restaurantName: string;
        price: number;
        etaMinutes: number;
        rating: number;
        vegType: string;
        imageUrl: string;
        safeForUser: boolean;
        safetyReason: string | null;
      }>;
      similarDishes: Array<{
        dishId: string;
        name: string;
        restaurantName: string;
        price: number;
        etaMinutes: number;
        rating: number;
        vegType: string;
        imageUrl: string;
        safeForUser: boolean;
        safetyReason: string | null;
      }>;
    };
  } | null>(null);
  const [activeRecipeTitle, setActiveRecipeTitle] = useState<string | null>(null);
  const [pantryMap, setPantryMap] = useState<Record<string, boolean>>({});
  const [copiedList, setCopiedList] = useState(false);
  const [groceryMatchBusy, setGroceryMatchBusy] = useState(false);
  const [groceryMatchMsg, setGroceryMatchMsg] = useState<string | null>(null);
  const [tastePrefs, setTastePrefs] = useState<TastePreferenceSignal[]>([]);
  const [personalizationOn, setPersonalizationOn] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const visionContext = useMemo(() => {
    if (!visionData?.analysis?.isFood) return null;
    return {
      dishName: visionData.analysis.dishName,
      alternatives: visionData.analysis.alternatives,
      confidence: visionData.analysis.confidence,
      cuisine: visionData.analysis.cuisine,
      foodCategory: visionData.analysis.foodCategory,
      apparentIngredients: visionData.analysis.apparentIngredients,
      exactMatchFound: visionData.catalogMatch.exactMatchFound,
      estimatedNutrition: visionData.analysis.estimatedNutrition,
    };
  }, [visionData]);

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
      visionContext,
      activeRecipe: activeRecipeTitle ? { title: activeRecipeTitle } : null,
    },
  });

  const handleImageSelected = async (
    ev: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    setVisionError(null);

    if (file.size > 4 * 1024 * 1024) {
      setVisionError("Image exceeds 4 MB limit. Please choose a smaller photo.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setVisionError("Only JPEG, PNG, and WebP photos are supported.");
      return;
    }

    setVisionBusy(true);
    setViewMode("chat");
    try {
      const fd = new FormData();
      fd.append("image", file);
      if (input.trim()) fd.append("query", input.trim());
      const res = await fetch("/api/vision/analyze", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setVisionError(data?.message ?? "Could not analyze food photo.");
        return;
      }
      setVisionData({
        analysis: data.analysis,
        catalogMatch: data.catalogMatch,
      });
    } catch {
      setVisionError("Network error while analyzing photo.");
    } finally {
      setVisionBusy(false);
    }
  };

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

  useEffect(() => {
    if (!open) return;
    fetch("/api/personalization", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((dna) => {
        if (!dna) return;
        setPersonalizationOn(dna.user?.personalizationEnabled !== false);
        setTastePrefs(dna.preferences ?? []);
      })
      .catch(() => {});
  }, [open, orders.length]);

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
            className="fixed inset-x-2 bottom-[84px] z-50 flex max-h-[82dvh] flex-col overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[#FFFDF9] shadow-[0_24px_60px_-16px_rgba(28,25,23,0.22)] sm:inset-x-auto sm:bottom-[94px] sm:right-6 sm:max-h-[640px] sm:w-[420px]"
          >
            {/* Header — Warm Paper + Orange Sparkle Icon */}
            <header className="border-b border-[var(--border-hairline)] bg-[#FAF8F5] px-4 pt-3.5 pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    aria-label="Twiggy Genie"
                    className="genie-float flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] p-0.5 ring-1 ring-[#3B82F6]/20 shadow-sm"
                  >
                    <FloatingGenieSvg
                      idPrefix="headerGenie"
                      className="h-10 w-9 overflow-visible"
                    />
                  </div>
                  <div className="leading-tight">
                    <h2 className="text-[15px] font-bold tracking-tight text-[#1C1917]">
                      Twiggy Genie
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
                  {/* Clean Welcome Card on empty chat (no macro bar clutter at start) */}
                  {messages.length === 0 && pillar === "fuel" && (
                    <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5">
                      <p className="text-xs font-bold text-[#1C1917]">
                        ✨ Hey! I&apos;m your Twiggy Genie
                      </p>
                      <p className="text-[11px] leading-relaxed text-[#57534E]">
                        Ask me for restaurant dishes 🍽️, nutrition &amp; macro
                        breakdowns ⚡, step-by-step recipes 👨‍🍳, or groceries 🧺.
                      </p>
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
                  {messages.map((msg, msgIdx) => {
                    const prevUserMsg =
                      msg.role !== "user"
                        ? [...messages.slice(0, msgIdx)]
                            .reverse()
                            .find((m) => m.role === "user")?.content ?? ""
                        : "";
                    const wantsNutritionChart =
                      msg.role !== "user" &&
                      (isNutritionQuery(prevUserMsg) ||
                        isNutritionQuery(msg.content ?? ""));

                    // Extract first dish or recipe nutrition from tool invocations if present
                    let chartDish: DishItem | undefined;
                    let chartRecipe:
                      | {
                          title: string;
                          kcalMin: number;
                          kcalMax: number;
                          proteinGramsMin: number;
                          proteinGramsMax: number;
                        }
                      | undefined;

                    if (wantsNutritionChart && msg.toolInvocations) {
                      for (const inv of msg.toolInvocations) {
                        if (inv.state !== "result") continue;
                        const r = (inv.result ?? {}) as Record<string, unknown>;
                        if (
                          inv.toolName === "get_menu" &&
                          Array.isArray(r.dishes) &&
                          r.dishes.length > 0 &&
                          !chartDish
                        ) {
                          const ranked = rankDishesForContext(
                            r.dishes as DishItem[],
                            {
                              budget: cart?.budget?.userBudget,
                              context: companionContext,
                              tastePreferences: tastePrefs,
                              personalizationEnabled: personalizationOn,
                            },
                          );
                          chartDish = ranked[0]?.dish;
                        }
                        if (
                          inv.toolName === "generate_recipe" &&
                          r.recipe &&
                          typeof r.recipe === "object"
                        ) {
                          const rec = r.recipe as {
                            title: string;
                            estimatedNutritionPerServing?: {
                              kcalMin: number;
                              kcalMax: number;
                              proteinGramsMin: number;
                              proteinGramsMax: number;
                            } | null;
                          };
                          if (rec.estimatedNutritionPerServing) {
                            chartRecipe = {
                              title: rec.title,
                              ...rec.estimatedNutritionPerServing,
                            };
                          }
                        }
                      }
                    }

                    return (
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
                            className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                              msg.role === "user"
                                ? "bg-[#F97316] font-medium text-white shadow-xs whitespace-pre-wrap"
                                : "border border-[var(--border-hairline)] bg-[#FAF8F5] text-[#1C1917]"
                            }`}
                          >
                            {msg.role === "user" ? (
                              msg.content
                            ) : (
                              <FormattedMessage content={msg.content} />
                            )}
                          </div>
                        </div>
                      )}

                      {wantsNutritionChart && msg.content && (
                        <AnimatedMacroChart
                          data={deriveMacroChartData(
                            `${prevUserMsg} ${msg.content}`,
                            chartDish,
                            chartRecipe,
                          )}
                        />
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
                                    tastePreferences: tastePrefs,
                                    personalizationEnabled: personalizationOn,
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

                            {/* Inline Structured Recipe & Option A Grocery Checklist */}
                            {inv.toolName === "generate_recipe" &&
                              Boolean(res.recipe) && (() => {
                                const rec = res.recipe as {
                                  title: string;
                                  description?: string;
                                  servings: number;
                                  prepMinutes: number;
                                  cookMinutes: number;
                                  difficulty: string;
                                  steps: string[];
                                  youtubeSearchUrl: string;
                                  youtubeVerifiedVideos?: Array<{
                                    videoId: string;
                                    title: string;
                                    channelTitle: string;
                                    thumbnailUrl?: string;
                                    url: string;
                                  }>;
                                  safetyNote?: string;
                                  estimatedNutritionPerServing?: {
                                    kcalMin: number;
                                    kcalMax: number;
                                    proteinGramsMin: number;
                                    proteinGramsMax: number;
                                  } | null;
                                  groceryChecklist: Array<{
                                    id: string;
                                    name: string;
                                    quantityLabel: string;
                                    optional: boolean;
                                  }>;
                                };
                                if (activeRecipeTitle !== rec.title) {
                                  queueMicrotask(() => setActiveRecipeTitle(rec.title));
                                }
                                const missing = rec.groceryChecklist.filter(
                                  (i) => !pantryMap[i.id],
                                );
                                return (
                                  <div className="space-y-2 rounded-2xl border border-[#EA580C]/20 bg-[#FFFBF7] p-3 text-[11px] text-[#1C1917]">
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <p className="inline-flex items-center gap-1 font-bold text-[#1C1917]">
                                          <ChefHat className="h-3.5 w-3.5 text-[#EA580C]" />
                                          {rec.title}
                                        </p>
                                        <p className="text-[10px] text-[#78716C]">
                                          {rec.servings} servings · Prep {rec.prepMinutes}m · Cook {rec.cookMinutes}m · {rec.difficulty}
                                        </p>
                                      </div>
                                      <a
                                        href={rec.youtubeSearchUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                                      >
                                        YouTube
                                        <ExternalLink className="h-2.5 w-2.5" />
                                      </a>
                                    </div>

                                    {rec.estimatedNutritionPerServing && (
                                      <p className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] text-[#9A3412]">
                                        ~{rec.estimatedNutritionPerServing.kcalMin}–{rec.estimatedNutritionPerServing.kcalMax} kcal est. · {rec.estimatedNutritionPerServing.proteinGramsMin}–{rec.estimatedNutritionPerServing.proteinGramsMax}g protein/serving (illustrative estimate only)
                                      </p>
                                    )}

                                    <div>
                                      <div className="mb-1 flex items-center justify-between">
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                                          Ingredient Checklist (tap items you have)
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const txt = [
                                              `Shopping list for ${rec.title}:`,
                                              ...missing.map((m) => `- ${m.name} (${m.quantityLabel})`),
                                            ].join("\n");
                                            navigator.clipboard?.writeText(txt).catch(() => {});
                                            setCopiedList(true);
                                            window.setTimeout(() => setCopiedList(false), 1500);
                                          }}
                                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#EA580C]"
                                        >
                                          <ClipboardCopy className="h-3 w-3" />
                                          {copiedList ? "Copied!" : `Copy missing (${missing.length})`}
                                        </button>
                                      </div>
                                      <div className="grid grid-cols-1 gap-1">
                                        {rec.groceryChecklist.map((ing) => {
                                          const checked = Boolean(pantryMap[ing.id]);
                                          return (
                                            <button
                                              key={ing.id}
                                              type="button"
                                              onClick={() =>
                                                setPantryMap((prev) => ({
                                                  ...prev,
                                                  [ing.id]: !prev[ing.id],
                                                }))
                                              }
                                              className={`flex items-center justify-between rounded-lg border px-2 py-1 text-left text-[10px] transition ${
                                                checked
                                                  ? "border-[#15803D]/25 bg-[#15803D]/10 text-[#15803D] line-through"
                                                  : "border-[var(--border-hairline)] bg-white text-[#1C1917]"
                                              }`}
                                            >
                                              <span>{ing.name}</span>
                                              <span className="text-[#78716C]">
                                                {checked ? "In pantry" : ing.quantityLabel}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                      <div className="mt-2 flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={groceryMatchBusy || missing.length === 0}
                                          onClick={async () => {
                                            setGroceryMatchBusy(true);
                                            setGroceryMatchMsg(null);
                                            try {
                                              const mRes = await fetch("/api/grocery/match-ingredients", {
                                                method: "POST",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({
                                                  ingredients: missing.map((m) => ({
                                                    name: m.name,
                                                    quantityLabel: m.quantityLabel,
                                                  })),
                                                }),
                                              });
                                              const mData = await mRes.json();
                                              const matched = (mData.matches ?? []).filter(
                                                (x: { matched?: { id: string; isAvailable: boolean } | null }) =>
                                                  x.matched?.isAvailable,
                                              );
                                              let added = 0;
                                              for (const item of matched) {
                                                const addRes = await fetch("/api/grocery/cart", {
                                                  method: "POST",
                                                  headers: { "Content-Type": "application/json" },
                                                  body: JSON.stringify({
                                                    productId: item.matched.id,
                                                    delta: 1,
                                                  }),
                                                });
                                                if (addRes.ok) added++;
                                              }
                                              setGroceryMatchMsg(
                                                added > 0
                                                  ? `Added ${added}/${missing.length} matched packs to Genie Grocery cart.`
                                                  : "No matching in-stock grocery packs found.",
                                              );
                                            } catch {
                                              setGroceryMatchMsg("Could not sync ingredients to grocery cart.");
                                            } finally {
                                              setGroceryMatchBusy(false);
                                            }
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#166534] disabled:opacity-50"
                                        >
                                          {groceryMatchBusy ? "Matching…" : `Add Missing (${missing.length}) to Grocery Cart`}
                                        </button>
                                        <a
                                          href="/checkout"
                                          className="text-[10px] font-semibold text-[#EA580C] hover:underline"
                                        >
                                          Open Checkout →
                                        </a>
                                      </div>
                                      {groceryMatchMsg && (
                                        <p className="mt-1 text-[10px] font-semibold text-[#15803D]">
                                          {groceryMatchMsg}
                                        </p>
                                      )}
                                      <p className="mt-1 text-[9px] text-[#78716C]">
                                        Matched items add actual demo pack sizes & prices to Genie Grocery.
                                      </p>
                                    </div>

                                    <ol className="list-decimal space-y-0.5 pl-4 text-[10px] text-[#44403C]">
                                      {rec.steps.slice(0, 6).map((step, idx) => (
                                        <li key={idx}>{step}</li>
                                      ))}
                                    </ol>

                                    {rec.youtubeVerifiedVideos && rec.youtubeVerifiedVideos.length > 0 && (
                                      <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-2">
                                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                                          Verified Cooking Tutorials
                                        </p>
                                        {rec.youtubeVerifiedVideos.map((vid) => (
                                          <a
                                            key={vid.videoId}
                                            href={vid.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-white p-1.5 hover:border-[#EA580C]"
                                          >
                                            {vid.thumbnailUrl && (
                                              <img
                                                src={vid.thumbnailUrl}
                                                alt={vid.title}
                                                className="h-10 w-16 shrink-0 rounded-lg object-cover"
                                              />
                                            )}
                                            <div className="min-w-0 flex-1">
                                              <p className="line-clamp-1 text-[10px] font-semibold text-[#1C1917]">
                                                {vid.title}
                                              </p>
                                              <p className="text-[9px] text-[#78716C]">
                                                {vid.channelTitle}
                                              </p>
                                            </div>
                                            <ExternalLink className="h-3 w-3 shrink-0 text-[#B91C1C]" />
                                          </a>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                            {/* Side-by-Side Dish Comparison Card */}
                            {inv.toolName === "compare_dishes" &&
                              Boolean(res.comparison) && (() => {
                                const cmp = res.comparison as {
                                  dishA: {
                                    dishId: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    etaMinutes: number;
                                    rating: number;
                                    estimate: {
                                      kcalMin: number;
                                      kcalMax: number;
                                      proteinGramsMin: number;
                                      proteinGramsMax: number;
                                    };
                                  };
                                  dishB: {
                                    dishId: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    etaMinutes: number;
                                    rating: number;
                                    estimate: {
                                      kcalMin: number;
                                      kcalMax: number;
                                      proteinGramsMin: number;
                                      proteinGramsMax: number;
                                    };
                                  };
                                  summary: {
                                    lowerEstimatedCalories: string;
                                    higherEstimatedProtein: string;
                                    lowerPrice: string;
                                    disclaimer: string;
                                  };
                                };
                                return (
                                  <div className="space-y-2 rounded-2xl border border-[#EA580C]/20 bg-[#FFFBF7] p-3 text-[11px]">
                                    <p className="font-bold text-[#1C1917]">
                                      Side-by-Side Dish Comparison
                                    </p>
                                    <div className="grid grid-cols-2 gap-2">
                                      {[cmp.dishA, cmp.dishB].map((d) => (
                                        <div
                                          key={d.dishId}
                                          className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-white p-2.5"
                                        >
                                          <div>
                                            <p className="line-clamp-2 font-bold text-[#1C1917]">
                                              {d.name}
                                            </p>
                                            <p className="truncate text-[9px] text-[#78716C]">
                                              {d.restaurantName}
                                            </p>
                                            <p className="mt-1 font-mono text-xs font-bold text-[#EA580C]">
                                              ₹{d.price} · {d.etaMinutes}m · ★{d.rating.toFixed(1)}
                                            </p>
                                            <p className="mt-0.5 text-[10px] text-[#57534E]">
                                              ~{d.estimate.kcalMin}–{d.estimate.kcalMax} kcal · {d.estimate.proteinGramsMin}–{d.estimate.proteinGramsMax}g protein
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busyDishId === d.dishId}
                                            onClick={() => void onAddToCart(d.dishId)}
                                            className="mt-2 w-full rounded-lg border border-[#EA580C] py-1 text-[10px] font-bold text-[#EA580C] hover:bg-[#EA580C] hover:text-white"
                                          >
                                            + ADD
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                    <p className="text-[10px] text-[#57534E]">
                                      Lower kcal: <strong>{cmp.summary.lowerEstimatedCalories}</strong> · Higher protein: <strong>{cmp.summary.higherEstimatedProtein}</strong> · Better price: <strong>{cmp.summary.lowerPrice}</strong>
                                    </p>
                                    <p className="text-[9px] text-[#78716C]">
                                      {cmp.summary.disclaimer}
                                    </p>
                                  </div>
                                );
                              })()}

                            {/* 1-Day Smart Fuel & Budget Meal Plan Card */}
                            {inv.toolName === "plan_day_meals" &&
                              Boolean(res.mealPlan) && (() => {
                                const mp = res.mealPlan as {
                                  city: string;
                                  dailyBudgetInr: number;
                                  totalEstimatedInr: number;
                                  disclaimer: string;
                                  slots: Array<{
                                    slot: string;
                                    timeLabel: string;
                                    dishId: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    kcalLabel: string;
                                  }>;
                                };
                                return (
                                  <div className="space-y-2 rounded-2xl border border-[#15803D]/25 bg-[#F0FDF4]/60 p-3 text-[11px]">
                                    <div className="flex items-center justify-between">
                                      <p className="font-bold text-[#1C1917]">
                                        1-Day Smart Fuel Plan ({mp.city})
                                      </p>
                                      <span className="rounded-full bg-[#15803D]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#15803D]">
                                        ₹{mp.totalEstimatedInr} / ₹{mp.dailyBudgetInr}
                                      </span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {mp.slots.map((s) => (
                                        <div
                                          key={`${s.slot}-${s.dishId}`}
                                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-white px-2.5 py-1.5"
                                        >
                                          <div className="min-w-0">
                                            <p className="text-[9px] font-bold uppercase tracking-wide text-[#EA580C]">
                                              {s.timeLabel} · {s.slot}
                                            </p>
                                            <p className="truncate font-semibold text-[#1C1917]">
                                              {s.name}
                                            </p>
                                            <p className="truncate text-[9px] text-[#78716C]">
                                              {s.restaurantName} · ₹{s.price} · {s.kcalLabel}
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busyDishId === s.dishId}
                                            onClick={() => void onAddToCart(s.dishId)}
                                            className="shrink-0 rounded-lg bg-[#EA580C] px-2.5 py-1 text-[10px] font-bold text-white"
                                          >
                                            ADD
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                    <p className="text-[9px] text-[#78716C]">{mp.disclaimer}</p>
                                  </div>
                                );
                              })()}
                          </div>
                        );
                      })}
                    </div>
                    );
                  })}

                  {/* Phase 1: Inline Recognized Food Card */}
                  {visionBusy && (
                    <div className="flex items-center gap-2 rounded-2xl border border-[#EA580C]/20 bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EA580C]" />
                      Identifying photo and matching live menu…
                    </div>
                  )}

                  {visionError && (
                    <p className="rounded-xl bg-[#B91C1C]/10 px-3 py-2 text-xs text-[#B91C1C]">
                      {visionError}
                    </p>
                  )}

                  {visionData && (
                    <div className="space-y-2 rounded-2xl border border-[#EA580C]/25 bg-white p-3 text-[11px] shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <Camera className="h-3.5 w-3.5 text-[#EA580C]" />
                            <p className="font-bold text-[#1C1917]">
                              {visionData.analysis.dishName}
                            </p>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                visionData.analysis.confidence === "high"
                                  ? "bg-[#15803D]/10 text-[#15803D]"
                                  : visionData.analysis.confidence === "medium"
                                    ? "bg-[#D97706]/10 text-[#92400E]"
                                    : "bg-[#B91C1C]/10 text-[#B91C1C]"
                              }`}
                            >
                              {visionData.analysis.confidence} conf.
                            </span>
                          </div>
                          {visionData.analysis.alternatives.length > 0 && (
                            <p className="mt-0.5 text-[10px] text-[#78716C]">
                              Also possible: {visionData.analysis.alternatives.join(", ")}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setVisionData(null)}
                          aria-label="Clear food photo result"
                          className="text-[#78716C] hover:text-[#1C1917]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {visionData.analysis.estimatedNutrition && (
                        <p className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] text-[#9A3412]">
                          Est. ~{visionData.analysis.estimatedNutrition.kcalMin}–
                          {visionData.analysis.estimatedNutrition.kcalMax} kcal · P{" "}
                          {visionData.analysis.estimatedNutrition.proteinGramsMin}–
                          {visionData.analysis.estimatedNutrition.proteinGramsMax}g · C{" "}
                          {visionData.analysis.estimatedNutrition.carbsGramsMin}–
                          {visionData.analysis.estimatedNutrition.carbsGramsMax}g · F{" "}
                          {visionData.analysis.estimatedNutrition.fatGramsMin}–
                          {visionData.analysis.estimatedNutrition.fatGramsMax}g (model estimate)
                        </p>
                      )}

                      <p className="rounded-lg bg-[#FEF2F2] px-2 py-1 text-[10px] text-[#991B1B]">
                        {visionData.analysis.allergenWarning}
                      </p>

                      {(visionData.catalogMatch.matchedDishes.length > 0 ||
                        visionData.catalogMatch.similarDishes.length > 0) && (
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                            {visionData.catalogMatch.exactMatchFound
                              ? "Exact catalogue matches"
                              : "Exact dish unavailable — similar options nearby"}
                          </p>
                          {(visionData.catalogMatch.matchedDishes.length > 0
                            ? visionData.catalogMatch.matchedDishes
                            : visionData.catalogMatch.similarDishes
                          )
                            .slice(0, 3)
                            .map((d) => (
                              <div
                                key={d.dishId}
                                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#1C1917]">
                                    {d.name}
                                  </p>
                                  <p className="truncate text-[10px] text-[#78716C]">
                                    {d.restaurantName} · ₹{d.price} · {d.etaMinutes} min
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={!d.safeForUser || busyDishId === d.dishId}
                                  onClick={() => void onAddToCart(d.dishId)}
                                  className="shrink-0 rounded-lg bg-[#EA580C] px-2 py-1 text-[10px] font-bold text-white disabled:bg-[#E7E5E4] disabled:text-[#78716C]"
                                >
                                  {d.safeForUser ? "ADD" : "Blocked"}
                                </button>
                              </div>
                            ))}
                        </div>
                      )}

                      {visionData.analysis.isFood && (
                        <button
                          type="button"
                          onClick={() => {
                            void append({
                              role: "user",
                              content: `Generate a recipe and ingredient checklist for ${visionData.analysis.dishName}`,
                            });
                          }}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#EA580C]/30 bg-[#FFF7ED] px-3 py-1.5 text-[11px] font-semibold text-[#EA580C] hover:bg-[#FFEDD5]"
                        >
                          <ChefHat className="h-3.5 w-3.5" />
                          {visionData.catalogMatch.exactMatchFound
                            ? "Show home recipe instead"
                            : "Unavailable nearby — make recipe & checklist"}
                        </button>
                      )}
                    </div>
                  )}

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
                    className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white py-1.5 pl-2 pr-1.5 shadow-xs focus-within:border-[#EA580C]"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={handleImageSelected}
                      className="hidden"
                      aria-label="Upload or capture food photo"
                    />
                    <button
                      type="button"
                      disabled={visionBusy}
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Identify food photo"
                      title="Upload or capture a food photo"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#78716C] transition hover:bg-[#FFF7ED] hover:text-[#EA580C] disabled:opacity-40"
                    >
                      {visionBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Camera className="h-4 w-4" strokeWidth={2} />
                      )}
                    </button>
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

      {/* Floating Blue Genie Trigger (No Lamp) / Close Button */}
      <div className="fixed bottom-5 right-5 z-50 sm:bottom-6 sm:right-6">
        {isLoading && (
          <motion.span
            aria-hidden="true"
            animate={{ scale: 1.45, opacity: 0 }}
            initial={{ scale: 1, opacity: 0.55 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
            className="pointer-events-none absolute inset-2 rounded-full border-2 border-[#2563EB]"
          />
        )}

        {open ? (
          <motion.button
            type="button"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => onOpenChange(false)}
            aria-label="Close Twiggy AI"
            className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[#EA580C]/30 bg-white shadow-[0_12px_30px_-6px_rgba(234,88,12,0.45)] ring-2 ring-white"
          >
            <X className="h-6 w-6 text-[#EA580C]" strokeWidth={2.25} />
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileHover={{ scale: 1.08, y: -4 }}
            whileTap={{ scale: 0.94 }}
            animate={pulseHappy ? { scale: [1, 1.18, 0.96, 1] } : { scale: 1 }}
            onClick={() => onOpenChange(true)}
            aria-label="Open Twiggy AI"
            className="genie-float relative flex h-24 w-20 items-center justify-center focus:outline-none"
          >
            {/* Floating Ambient Ring */}
            <span
              aria-hidden="true"
              className="absolute bottom-2 h-3 w-12 rounded-full bg-[#3B82F6]/35 blur-md"
            />
            {/* Sparkles */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-2 top-1 animate-ping text-xs text-[#38BDF8]"
            >
              ✦
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-1 top-5 animate-pulse text-[10px] text-[#93C5FD]"
            >
              ✧
            </span>

            {/* Custom Illustrated Floating Blue Genie SVG (Emerging from Ethereal Mist — NO LAMP) */}
            <FloatingGenieSvg
              idPrefix="fabGenie"
              className="h-24 w-20 overflow-visible"
            />
          </motion.button>
        )}
      </div>
    </>
  );
}
