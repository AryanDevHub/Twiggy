"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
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
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Sparkles,
  Square,
  Star,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { dispatchVoiceUiAction, type VoiceUiAction } from "@/lib/voice-control";
import {
  buildAuthoritativeNutritionRecord,
  type AuthoritativeNutritionRecord,
} from "@/lib/nutrition";
import {
  createVoiceSubmitGuard,
  dedupeRepeatedTranscriptPhrases,
  extractCleanRecognitionTranscripts,
  shouldSuppressVoiceEcho,
} from "@/lib/voice-dedupe";
import {
  VoiceLatencyRecorder,
  extractCompletedSentences,
} from "@/lib/voice-latency";
import {
  SINGLE_TTS_VOICE,
  cleanTextForBrowserSpeech,
} from "@/lib/tts-constants";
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
  screenContext?: string;
  onAddToCart: (dishId: string) => Promise<void>;
  onSetDishQty?: (dishId: string, quantity: number) => Promise<void>;
  onCartChanged: () => Promise<void>;
  onOrdersChanged: () => Promise<void>;
  onTracesEmitted?: (entries: TraceEntry[]) => void;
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
  continuous?: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult:
    | ((ev: {
        results: ArrayLike<{
          isFinal?: boolean;
          0: { transcript: string; confidence?: number };
        }>;
      }) => void)
    | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function isNutritionQuery(text: string): boolean {
  return /(nutrition|nutritional|macro|macros|calorie|calories|kcal|protein|carbs|carbohydrates|fats?\b)/i.test(
    text,
  );
}

interface MacroChartData {
  title: string;
  dishId?: string | null;
  restaurantId?: string | null;
  restaurantName?: string | null;
  toolCallId?: string | null;
  servingSize?: string | null;
  kcalLabel?: string;
  carbs: { w: string; label: string };
  protein: { w: string; label: string };
  fat: { w: string; label: string };
  fiberLabel?: string | null;
  allergens?: string[];
  sourceLabel?: string;
  disclaimer?: string;
}

function buildChartFromGrams(
  title: string,
  kcalLabel: string,
  carbs: [number, number],
  protein: [number, number],
  fat: [number, number],
  meta?: Omit<MacroChartData, "title" | "kcalLabel" | "carbs" | "protein" | "fat">,
): MacroChartData {
  const totalMax = Math.max(1, carbs[1] + protein[1] + fat[1]);
  const pct = (val: number) =>
    `${Math.min(92, Math.max(14, Math.round((val / totalMax) * 100)))}%`;

  return {
    title,
    kcalLabel,
    carbs: { w: pct(carbs[1]), label: `~${carbs[0]}–${carbs[1]}g` },
    protein: { w: pct(protein[1]), label: `~${protein[0]}–${protein[1]}g` },
    fat: { w: pct(fat[1]), label: `~${fat[0]}–${fat[1]}g` },
    ...meta,
  };
}

/** Single source of truth: convert an AuthoritativeNutritionRecord directly to UI chart data. */
function nutritionRecordToMacroChartData(
  rec: AuthoritativeNutritionRecord,
  toolCallId?: string | null,
): MacroChartData {
  const fiberLabel =
    rec.fiberGramsMin !== null && rec.fiberGramsMax !== null
      ? `~${rec.fiberGramsMin}–${rec.fiberGramsMax}g`
      : null;
  return buildChartFromGrams(
    `⚡ ${rec.dishName} · Nutrition`,
    rec.kcalLabel,
    [rec.carbsGramsMin, rec.carbsGramsMax],
    [rec.proteinGramsMin, rec.proteinGramsMax],
    [rec.fatGramsMin, rec.fatGramsMax],
    {
      dishId: rec.dishId,
      restaurantId: rec.restaurantId,
      restaurantName: rec.restaurantName,
      toolCallId: toolCallId ?? null,
      servingSize: rec.servingSize,
      fiberLabel,
      allergens: rec.allergens,
      sourceLabel:
        rec.source === "catalog_verified"
          ? "Verified catalog data"
          : "Illustrative estimate (not lab-verified)",
      disclaimer: rec.disclaimer,
    },
  );
}

/**
 * Turn-scoped chart derivation: NEVER falls back to get_menu[0], global visionData
 * from earlier turns, or unrelated cart items.
 */
function deriveTurnBoundMacroChart(
  recipeNutrition?: {
    title: string;
    kcalMin: number;
    kcalMax: number;
    proteinGramsMin: number;
    proteinGramsMax: number;
  },
  turnVisionAnalysis?: {
    dishName: string;
    estimatedNutrition: {
      kcalMin: number;
      kcalMax: number;
      proteinGramsMin: number;
      proteinGramsMax: number;
      carbsGramsMin: number;
      carbsGramsMax: number;
      fatGramsMin: number;
      fatGramsMax: number;
    } | null;
  },
): MacroChartData | null {
  if (turnVisionAnalysis?.estimatedNutrition) {
    const n = turnVisionAnalysis.estimatedNutrition;
    return buildChartFromGrams(
      `⚡ ${turnVisionAnalysis.dishName} · Nutrition`,
      `~${n.kcalMin}–${n.kcalMax} kcal est.`,
      [n.carbsGramsMin, n.carbsGramsMax],
      [n.proteinGramsMin, n.proteinGramsMax],
      [n.fatGramsMin, n.fatGramsMax],
      {
        servingSize: "Estimated from uploaded photo",
        sourceLabel: "Visual estimate (not lab-verified)",
        disclaimer: "Illustrative visual estimate only — actual nutrition varies by portion and oil.",
      },
    );
  }

  if (recipeNutrition) {
    const rec = buildAuthoritativeNutritionRecord({
      name: recipeNutrition.title,
    });
    return buildChartFromGrams(
      `⚡ ${recipeNutrition.title} · Nutrition`,
      `~${recipeNutrition.kcalMin}–${recipeNutrition.kcalMax} kcal est.`,
      [rec.carbsGramsMin, rec.carbsGramsMax],
      [recipeNutrition.proteinGramsMin, recipeNutrition.proteinGramsMax],
      [rec.fatGramsMin, rec.fatGramsMax],
      {
        servingSize: "1 home-cooked serving (est.)",
        sourceLabel: "Illustrative estimate (not lab-verified)",
        disclaimer: rec.disclaimer,
      },
    );
  }

  return null;
}

/** Motion-animated horizontal macro bar chart bound to one authoritative nutrition record. */
function AnimatedMacroChart({ data }: { data: MacroChartData }) {
  const rows = [
    { name: "Carbs", barColor: "bg-[#EA580C]", ...data.carbs },
    { name: "Protein", barColor: "bg-[#1C1917]", ...data.protein },
    { name: "Fat", barColor: "bg-[#A8A29E]", ...data.fat },
  ];

  return (
    <motion.div
      data-testid="nutrition-card"
      data-dish-id={data.dishId ?? ""}
      data-restaurant-id={data.restaurantId ?? ""}
      data-tool-call-id={data.toolCallId ?? ""}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] p-3.5 shadow-xs"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1C1917]">{data.title}</span>
        {data.kcalLabel && (
          <span className="font-mono text-[10px] font-semibold text-[#EA580C]">
            {data.kcalLabel}
          </span>
        )}
      </div>

      {(data.restaurantName || data.servingSize) && (
        <p className="mb-2 text-[10px] text-[#57534E]">
          {data.restaurantName ? `${data.restaurantName} · ` : ""}
          {data.servingSize ?? ""}
        </p>
      )}

      <div className="space-y-2 text-[11px]">
        {rows.map((row, idx) => (
          <div
            key={row.name}
            className="grid grid-cols-[54px_1fr_68px] items-center gap-2"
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

      {(data.fiberLabel || (data.allergens && data.allergens.length > 0)) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#57534E]">
          {data.fiberLabel && (
            <span>
              Fiber: <strong className="text-[#1C1917]">{data.fiberLabel}</strong>
            </span>
          )}
          {data.allergens && data.allergens.length > 0 && (
            <span>
              Allergens: <strong className="text-[#B91C1C]">{data.allergens.join(", ")}</strong>
            </span>
          )}
        </div>
      )}

      <p className="mt-2 text-[9px] text-[#78716C]">
        {data.sourceLabel ?? "Illustrative estimate (not lab-verified)"}
        {data.disclaimer ? ` — ${data.disclaimer}` : ""}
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
  screenContext,
  onAddToCart,
  onSetDishQty,
  onCartChanged,
  onOrdersChanged,
  onTracesEmitted,
}: GenieCoPilotProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [viewMode, setViewMode] = useState<"chat" | "voice">("chat");
  const isPartnerRoute = pathname.startsWith("/partner");
  const [partnerPillar, setPartnerPillar] = useState<"revenue" | "orders" | "menu">(
    "revenue",
  );
  const [pillar, setPillar] = useState<PillarTab>("fuel");
  const [langPref, setLangPref] = useState<LanguagePref>("auto");

  const [fuelMode, setFuelMode] = useState<FuelMode | null>(null);
  const [moodMode, setMoodMode] = useState<MoodMode | null>(null);
  const [caloriesRemaining, setCaloriesRemaining] = useState<string>("500");

  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceRepliesEnabled, setVoiceRepliesEnabled] = useState(true);
  const [lastSpokenText, setLastSpokenText] = useState<string>("");
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [liveVoiceChat, setLiveVoiceChat] = useState(false);
  const [voiceActivity, setVoiceActivity] = useState<string | null>(null);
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
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    previewUrl: string;
    fileName: string;
  } | null>(null);
  const [userAttachments, setUserAttachments] = useState<
    Record<
      number,
      {
        previewUrl: string;
        visionData?: typeof visionData;
      }
    >
  >({});
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenInvocationsRef = useRef<Set<string>>(new Set());
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastSpokenRef = useRef<string | null>(null);
  const lastSpokenTextRef = useRef<string>("");
  const lastSpokenEndedAtRef = useRef<number>(0);
  const voiceSubmitGuardRef = useRef(createVoiceSubmitGuard(4500));
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const serverTtsUnavailableRef = useRef(false);
  const speechSeqRef = useRef<number>(0);
  const manualStopRef = useRef<boolean>(false);
  const continuousRestartTimerRef = useRef<number | null>(null);
  const continuousVoiceRef = useRef<boolean>(continuousVoice);
  const liveVoiceChatRef = useRef<boolean>(liveVoiceChat);
  const viewModeRef = useRef(viewMode);
  const openRef = useRef(open);
  const isLoadingRef = useRef(false);
  const speakingRef = useRef(speaking);
  const listeningRef = useRef(listening);
  const startVoiceMicRef = useRef<() => void>(() => {});
  const streamedMsgIdRef = useRef<string | null>(null);
  const streamedOffsetRef = useRef<number>(0);
  const speechQueueRef = useRef<Array<{ text: string; promise: Promise<Blob | null> }>>([]);
  const isPlayingQueueRef = useRef<boolean>(false);
  const voiceSessionIdRef = useRef<string | null>(null);
  const activeTurnIdRef = useRef<string | null>(null);
  const latencyRecorderRef = useRef<VoiceLatencyRecorder>(new VoiceLatencyRecorder());
  const silenceEndpointTimerRef = useRef<number | null>(null);
  const [lastTurnFirstAudioMs, setLastTurnFirstAudioMs] = useState<number | null>(null);

  useEffect(() => {
    continuousVoiceRef.current = continuousVoice;
    liveVoiceChatRef.current = liveVoiceChat;
    viewModeRef.current = viewMode;
    openRef.current = open;
    speakingRef.current = speaking;
    listeningRef.current = listening;
  }, [continuousVoice, listening, liveVoiceChat, open, speaking, viewMode]);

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
    const parts: Array<string | null> = [
      screenContext ?? null,
      tasteMemory.orderCount > 0 ? `Past orders: ${tasteMemory.orderCount}` : null,
      tasteMemory.orderCount > 0 && tasteMemory.favoriteRestaurant
        ? `favorite: ${tasteMemory.favoriteRestaurant.name}`
        : null,
      tasteMemory.orderCount > 0 && tasteMemory.usualItems.length > 0
        ? `usual items: ${tasteMemory.usualItems.map((u) => u.name).join(", ")}`
        : null,
    ];
    const joined = parts.filter(Boolean).join(" | ");
    return joined || null;
  }, [screenContext, tasteMemory]);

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
    reload,
    stop,
    isLoading,
    error,
  } = useChat({
    api: "/api/chat",
    body: {
      companionContext,
      languagePref: langPref,
      memoryNote,
      voiceMode: viewMode === "voice" || liveVoiceChat,
      visionContext,
      activeRecipe: activeRecipeTitle ? { title: activeRecipeTitle } : null,
    },
  });

  const handleImageSelected = async (
    ev: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    setAttachMenuOpen(false);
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

    const previewUrl = URL.createObjectURL(file);
    setPendingAttachment({ previewUrl, fileName: file.name });
    setVisionData(null);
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
    if (viewMode === "chat") {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isLoading, pendingAttachment, viewMode]);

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

  const stopSpeech = useCallback(() => {
    speechSeqRef.current += 1;
    speechQueueRef.current = [];
    isPlayingQueueRef.current = false;
    if (continuousRestartTimerRef.current !== null) {
      window.clearTimeout(continuousRestartTimerRef.current);
      continuousRestartTimerRef.current = null;
    }
    if (silenceEndpointTimerRef.current !== null) {
      window.clearTimeout(silenceEndpointTimerRef.current);
      silenceEndpointTimerRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speechSynthesis errors
      }
    }
    setSpeaking(false);
    setVoiceActivity(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  useEffect(() => {
    const active = viewMode === "voice" || liveVoiceChat;
    if (active && !voiceSessionIdRef.current) {
      voiceSessionIdRef.current = `vsession_${Date.now().toString(36)}`;
    } else if (!active && voiceSessionIdRef.current) {
      voiceSessionIdRef.current = null;
    }
  }, [liveVoiceChat, viewMode]);

  useEffect(() => {
    if (!open) {
      manualStopRef.current = true;
      setLiveVoiceChat(false);
      voiceSessionIdRef.current = null;
      stop();
      stopSpeech();
    }
  }, [open, stop, stopSpeech]);

  const scheduleContinuousListen = useCallback(() => {
    if (continuousRestartTimerRef.current !== null) {
      window.clearTimeout(continuousRestartTimerRef.current);
      continuousRestartTimerRef.current = null;
    }
    if (silenceEndpointTimerRef.current !== null) {
      window.clearTimeout(silenceEndpointTimerRef.current);
      silenceEndpointTimerRef.current = null;
    }
    if (
      !continuousVoiceRef.current ||
      manualStopRef.current ||
      (viewModeRef.current !== "voice" && !liveVoiceChatRef.current) ||
      !openRef.current
    ) {
      return;
    }
    continuousRestartTimerRef.current = window.setTimeout(() => {
      continuousRestartTimerRef.current = null;
      if (
        continuousVoiceRef.current &&
        !manualStopRef.current &&
        (viewModeRef.current === "voice" || liveVoiceChatRef.current) &&
        openRef.current &&
        !listeningRef.current &&
        !speakingRef.current &&
        !isLoadingRef.current &&
        !isPlayingQueueRef.current
      ) {
        startVoiceMicRef.current();
      }
    }, 220);
  }, []);

  const playNextSpeechChunk = useCallback(async (seq: number) => {
    if (isPlayingQueueRef.current || seq !== speechSeqRef.current) return;
    const nextItem = speechQueueRef.current.shift();
    if (!nextItem) {
      lastSpokenEndedAtRef.current = Date.now();
      setSpeaking(false);
      setVoiceActivity(null);
      if (!isLoadingRef.current) {
        scheduleContinuousListen();
      }
      return;
    }

    lastSpokenTextRef.current = `${lastSpokenTextRef.current} ${nextItem.text}`.slice(-600);
    isPlayingQueueRef.current = true;
    setVoiceActivity("Speaking…");

    try {
      const blob = await nextItem.promise;
      if (seq !== speechSeqRef.current) {
        isPlayingQueueRef.current = false;
        return;
      }
      if (!blob) {
        if (
          typeof window !== "undefined" &&
          "speechSynthesis" in window &&
          typeof SpeechSynthesisUtterance !== "undefined"
        ) {
          const isDevanagari = /[\u0900-\u097F]/.test(nextItem.text);
          const targetLang = isDevanagari ? "hi-IN" : "en-IN";
          const voices = window.speechSynthesis.getVoices();
          const matchedVoice =
            voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ??
            voices.find((v) =>
              v.lang.toLowerCase().startsWith(isDevanagari ? "hi" : "en"),
            );
          if (matchedVoice || voices.length > 0) {
            await new Promise<void>((resolve) => {
              const utter = new SpeechSynthesisUtterance(nextItem.text);
              utter.lang = targetLang;
              if (matchedVoice) utter.voice = matchedVoice;
              utter.onstart = () => {
                if (seq === speechSeqRef.current) {
                  setSpeaking(true);
                  setVoiceActivity("Speaking (Browser Fallback)…");
                }
              };
              utter.onend = () => resolve();
              utter.onerror = () => resolve();
              window.speechSynthesis.speak(utter);
            });
            isPlayingQueueRef.current = false;
            if (seq === speechSeqRef.current) {
              void playNextSpeechChunk(seq);
            }
            return;
          }
        }
        isPlayingQueueRef.current = false;
        if (speechQueueRef.current.length === 0) {
          setSpeaking(false);
          setVoiceActivity("Voice audio unavailable — text mode");
        } else {
          void playNextSpeechChunk(seq);
        }
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      audioUrlRef.current = objectUrl;
      const audio = new Audio(objectUrl);
      audioRef.current = audio;

      audio.onplay = () => {
        if (seq === speechSeqRef.current) {
          setSpeaking(true);
          setVoiceActivity("Speaking…");
          if (activeTurnIdRef.current) {
            const turnId = activeTurnIdRef.current;
            const existing = latencyRecorderRef.current.getTurn(turnId);
            if (!existing || existing.speechEndToFirstAudioMs === null) {
              latencyRecorderRef.current.mark(turnId, {
                firstPlaybackAt: performance.now(),
              });
              const updated = latencyRecorderRef.current.getTurn(turnId);
              if (updated?.speechEndToFirstAudioMs !== null && updated?.speechEndToFirstAudioMs !== undefined) {
                setLastTurnFirstAudioMs(updated.speechEndToFirstAudioMs);
              }
            }
          }
        }
      };
      audio.onended = () => {
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
        audioRef.current = null;
        isPlayingQueueRef.current = false;
        if (seq === speechSeqRef.current) {
          void playNextSpeechChunk(seq);
        }
      };
      audio.onerror = () => {
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
        audioRef.current = null;
        isPlayingQueueRef.current = false;
        if (seq === speechSeqRef.current) {
          void playNextSpeechChunk(seq);
        }
      };

      await audio.play();
    } catch (err) {
      isPlayingQueueRef.current = false;
      if (seq !== speechSeqRef.current) return;
      if (err instanceof Error && err.name === "NotAllowedError") {
        stopSpeech();
        setVoiceActivity("Tap Replay to hear response");
        return;
      }
      void playNextSpeechChunk(seq);
    }
  }, [scheduleContinuousListen, stopSpeech]);

  const enqueueSpeechChunk = useCallback(
    (rawChunk: string, opts?: { reset?: boolean }) => {
      if (voiceMuted || !voiceRepliesEnabled) {
        if (!isLoadingRef.current) scheduleContinuousListen();
        return;
      }
      const clean = cleanTextForBrowserSpeech(rawChunk);
      if (!clean) return;

      if (opts?.reset) {
        stopSpeech();
      }
      const seq = speechSeqRef.current;
      if (!ttsAbortRef.current) {
        ttsAbortRef.current = new AbortController();
      }
      const signal = ttsAbortRef.current.signal;
      if (!isPlayingQueueRef.current && speechQueueRef.current.length === 0) {
        setVoiceActivity("Generating natural voice…");
      }

      const turnId = activeTurnIdRef.current;
      if (turnId) {
        const current = latencyRecorderRef.current.getTurn(turnId);
        if (!current || current.ttsGenerationMs === null) {
          latencyRecorderRef.current.mark(turnId, {
            firstTtsRequestAt: performance.now(),
          });
        }
      }

      const promise = serverTtsUnavailableRef.current
        ? Promise.resolve(null)
        : fetch("/api/voice/synthesize", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: clean,
              voice: SINGLE_TTS_VOICE,
              rate: "+0%",
            }),
            signal,
          })
            .then((res) => {
              if (res.status === 503) {
                serverTtsUnavailableRef.current = true;
                return null;
              }
              if (!res.ok) return null;
              if (turnId) {
                latencyRecorderRef.current.mark(turnId, {
                  firstAudioBytesAt: performance.now(),
                });
              }
              return res.blob();
            })
            .catch(() => null);

      speechQueueRef.current.push({ text: clean, promise });
      if (!isPlayingQueueRef.current) {
        void playNextSpeechChunk(seq);
      }
    },
    [playNextSpeechChunk, scheduleContinuousListen, stopSpeech, voiceMuted, voiceRepliesEnabled],
  );

  const speakReply = useCallback(
    async (rawText: string, opts?: { force?: boolean }) => {
      if (!opts?.force && (voiceMuted || !voiceRepliesEnabled)) {
        scheduleContinuousListen();
        return;
      }
      if (typeof window === "undefined") return;
      const clean = cleanTextForBrowserSpeech(rawText);
      if (!clean) return;

      stopSpeech();
      const seq = speechSeqRef.current;
      setLastSpokenText(clean);

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setVoiceActivity("Generating natural voice…");

      const promise = serverTtsUnavailableRef.current
        ? Promise.resolve(null)
        : fetch("/api/voice/synthesize", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: clean,
              voice: SINGLE_TTS_VOICE,
              rate: "+0%",
            }),
            signal: controller.signal,
          })
            .then((res) => {
              if (res.status === 503) {
                serverTtsUnavailableRef.current = true;
                return null;
              }
              return res.ok ? res.blob() : null;
            })
            .catch((err) => {
              if (err instanceof Error && err.name === "AbortError") return null;
              return null;
            });

      speechQueueRef.current.push({ text: clean, promise });
      await playNextSpeechChunk(seq);
    },
    [
      playNextSpeechChunk,
      scheduleContinuousListen,
      stopSpeech,
      voiceMuted,
      voiceRepliesEnabled,
    ],
  );

  useEffect(() => {
    const newEntries: TraceEntry[] = [];
    let refreshCart = false;
    let refreshOrders = false;

    const voiceActive = viewMode === "voice" || liveVoiceChat;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.content.trim().length > 0);

    if (latestAssistant && voiceActive) {
      if (streamedMsgIdRef.current !== latestAssistant.id) {
        streamedMsgIdRef.current = latestAssistant.id;
        streamedOffsetRef.current = 0;
        if (isLoading) {
          stopSpeech();
        }
        if (activeTurnIdRef.current) {
          latencyRecorderRef.current.mark(activeTurnIdRef.current, {
            firstTokenAt: performance.now(),
          });
        }
      }

      const full = latestAssistant.content;
      if (isLoading) {
        const { sentences, nextOffset } = extractCompletedSentences(
          full,
          streamedOffsetRef.current,
          12,
        );
        if (sentences.length > 0) {
          streamedOffsetRef.current = nextOffset;
          if (activeTurnIdRef.current) {
            latencyRecorderRef.current.mark(activeTurnIdRef.current, {
              firstSentenceAt: performance.now(),
            });
          }
          for (const sentence of sentences) {
            enqueueSpeechChunk(sentence);
          }
        }
      } else {
        const remaining = full.slice(streamedOffsetRef.current);
        if (activeTurnIdRef.current) {
          latencyRecorderRef.current.mark(activeTurnIdRef.current, {
            completedAt: performance.now(),
          });
        }
        if (remaining.trim()) {
          streamedOffsetRef.current = full.length;
          if (lastSpokenRef.current !== full) {
            lastSpokenRef.current = full;
            setLastSpokenText(cleanTextForBrowserSpeech(full));
            setCaption(full.slice(0, 140));
            enqueueSpeechChunk(remaining);
          }
        } else if (lastSpokenRef.current !== full) {
          lastSpokenRef.current = full;
          setLastSpokenText(cleanTextForBrowserSpeech(full));
          setCaption(full.slice(0, 140));
        }
      }
    }

    for (const msg of messages) {
      for (const inv of msg.toolInvocations ?? []) {
        if (inv.state === "call" && voiceActive && isLoading) {
          if (inv.toolName.includes("analytics")) {
            setVoiceActivity("Checking analytics…");
          } else if (inv.toolName.includes("order")) {
            setVoiceActivity("Checking order…");
          } else if (inv.toolName.includes("search") || inv.toolName.includes("menu")) {
            setVoiceActivity("Searching kitchens…");
          }
          if (activeTurnIdRef.current) {
            latencyRecorderRef.current.mark(activeTurnIdRef.current, {
              toolStartAt: performance.now(),
            });
          }
        }
        if (inv.state !== "result") continue;
        if (activeTurnIdRef.current) {
          latencyRecorderRef.current.mark(activeTurnIdRef.current, {
            toolEndAt: performance.now(),
          });
        }
        if (seenInvocationsRef.current.has(inv.toolCallId)) continue;
        seenInvocationsRef.current.add(inv.toolCallId);

        const res = (inv.result ?? {}) as Record<string, unknown>;
        const blocked = res.blocked === true || res.ok === false;
        if (
          (inv.toolName === "add_to_cart" ||
            inv.toolName === "manage_grocery_cart") &&
          !blocked
        ) {
          refreshCart = true;
        }
        if (inv.toolName === "view_cart") refreshCart = true;
        if (inv.toolName === "preview_order" && !blocked) {
          refreshCart = true;
          if (pathname === "/") {
            window.dispatchEvent(new CustomEvent("twiggy:open-cart"));
          } else {
            router.push("/?openCart=1");
          }
        }
        if (
          (inv.toolName === "place_order" ||
            inv.toolName === "place_grocery_order") &&
          !blocked
        ) {
          refreshCart = true;
          refreshOrders = true;
        }
        if (inv.toolName === "cancel_order" && !blocked) refreshOrders = true;

        if (res.confirmationRequired) {
          setVoiceActivity("Waiting for your confirmation…");
        }

        const uiAction = res.uiAction as VoiceUiAction | undefined;
        if (uiAction && !blocked) {
          if (uiAction.type === "NAVIGATE") {
            setVoiceActivity(`Opening ${uiAction.label}…`);
            router.push(uiAction.route);
          } else if (uiAction.type === "SWITCH_PARTNER_TAB") {
            setVoiceActivity(`Opening ${uiAction.label}…`);
            if (!pathname.startsWith("/partner")) {
              router.push("/partner");
            }
            dispatchVoiceUiAction(uiAction);
          } else if (uiAction.type === "ANALYTICS_CONTROL") {
            setVoiceActivity("Updating Analytics view…");
            if (!pathname.startsWith("/partner")) {
              router.push("/partner");
            }
            dispatchVoiceUiAction(uiAction);
          } else if (uiAction.type === "OPEN_CART") {
            setVoiceActivity("Opening Cart…");
            window.dispatchEvent(new CustomEvent("twiggy:open-cart"));
          } else {
            dispatchVoiceUiAction(uiAction);
          }
        }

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

    if (newEntries.length > 0) onTracesEmitted?.(newEntries);
    if (refreshCart) void onCartChanged();
    if (refreshOrders) void onOrdersChanged();
  }, [
    enqueueSpeechChunk,
    isLoading,
    liveVoiceChat,
    messages,
    onCartChanged,
    onOrdersChanged,
    onTracesEmitted,
    stopSpeech,
    viewMode,
  ]);

  const startVoiceMic = useCallback(() => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setCaption("Speech service unavailable — tap a quick voice prompt below.");
      return;
    }
    if (listeningRef.current) return;

    manualStopRef.current = false;
    // Barge-in: abort any active generation or playback immediately when user starts speaking
    if (isLoadingRef.current) {
      stop();
    }
    stopSpeech();

    const turnId = `turn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    activeTurnIdRef.current = turnId;
    latencyRecorderRef.current.startTurn(turnId, {
      speechStartAt: performance.now(),
    });

    const rec = new Ctor();
    let gotTranscript = false;
    let consumedFinalCount = 0;
    let latestInterim = "";
    rec.continuous = false;
    rec.lang =
      effectiveLang === "hi"
        ? "hi-IN"
        : effectiveLang === "hinglish"
          ? "en-IN"
          : "en-US";
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    const submitVoiceOnce = (rawCandidate: string, minConfidence: number | null) => {
      if (gotTranscript) return;
      const cleaned = dedupeRepeatedTranscriptPhrases(rawCandidate);
      if (cleaned.length < 2) return;
      if (
        shouldSuppressVoiceEcho(
          cleaned,
          lastSpokenTextRef.current,
          speakingRef.current || isPlayingQueueRef.current,
          lastSpokenEndedAtRef.current,
          Date.now(),
        )
      ) {
        setCaption("Ignored echo from Genie speaker output.");
        return;
      }
      if (!voiceSubmitGuardRef.current.shouldSubmit(cleaned, Date.now())) {
        return;
      }
      gotTranscript = true;
      if (silenceEndpointTimerRef.current !== null) {
        window.clearTimeout(silenceEndpointTimerRef.current);
        silenceEndpointTimerRef.current = null;
      }
      // Low-confidence transcripts go to the editable composer instead of auto-executing consequential actions
      if (minConfidence !== null && minConfidence < 0.62) {
        setCaption(`Low confidence — please review: "${cleaned}"`);
        handleInputChange({
          target: { value: cleaned },
        } as unknown as React.ChangeEvent<HTMLInputElement>);
        return;
      }
      const now = performance.now();
      latencyRecorderRef.current.mark(turnId, {
        speechEndAt: now,
        finalTranscriptAt: now,
        aiRequestStartAt: now,
      });
      setCaption(`"${cleaned}"`);
      void append({ role: "user", content: cleaned });
    };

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
    rec.onend = () => {
      if (silenceEndpointTimerRef.current !== null) {
        window.clearTimeout(silenceEndpointTimerRef.current);
        silenceEndpointTimerRef.current = null;
      }
      setListening(false);
      if (!gotTranscript && latestInterim.trim().length >= 2) {
        submitVoiceOnce(latestInterim, null);
        return;
      }
      if (
        !gotTranscript &&
        continuousVoiceRef.current &&
        !manualStopRef.current &&
        (viewModeRef.current === "voice" || liveVoiceChatRef.current) &&
        openRef.current &&
        !isLoadingRef.current &&
        !speakingRef.current &&
        !isPlayingQueueRef.current
      ) {
        scheduleContinuousListen();
      }
    };
    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "network") {
        manualStopRef.current = true;
        setCaption(
          "Live mic blocked in this embedded browser — open in Chrome or tap a chip below.",
        );
      } else if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        manualStopRef.current = true;
        setCaption("Allow microphone access or tap a chip below.");
      } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setCaption(`Mic error: ${ev.error}`);
      }
    };
    rec.onresult = (ev) => {
      if (gotTranscript) return;
      const parsed = extractCleanRecognitionTranscripts(
        ev.results,
        consumedFinalCount,
      );
      consumedFinalCount = parsed.newFinalCount;
      if (parsed.interim) {
        latestInterim = parsed.interim;
        setCaption(`"${latestInterim}…"`);
        if (silenceEndpointTimerRef.current !== null) {
          window.clearTimeout(silenceEndpointTimerRef.current);
        }
        // Fast 750ms silence endpointing for responsive turn-taking
        if (latestInterim.split(/\s+/).length >= 2) {
          silenceEndpointTimerRef.current = window.setTimeout(() => {
            silenceEndpointTimerRef.current = null;
            if (!gotTranscript && listeningRef.current) {
              try {
                rec.stop();
              } catch {
                // Ignore if already stopped
              }
            }
          }, 750);
        }
      }
      if (parsed.finalText) {
        try {
          rec.stop();
        } catch {
          // Ignore if already stopped
        }
        submitVoiceOnce(parsed.finalText, parsed.minConfidence);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  }, [append, effectiveLang, handleInputChange, scheduleContinuousListen, stop, stopSpeech]);

  useEffect(() => {
    startVoiceMicRef.current = startVoiceMic;
  }, [startVoiceMic]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  const toggleVoiceMic = () => {
    if (listening && recognitionRef.current) {
      manualStopRef.current = true;
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    startVoiceMic();
  };

  const qtyByDishId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.dishId, (map.get(item.dishId) ?? 0) + item.quantity);
    }
    return map;
  }, [cart]);

  const renderChatQtyControl = (
    dishId: string,
    opts?: {
      disabled?: boolean;
      blockedLabel?: string;
      fullWidth?: boolean;
      addLabel?: string;
      variant?: "solid" | "outline";
    },
  ) => {
    const qty = qtyByDishId.get(dishId) ?? 0;
    if (opts?.disabled) {
      return (
        <button
          type="button"
          disabled
          className={`shrink-0 rounded-lg bg-[#E7E5E4] px-2.5 py-1 text-[10px] font-bold text-[#78716C] ${
            opts.fullWidth ? "mt-2 w-full" : ""
          }`}
        >
          {opts.blockedLabel ?? "Blocked"}
        </button>
      );
    }
    if (qty > 0) {
      return (
        <div
          className={`inline-flex shrink-0 items-center justify-between gap-1.5 rounded-xl border border-[#15803D] bg-white px-1.5 py-1 font-mono text-[11px] font-bold text-[#15803D] shadow-xs ${
            opts?.fullWidth ? "mt-2 w-full" : ""
          }`}
        >
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() =>
              onSetDishQty
                ? void onSetDishQty(dishId, qty - 1)
                : void onAddToCart(dishId)
            }
            className="flex h-5 w-5 items-center justify-center rounded-lg transition hover:bg-[#DCFCE7] active:scale-90"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[1.5ch] text-center tabular-nums">{qty}</span>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() =>
              onSetDishQty
                ? void onSetDishQty(dishId, qty + 1)
                : void onAddToCart(dishId)
            }
            className="flex h-5 w-5 items-center justify-center rounded-lg transition hover:bg-[#DCFCE7] active:scale-90"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      );
    }
    const isSolid = opts?.variant === "solid";
    return (
      <button
        type="button"
        data-testid="chat-add-btn"
        data-dish-id={dishId}
        disabled={busyDishId === dishId}
        onClick={() => void onAddToCart(dishId)}
        className={`shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 disabled:opacity-60 ${
          opts?.fullWidth ? "mt-2 w-full" : ""
        } ${
          isSolid
            ? "bg-[#EA580C] text-white hover:bg-[#C2410C]"
            : "border border-[#EA580C]/50 bg-white text-[#EA580C] hover:bg-[#EA580C] hover:text-white"
        }`}
      >
        <span className="inline-flex items-center justify-center gap-0.5">
          <Plus className="h-3 w-3" /> {opts?.addLabel ?? "ADD"}
        </span>
      </button>
    );
  };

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
            className="fixed inset-x-2 bottom-[96px] z-50 flex h-[min(580px,calc(100dvh-116px))] max-h-[calc(100dvh-116px)] flex-col overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[#FFFDF9] shadow-[0_24px_60px_-16px_rgba(28,25,23,0.22)] sm:inset-x-auto sm:bottom-[104px] sm:right-6 sm:w-[410px]"
          >
            {/* Header — Warm Paper + Floating Blue Genie */}
            <header className="shrink-0 border-b border-[var(--border-hairline)] bg-[#FAF8F5] px-4 pt-3.5 pb-3">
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
                      {isPartnerRoute ? "Twiggy Partner AI" : "Twiggy Genie"}
                    </h2>
                    <p className="text-[11px] text-[#78716C]">
                      {isPartnerRoute
                        ? "Kitchen Intelligence · Revenue, Peak & Orders"
                        : "Ask for anything. Delivered in minutes."}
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

              {/* 3 Iconic Mode Pills */}
              {isPartnerRoute ? (
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPartnerPillar("revenue");
                        setViewMode("chat");
                      }}
                      className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                        partnerPillar === "revenue"
                          ? "bg-[#EA580C] text-white shadow-sm"
                          : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                      }`}
                    >
                      <TrendingUp className="h-3 w-3" /> Revenue &amp; Peak
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPartnerPillar("orders");
                        setViewMode("chat");
                      }}
                      className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                        partnerPillar === "orders"
                          ? "bg-[#EA580C] text-white shadow-sm"
                          : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                      }`}
                    >
                      <ShoppingBag className="h-3 w-3" /> Orders &amp; Prep
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPartnerPillar("menu");
                        setViewMode("chat");
                      }}
                      className={`flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                        partnerPillar === "menu"
                          ? "bg-[#EA580C] text-white shadow-sm"
                          : "border border-[var(--border-hairline)] bg-white text-[#1C1917] hover:border-[#EA580C]/40"
                      }`}
                    >
                      <ChefHat className="h-3 w-3" /> Menu &amp; Reviews
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(partnerPillar === "revenue"
                      ? [
                          { label: "Last 5d peak time", prompt: "Last 5 days order peak time?" },
                          { label: "Last 5d revenue", prompt: "My last 5 days revenue breakdown" },
                          { label: "Today vs 7D", prompt: "Compare today's sales vs last 7 days" },
                        ]
                      : partnerPillar === "orders"
                        ? [
                            { label: "Pending orders", prompt: "Show my pending and active kitchen orders" },
                            { label: "Prep & cancels", prompt: "What is my average prep time and cancellation rate?" },
                          ]
                        : [
                            { label: "Top dishes", prompt: "Which dishes are top-selling in the last 30 days?" },
                            { label: "Review sentiment", prompt: "Summarize recent customer reviews and rating sentiment" },
                          ]
                    ).map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={isLoading}
                        onClick={() => {
                          setViewMode("chat");
                          void append({ role: "user", content: chip.prompt });
                        }}
                        className="rounded-full border border-[#EA580C]/25 bg-[#FFF7ED] px-2.5 py-1 text-[10px] font-semibold text-[#9A3412] hover:bg-[#FFEDD5] disabled:opacity-50"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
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
              )}
            </header>

            {viewMode === "voice" ? (
              /* VOICE CHAT SCREEN (Full App Voice Control Agent) */
              <div className="flex min-h-0 flex-1 flex-col bg-[#FAF8F5]">
                <div className="flex min-h-0 flex-1 flex-col items-center justify-evenly gap-1.5 overflow-y-auto px-4 py-2.5 text-center">
                <div className="w-full space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-[#EA580C]/25 bg-[#FFF7ED] px-2.5 py-0.5 text-[10px] font-bold text-[#9A3412]">
                      {listening
                        ? "Listening…"
                        : isLoading
                          ? "Processing…"
                          : speaking
                            ? "Speaking…"
                            : voiceActivity
                              ? voiceActivity
                              : "Ready"}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceRepliesEnabled((v) => {
                            const next = !v;
                            if (!next) stopSpeech();
                            return next;
                          });
                        }}
                        aria-label={voiceRepliesEnabled ? "Disable voice replies" : "Enable voice replies"}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border transition ${
                          voiceRepliesEnabled
                            ? "border-emerald-600/30 bg-emerald-50 text-emerald-700"
                            : "border-[var(--border-hairline)] bg-white text-[#57534E]"
                        }`}
                      >
                        {voiceRepliesEnabled ? "Voice ON" : "Voice OFF"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !continuousVoice;
                          setContinuousVoice(next);
                          if (next) {
                            manualStopRef.current = false;
                            if (!listening && !speaking && !isLoading) {
                              startVoiceMic();
                            }
                          } else {
                            manualStopRef.current = true;
                            if (recognitionRef.current && listening) {
                              recognitionRef.current.stop();
                              setListening(false);
                            }
                          }
                        }}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border transition ${
                          continuousVoice
                            ? "border-[#EA580C] bg-[#EA580C] text-white"
                            : "border-[var(--border-hairline)] bg-white text-[#57534E]"
                        }`}
                      >
                        {continuousVoice ? "Continuous ON" : "Push-to-Talk"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceMuted((m) => {
                            const next = !m;
                            if (next) stopSpeech();
                            return next;
                          });
                        }}
                        aria-label={voiceMuted ? "Unmute spoken replies" : "Mute spoken replies"}
                        className="rounded-full border border-[var(--border-hairline)] bg-white p-1.5 text-[#57534E] hover:text-[#1C1917]"
                      >
                        {voiceMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                  <h3 className="font-serif text-xl font-medium text-[#1C1917]">
                    {isPartnerRoute ? "Partner Voice OS" : "Voice Control"}
                  </h3>
                  <p className="text-[11px] font-medium text-[#78716C]">
                    {isPartnerRoute
                      ? "Navigate tabs, inspect analytics & manage orders"
                      : `AI-Powered Ordering · ${LANG_LABELS[langPref]}`}
                  </p>
                </div>

                <div className="-my-2 scale-[0.88]">
                  <VoiceAuraOrb mode={auraMode} onClick={toggleVoiceMic} />
                </div>

                <p className="max-w-xs text-[11px] leading-snug text-[#57534E]">
                  {caption ||
                    (isPartnerRoute
                      ? "Say \"Open analytics\", \"Last 5 days revenue\", or \"Show pending orders\""
                      : effectiveLang === "hinglish"
                        ? "AI is listening… bolo kya khana hai"
                        : effectiveLang === "hi"
                          ? "बोलिए आज क्या मँगवाना है…"
                          : "Tap the orb and speak a command")}
                </p>

                <div className="flex flex-wrap justify-center gap-1.5">
                  {(isPartnerRoute
                    ? [
                        { label: "Open Analytics", text: "Open the Analytics tab and switch to 30d" },
                        { label: "Last 5d peak time", text: "Last 5 days order peak time?" },
                        { label: "Pending orders", text: "Show pending orders" },
                      ]
                    : [
                        { label: "Post-gym veg combo", text: "Gym ke baad high-protein veg combo chahiye ₹350 ke andar" },
                        { label: "Open Grocery", text: "Open Genie Grocery" },
                      ]
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCaption(`"${preset.text}"`);
                        sendPrompt(preset.text);
                      }}
                      className="rounded-full border border-[#F59E0B]/40 bg-white px-3 py-1 text-[10px] font-semibold text-[#1C1917] hover:border-[#EA580C]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                </div>

                <div className="flex shrink-0 items-center justify-center gap-3 border-t border-[var(--border-hairline)] bg-[#FAF8F5] px-4 py-2.5">
                  <button
                    type="button"
                    onClick={toggleVoiceMic}
                    aria-label="Toggle microphone"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EA580C] text-white shadow-lg transition hover:scale-105 hover:bg-[#C2410C] active:scale-95"
                  >
                    <Mic className="h-5 w-5" />
                  </button>
                  {lastSpokenText && (
                    <button
                      type="button"
                      onClick={() => void speakReply(lastSpokenText, { force: true })}
                      aria-label="Replay last response"
                      title="Replay last response"
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[#57534E] hover:border-[#EA580C] hover:text-[#EA580C]"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                  {(listening || speaking || voiceActivity === "Generating natural voice…") && (
                    <button
                      type="button"
                      onClick={() => {
                        manualStopRef.current = true;
                        if (recognitionRef.current && listening) recognitionRef.current.stop();
                        setListening(false);
                        stopSpeech();
                      }}
                      aria-label="Stop voice"
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-[#B91C1C]/30 bg-white text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* CHAT / DISCOVERY SCREEN */
              <>
                <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-[#FFFDF9] p-4">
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
                    const userOrdinal =
                      msg.role === "user"
                        ? messages
                            .slice(0, msgIdx)
                            .filter((m) => m.role === "user").length
                        : -1;
                    const prevUserIdx =
                      msg.role !== "user"
                        ? [...messages.slice(0, msgIdx)]
                            .reverse()
                            .findIndex((m) => m.role === "user")
                        : -1;
                    const prevUserMsgObj =
                      prevUserIdx >= 0
                        ? messages[msgIdx - 1 - prevUserIdx]
                        : undefined;
                    const prevUserMsg = prevUserMsgObj?.content ?? "";
                    const prevUserOrdinal =
                      prevUserIdx >= 0
                        ? messages
                            .slice(0, msgIdx - 1 - prevUserIdx)
                            .filter((m) => m.role === "user").length
                        : -1;
                    const turnAttachment =
                      prevUserOrdinal >= 0
                        ? userAttachments[prevUserOrdinal]
                        : undefined;
                    const myAttachment =
                      userOrdinal >= 0 ? userAttachments[userOrdinal] : undefined;

                    const wantsNutritionChart =
                      msg.role !== "user" && isNutritionQuery(prevUserMsg);

                    // Authoritative, turn-scoped nutrition extraction ONLY from:
                    // 1) `get_dish_nutrition` tool result (`ok: true`, exact dishId)
                    // 2) `generate_recipe` belonging to THIS message
                    // 3) `turnAttachment` photo analysis belonging to THIS message
                    // NEVER falls back to `get_menu[0]`, global `visionData`, or stale `cart.items`!
                    let toolNutritionData: MacroChartData | null = null;
                    let chartRecipe:
                      | {
                          title: string;
                          kcalMin: number;
                          kcalMax: number;
                          proteinGramsMin: number;
                          proteinGramsMax: number;
                        }
                      | undefined;

                    if (msg.toolInvocations) {
                      for (const inv of msg.toolInvocations) {
                        if (inv.state !== "result") continue;
                        const r = (inv.result ?? {}) as Record<string, unknown>;
                        if (
                          inv.toolName === "get_dish_nutrition" &&
                          r.ok === true &&
                          r.nutrition &&
                          typeof r.nutrition === "object"
                        ) {
                          toolNutritionData = nutritionRecordToMacroChartData(
                            r.nutrition as AuthoritativeNutritionRecord,
                            inv.toolCallId,
                          );
                        }
                        if (
                          wantsNutritionChart &&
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

                    const macroData =
                      toolNutritionData ??
                      (wantsNutritionChart
                        ? deriveTurnBoundMacroChart(
                            chartRecipe,
                            turnAttachment?.visionData?.analysis,
                          )
                        : null);

                    return (
                    <div
                      key={msg.id}
                      className={`space-y-2 ${msg.role === "user" ? "flex flex-col items-end" : ""}`}
                    >
                      {(msg.content || myAttachment) && (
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
                            {myAttachment && (
                              <div className="mb-2 flex items-center gap-2">
                                <img
                                  src={myAttachment.previewUrl}
                                  alt="Uploaded food"
                                  className="h-16 w-16 rounded-xl border border-white/30 object-cover shadow-sm"
                                />
                                {myAttachment.visionData?.analysis?.dishName && (
                                  <span className="rounded-lg bg-white/15 px-2 py-1 text-[10px] font-semibold text-white">
                                    📷 {myAttachment.visionData.analysis.dishName}
                                  </span>
                                )}
                              </div>
                            )}
                            {msg.role === "user" ? (
                              msg.content
                            ) : (
                              <FormattedMessage content={msg.content} />
                            )}
                          </div>
                        </div>
                      )}

                      {macroData && msg.content && (
                        <AnimatedMacroChart data={macroData} />
                      )}

                      {/* Inline Recognized Food Card for this turn (chronological, never stuck at bottom) */}
                      {msg.role !== "user" && turnAttachment?.visionData && (
                        <div className="space-y-2 rounded-2xl border border-[#EA580C]/25 bg-white p-3 text-[11px] shadow-xs">
                          <div className="flex items-center gap-1.5">
                            <Camera className="h-3.5 w-3.5 text-[#EA580C]" />
                            <p className="font-bold text-[#1C1917]">
                              {turnAttachment.visionData.analysis.dishName}
                            </p>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                turnAttachment.visionData.analysis.confidence === "high"
                                  ? "bg-[#15803D]/10 text-[#15803D]"
                                  : turnAttachment.visionData.analysis.confidence === "medium"
                                    ? "bg-[#D97706]/10 text-[#92400E]"
                                    : "bg-[#B91C1C]/10 text-[#B91C1C]"
                              }`}
                            >
                              {turnAttachment.visionData.analysis.confidence} conf.
                            </span>
                          </div>
                          {(turnAttachment.visionData.catalogMatch.matchedDishes.length > 0 ||
                            turnAttachment.visionData.catalogMatch.similarDishes.length > 0) && (
                            <div className="space-y-1">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
                                {turnAttachment.visionData.catalogMatch.exactMatchFound
                                  ? "Exact catalogue matches"
                                  : "Similar options nearby"}
                              </p>
                              {(turnAttachment.visionData.catalogMatch.matchedDishes.length > 0
                                ? turnAttachment.visionData.catalogMatch.matchedDishes
                                : turnAttachment.visionData.catalogMatch.similarDishes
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
                                      {renderChatQtyControl(d.dishId, {
                                        disabled: !d.safeForUser,
                                        blockedLabel: "Blocked",
                                        variant: "solid",
                                      })}
                                  </div>
                                ))}
                            </div>
                          )}
                          {turnAttachment.visionData.analysis.isFood && (
                            <button
                              type="button"
                              onClick={() => {
                                void append({
                                  role: "user",
                                  content: `Generate a recipe and ingredient checklist for ${turnAttachment.visionData?.analysis.dishName}`,
                                });
                              }}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#EA580C]/30 bg-[#FFF7ED] px-3 py-1.5 text-[11px] font-semibold text-[#EA580C] hover:bg-[#FFEDD5]"
                            >
                              <ChefHat className="h-3.5 w-3.5" />
                              {turnAttachment.visionData.catalogMatch.exactMatchFound
                                ? "Show home recipe instead"
                                : "Make recipe & checklist"}
                            </button>
                          )}
                        </div>
                      )}

                      {/* 9-Step Order Execution Timeline — ONLY for actual ordering/cart/checkout/tracking actions */}
                      {!isPartnerRoute &&
                        !wantsNutritionChart &&
                        msg.toolInvocations &&
                        msg.toolInvocations.some((inv) =>
                          [
                            "add_to_cart",
                            "preview_order",
                            "place_order",
                            "track_order",
                            "cancel_order",
                          ].includes(inv.toolName),
                        ) && (() => {
                          const invs = msg.toolInvocations ?? [];
                          const byName = (name: string) =>
                            invs.find((i) => i.toolName === name);
                          const getResult = (
                            inv: (typeof invs)[number] | undefined,
                          ): Record<string, unknown> =>
                            inv && inv.state === "result"
                              ? ((inv.result ?? {}) as Record<string, unknown>)
                              : {};
                          const previewInv = byName("preview_order");
                          const previewRes = getResult(previewInv);
                          const placeInv = byName("place_order");
                          const placeRes = getResult(placeInv);
                          const trackInv = byName("track_order");
                          const trackRes = getResult(trackInv);
                          const trackStatus = String(
                            (trackRes.data as Record<string, unknown> | undefined)?.status ??
                              trackRes.status ??
                              "",
                          );
                          const steps: Array<{
                            key: string;
                            label: string;
                            state: "done" | "running" | "blocked" | "pending";
                          }> = [
                            "search_restaurants",
                            "get_menu",
                            "add_to_cart",
                            "view_cart",
                            "preview_order",
                          ].map((toolName, idx) => {
                            const labels = [
                              "1. Search",
                              "2. Menu",
                              "3. Diet/Cart",
                              "4. Cart",
                              "5. Preview",
                            ];
                            const inv = byName(toolName);
                            if (!inv) {
                              return { key: toolName, label: labels[idx], state: "pending" };
                            }
                            if (inv.state !== "result") {
                              return { key: toolName, label: labels[idx], state: "running" };
                            }
                            const res = getResult(inv);
                            return {
                              key: toolName,
                              label: labels[idx],
                              state: res.blocked === true || res.ok === false ? "blocked" : "done",
                            };
                          });
                          steps.push({
                            key: "confirm",
                            label: "6. Confirm",
                            state: placeInv
                              ? "done"
                              : previewInv?.state === "result" && previewRes.ok !== false
                                ? "running"
                                : "pending",
                          });
                          steps.push({
                            key: "place_order",
                            label: "7. Order",
                            state: !placeInv
                              ? "pending"
                              : placeInv.state !== "result"
                                ? "running"
                                : placeRes.ok === false || placeRes.blocked === true
                                  ? "blocked"
                                  : "done",
                          });
                          steps.push({
                            key: "track_order",
                            label: "8. Track",
                            state: !trackInv
                              ? "pending"
                              : trackInv.state !== "result"
                                ? "running"
                                : trackRes.ok === false
                                  ? "blocked"
                                  : "done",
                          });
                          steps.push({
                            key: "delivered",
                            label: "9. Delivered",
                            state: trackStatus === "DELIVERED" ? "done" : "pending",
                          });

                          return (
                            <div
                              data-testid="order-execution-timeline"
                              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-2"
                            >
                              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-[#78716C]">
                                <span>Order Execution Timeline</span>
                                <span>Verified MCP Flow</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {steps.map((step) => (
                                  <span
                                    key={step.key}
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      step.state === "done"
                                        ? "bg-[#15803D]/15 text-[#15803D]"
                                        : step.state === "running"
                                          ? "bg-[#EA580C]/15 text-[#EA580C]"
                                          : step.state === "blocked"
                                            ? "bg-[#B91C1C]/15 text-[#B91C1C]"
                                            : "bg-[#E7E5E4]/60 text-[#78716C]"
                                    }`}
                                  >
                                    {step.label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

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

                            {!blocked &&
                              (inv.toolName === "preview_order" ||
                                inv.toolName === "place_order" ||
                                inv.toolName === "place_grocery_order" ||
                                inv.toolName === "add_to_cart" ||
                                inv.toolName === "manage_grocery_cart") && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (pathname === "/") {
                                        window.dispatchEvent(
                                          new CustomEvent("twiggy:open-cart"),
                                        );
                                      } else {
                                        router.push("/?openCart=1");
                                      }
                                    }}
                                    className="rounded-lg border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[10px] font-bold text-[#1C1917] hover:border-[#EA580C] hover:text-[#EA580C]"
                                  >
                                    Review Cart →
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => router.push("/checkout")}
                                    className="rounded-lg bg-[#EA580C] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#C2410C]"
                                  >
                                    Proceed to Checkout →
                                  </button>
                                </div>
                              )}

                            {/* Rich Inline Dish Cards — hidden on nutrition-only turns so internal get_menu calls never dump unrelated cards */}
                            {inv.toolName === "get_menu" &&
                              !wantsNutritionChart &&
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
                                      const est = estimateDishNutrition(dish);
                                      const withinKcal =
                                        caloriesRemaining &&
                                        est.maxKcal <= Number(caloriesRemaining);
                                      return (
                                        <div
                                          key={dish.id}
                                          data-testid="menu-dish-card"
                                          data-dish-id={dish.id}
                                          data-restaurant-id={dish.restaurantId ?? ""}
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
                                          {renderChatQtyControl(dish.id, {
                                            variant: "outline",
                                          })}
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
                                    restaurantId?: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    etaMinutes: number;
                                    rating: number;
                                    allergens?: string[];
                                    nutrition?: AuthoritativeNutritionRecord;
                                    estimate: {
                                      kcalMin: number;
                                      kcalMax: number;
                                      proteinGramsMin: number;
                                      proteinGramsMax: number;
                                      carbsGramsMin?: number;
                                      carbsGramsMax?: number;
                                      fatGramsMin?: number;
                                      fatGramsMax?: number;
                                      fiberGramsMin?: number | null;
                                      fiberGramsMax?: number | null;
                                      servingSize?: string;
                                    };
                                  };
                                  dishB: {
                                    dishId: string;
                                    restaurantId?: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    etaMinutes: number;
                                    rating: number;
                                    allergens?: string[];
                                    nutrition?: AuthoritativeNutritionRecord;
                                    estimate: {
                                      kcalMin: number;
                                      kcalMax: number;
                                      proteinGramsMin: number;
                                      proteinGramsMax: number;
                                      carbsGramsMin?: number;
                                      carbsGramsMax?: number;
                                      fatGramsMin?: number;
                                      fatGramsMax?: number;
                                      fiberGramsMin?: number | null;
                                      fiberGramsMax?: number | null;
                                      servingSize?: string;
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
                                  <div
                                    data-testid="compare-dishes-card"
                                    data-tool-call-id={inv.toolCallId}
                                    className="space-y-2 rounded-2xl border border-[#EA580C]/20 bg-[#FFFBF7] p-3 text-[11px]"
                                  >
                                    <p className="font-bold text-[#1C1917]">
                                      Side-by-Side Dish Comparison
                                    </p>
                                    <div className="grid grid-cols-2 gap-2">
                                      {[cmp.dishA, cmp.dishB].map((d) => {
                                        const n = d.nutrition ?? d.estimate;
                                        return (
                                        <div
                                          key={d.dishId}
                                          data-testid="compare-dish-item"
                                          data-dish-id={d.dishId}
                                          data-restaurant-id={d.restaurantId ?? ""}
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
                                              ~{n.kcalMin}–{n.kcalMax} kcal · P {n.proteinGramsMin}–{n.proteinGramsMax}g
                                              {typeof n.carbsGramsMin === "number" ? ` · C ${n.carbsGramsMin}–${n.carbsGramsMax}g` : ""}
                                              {typeof n.fatGramsMin === "number" ? ` · F ${n.fatGramsMin}–${n.fatGramsMax}g` : ""}
                                            </p>
                                            {d.nutrition?.servingSize && (
                                              <p className="mt-0.5 text-[9px] text-[#78716C]">
                                                {d.nutrition.servingSize}
                                              </p>
                                            )}
                                          </div>
                                          {renderChatQtyControl(d.dishId, {
                                            fullWidth: true,
                                            variant: "outline",
                                          })}
                                        </div>
                                        );
                                      })}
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
                                  totalEstimatedProteinMin?: number;
                                  totalEstimatedProteinMax?: number;
                                  totalEstimatedKcalMin?: number;
                                  totalEstimatedKcalMax?: number;
                                  disclaimer: string;
                                  slots: Array<{
                                    slot: string;
                                    timeLabel: string;
                                    dishId: string;
                                    name: string;
                                    restaurantName: string;
                                    price: number;
                                    kcalLabel: string;
                                    proteinLabel?: string;
                                  }>;
                                };
                                return (
                                  <div className="space-y-2 rounded-2xl border border-[#15803D]/25 bg-[#F0FDF4]/60 p-3 text-[11px]">
                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                      <p className="font-bold text-[#1C1917]">
                                        1-Day Smart Fuel Plan ({mp.city})
                                      </p>
                                      <div className="flex items-center gap-1.5">
                                        {mp.totalEstimatedProteinMin !== undefined && (
                                          <span className="rounded-full bg-[#EA580C]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#9A3412]">
                                            ~{mp.totalEstimatedProteinMin}–{mp.totalEstimatedProteinMax}g protein
                                          </span>
                                        )}
                                        <span className="rounded-full bg-[#15803D]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#15803D]">
                                          ₹{mp.totalEstimatedInr} / ₹{mp.dailyBudgetInr}
                                        </span>
                                      </div>
                                    </div>
                                    {mp.totalEstimatedKcalMin !== undefined && (
                                      <p className="text-[10px] text-[#57534E]">
                                        Day Total: ~{mp.totalEstimatedKcalMin}–{mp.totalEstimatedKcalMax} kcal est.
                                      </p>
                                    )}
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
                                              {s.proteinLabel ? ` · ${s.proteinLabel}` : ""}
                                            </p>
                                          </div>
                                          {renderChatQtyControl(s.dishId, {
                                            variant: "solid",
                                          })}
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

                  {isLoading && (
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white">
                        <Sparkles className="h-3 w-3" />
                      </span>
                      <div className="inline-flex items-center gap-1 rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#EA580C] [animation-delay:-0.2s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#EA580C] [animation-delay:-0.1s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#EA580C]" />
                      </div>
                    </div>
                  )}

                  {visionError && (
                    <p className="rounded-xl bg-[#B91C1C]/10 px-3 py-2 text-xs text-[#B91C1C]">
                      {visionError}
                    </p>
                  )}

                  {error && (() => {
                    const lastMsg = messages[messages.length - 1];
                    const orderSucceeded = lastMsg?.toolInvocations?.some(
                      (inv) =>
                        inv.state === "result" &&
                        (inv.toolName === "place_order" ||
                          inv.toolName === "place_grocery_order") &&
                        (inv.result as { ok?: boolean } | undefined)?.ok === true,
                    );
                    if (orderSucceeded) {
                      return (
                        <div className="space-y-2 rounded-2xl border border-[#15803D]/30 bg-[#F0FDF4] p-3 text-xs text-[#15803D]">
                          <p className="font-bold">
                            ✅ Order placed &amp; confirmed!
                          </p>
                          <p className="text-[11px] text-[#166534]">
                            Your order is saved and being prepared by the kitchen.
                          </p>
                          <button
                            type="button"
                            onClick={() => router.push("/checkout?track=1")}
                            className="rounded-xl bg-[#15803D] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#166534]"
                          >
                            ✨ Track Rider on Live Map →
                          </button>
                        </div>
                      );
                    }
                    const rawErr = (error.message ?? "").trim();
                    const isOpaqueErr =
                      !rawErr ||
                      rawErr.startsWith("{") ||
                      rawErr.startsWith("<") ||
                      rawErr.length > 220;
                    const friendlyErr = isOpaqueErr
                      ? "I ran into a temporary connection issue generating a reply. Please check your cart or orders before retrying."
                      : rawErr;
                    return (
                      <div
                        role="alert"
                        className="flex items-start justify-between gap-2 rounded-xl border border-[#B91C1C]/20 bg-[#B91C1C]/10 px-3 py-2 text-xs text-[#B91C1C]"
                      >
                        <span>{friendlyErr}</span>
                        <button
                          type="button"
                          onClick={() => void reload()}
                          className="shrink-0 rounded-lg border border-[#B91C1C]/30 bg-white px-2 py-0.5 text-[10px] font-bold text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          Retry
                        </button>
                      </div>
                    );
                  })()}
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

                  {/* Live Hands-Free Voice Bar inside Chat View */}
                  {(liveVoiceChat || listening || speaking || voiceActivity) && (
                    <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[#EA580C]/25 bg-[#FFF7ED] px-3 py-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            listening
                              ? "animate-pulse bg-[#EA580C]"
                              : speaking
                                ? "animate-pulse bg-emerald-600"
                                : "bg-amber-500"
                          }`}
                        />
                        <span className="truncate text-[11px] font-semibold text-[#9A3412]">
                          {listening
                            ? caption && caption.startsWith("\"")
                              ? caption
                              : "Listening… speak naturally"
                            : isLoading
                              ? "Thinking…"
                              : speaking
                                ? "Speaking…"
                                : voiceActivity ?? "Continuous voice ready"}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {lastTurnFirstAudioMs !== null && (
                          <span
                            title="Speech-end to first audio latency"
                            className="rounded-full bg-white px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#78716C]"
                          >
                            {lastTurnFirstAudioMs}ms
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceMuted((m) => {
                              const next = !m;
                              if (next) stopSpeech();
                              return next;
                            });
                          }}
                          aria-label={voiceMuted ? "Unmute spoken replies" : "Mute spoken replies"}
                          className="rounded-full bg-white p-1 text-[#57534E] hover:text-[#1C1917]"
                        >
                          {voiceMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        </button>
                        {lastSpokenText && (
                          <button
                            type="button"
                            onClick={() => void speakReply(lastSpokenText, { force: true })}
                            aria-label="Replay last response"
                            className="rounded-full bg-white p-1 text-[#57534E] hover:text-[#EA580C]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            manualStopRef.current = true;
                            setLiveVoiceChat(false);
                            setContinuousVoice(false);
                            if (recognitionRef.current && listening) recognitionRef.current.stop();
                            setListening(false);
                            stop();
                            stopSpeech();
                          }}
                          aria-label="Stop live voice"
                          className="rounded-full bg-white p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Square className="h-3.5 w-3.5 fill-current" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Staged Photo Preview Bar (ChatGPT / Instagram style before sending) */}
                  {pendingAttachment && (
                    <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[#EA580C]/25 bg-[#FFF7ED] p-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={pendingAttachment.previewUrl}
                          alt="Attached food preview"
                          className="h-12 w-12 shrink-0 rounded-xl border border-white object-cover shadow-xs"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-bold text-[#1C1917]">
                            {visionBusy
                              ? "Identifying photo…"
                              : visionData?.analysis?.dishName
                                ? `📷 ${visionData.analysis.dishName}`
                                : pendingAttachment.fileName}
                          </p>
                          <p className="text-[10px] text-[#78716C]">
                            {visionBusy
                              ? "Wait a moment or type your question…"
                              : "Ready! Type your question and send."}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingAttachment(null);
                          setVisionData(null);
                        }}
                        aria-label="Remove attached photo"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[#78716C] hover:text-[#1C1917]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = input.trim();
                      if (isLoading || visionBusy) return;
                      if (!trimmed && !pendingAttachment) return;

                      if (pendingAttachment) {
                        const nextOrdinal = messages.filter(
                          (m) => m.role === "user",
                        ).length;
                        setUserAttachments((prev) => ({
                          ...prev,
                          [nextOrdinal]: {
                            previewUrl: pendingAttachment.previewUrl,
                            visionData,
                          },
                        }));
                        const promptText =
                          trimmed ||
                          (visionData?.analysis?.dishName
                            ? `What is the nutritional value and details of this ${visionData.analysis.dishName}?`
                            : "What dish is in this photo?");
                        setPendingAttachment(null);
                        handleInputChange({
                          target: { value: "" },
                        } as React.ChangeEvent<HTMLInputElement>);
                        void append({ role: "user", content: promptText });
                        return;
                      }

                      handleSubmit(e);
                    }}
                    className="relative flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white py-1.5 pl-2 pr-1.5 shadow-xs focus-within:border-[#EA580C]"
                  >
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={handleImageSelected}
                      className="hidden"
                      aria-label="Take food photo with camera"
                    />
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageSelected}
                      className="hidden"
                      aria-label="Upload food photo from device"
                    />

                    {/* Take Photo / Upload from Device Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        disabled={visionBusy}
                        onClick={() => setAttachMenuOpen((p) => !p)}
                        aria-label="Add food photo"
                        title="Take photo or upload from device"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#78716C] transition hover:bg-[#FFF7ED] hover:text-[#EA580C] disabled:opacity-40"
                      >
                        {visionBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Camera className="h-4 w-4" strokeWidth={2} />
                        )}
                      </button>

                      {attachMenuOpen && (
                        <div className="absolute bottom-11 left-0 z-30 w-44 rounded-2xl border border-[var(--border-hairline)] bg-white p-1.5 shadow-lg">
                          <button
                            type="button"
                            onClick={() => cameraInputRef.current?.click()}
                            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-semibold text-[#1C1917] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
                          >
                            <Camera className="h-3.5 w-3.5 text-[#EA580C]" />
                            Take Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => galleryInputRef.current?.click()}
                            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-semibold text-[#1C1917] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
                          >
                            <ImageIcon className="h-3.5 w-3.5 text-[#EA580C]" />
                            Upload from Device
                          </button>
                        </div>
                      )}
                    </div>

                    <input
                      value={input}
                      onChange={handleInputChange}
                      placeholder={
                        pendingAttachment
                          ? "Ask about this photo…"
                          : effectiveLang === "hinglish"
                            ? "Bolo ya kuch bhi pucho…"
                            : effectiveLang === "hi"
                              ? "कुछ भी पूछें…"
                              : "Ask for anything…"
                      }
                      className="flex-1 bg-transparent text-xs text-[#1C1917] outline-none placeholder:text-[#78716C]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (liveVoiceChat || listening) {
                          manualStopRef.current = true;
                          setLiveVoiceChat(false);
                          setContinuousVoice(false);
                          if (recognitionRef.current && listening) recognitionRef.current.stop();
                          setListening(false);
                          stopSpeech();
                        } else {
                          manualStopRef.current = false;
                          setLiveVoiceChat(true);
                          setContinuousVoice(true);
                          setVoiceRepliesEnabled(true);
                          startVoiceMic();
                        }
                      }}
                      aria-label={liveVoiceChat || listening ? "Stop live voice chat" : "Start live voice chat"}
                      title={liveVoiceChat || listening ? "Stop hands-free voice" : "Talk hands-free while viewing chat"}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                        liveVoiceChat || listening
                          ? "animate-pulse bg-[#EA580C] text-white"
                          : "text-[#78716C] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
                      }`}
                    >
                      <Mic className="h-4 w-4" strokeWidth={2} />
                    </button>
                    <button
                      type="submit"
                      disabled={
                        isLoading ||
                        visionBusy ||
                        (!input.trim() && !pendingAttachment)
                      }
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

        <motion.button
          type="button"
          whileHover={{ scale: 1.08, y: -4 }}
          whileTap={{ scale: 0.94 }}
          animate={pulseHappy ? { scale: [1, 1.18, 0.96, 1] } : { scale: 1 }}
          onClick={() => onOpenChange(!open)}
          aria-label={open ? "Close Twiggy AI" : "Open Twiggy AI"}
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
      </div>
    </>
  );
}
