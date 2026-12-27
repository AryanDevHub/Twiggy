export type WeatherCategory = "rainy" | "hot" | "cold" | "pleasant" | "unavailable";

export interface ContextualWeatherSnapshot {
  available: boolean;
  category: WeatherCategory;
  temperatureC: number | null;
  summary: string;
  source: "open-meteo" | "time-only-fallback";
}

export interface TimeOfDaySlot {
  slot: "morning" | "lunch" | "evening" | "dinner" | "late_night";
  label: string;
  keywordsRe: RegExp;
  rationale: string;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

const globalWeather = globalThis as unknown as {
  __twiggyWeatherCache?: Map<string, { at: number; data: ContextualWeatherSnapshot }>;
};

export function getTimeOfDaySlot(
  date = new Date(),
  timeZone = "Asia/Kolkata",
): TimeOfDaySlot {
  let hour = date.getHours();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone,
    }).formatToParts(date);
    const hourStr = parts.find((p) => p.type === "hour")?.value;
    const parsed = hourStr ? Number(hourStr) : NaN;
    if (Number.isFinite(parsed)) {
      hour = parsed === 24 ? 0 : parsed;
    }
  } catch {
    // Fall back to local Date hours if invalid timeZone is supplied
  }
  if (hour >= 5 && hour < 11) {
    return {
      slot: "morning",
      label: "Morning Breakfast",
      keywordsRe: /idli|dosa|poha|upma|paratha|oats|omelette|egg|coffee|tea|chai/i,
      rationale: "Light, energizing morning breakfast",
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      slot: "lunch",
      label: "Lunchtime",
      keywordsRe: /thali|biryani|bowl|dal|paneer|rice|roti|curry|chicken/i,
      rationale: "Balanced midday lunch pick",
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      slot: "evening",
      label: "Evening Snacks",
      keywordsRe: /chaat|samosa|pakora|tikka|roll|sandwich|chai|coffee|momos|sprouts/i,
      rationale: "Crisp evening snack & tea-time pairing",
    };
  }
  if (hour >= 19 && hour < 23) {
    return {
      slot: "dinner",
      label: "Dinner",
      keywordsRe: /paneer|dal|tandoori|tikka|biryani|khichdi|soup|curry|naan|roti/i,
      rationale: "Satisfying dinner favorite",
    };
  }
  return {
    slot: "late_night",
    label: "Late Night",
    keywordsRe: /biryani|khichdi|roll|soup|noodles|sandwich|burger/i,
    rationale: "Comforting late-night bite",
  };
}

export function classifyWeatherCode(
  temperatureC: number,
  weatherCode: number,
  precipitationMm: number,
): { category: WeatherCategory; summary: string } {
  if (precipitationMm > 0 || (weatherCode >= 51 && weatherCode <= 99)) {
    return {
      category: "rainy",
      summary: `Rainy (${Math.round(temperatureC)}°C) — warm soups, chai & comfort food`,
    };
  }
  if (temperatureC >= 30) {
    return {
      category: "hot",
      summary: `Warm (${Math.round(temperatureC)}°C) — refreshing drinks & light bowls`,
    };
  }
  if (temperatureC <= 18) {
    return {
      category: "cold",
      summary: `Cool (${Math.round(temperatureC)}°C) — hot curries, soups & tandoor`,
    };
  }
  return {
    category: "pleasant",
    summary: `Pleasant (${Math.round(temperatureC)}°C)`,
  };
}

export function getWeatherKeywordsForCategory(category: WeatherCategory): RegExp | null {
  if (category === "rainy") {
    return /soup|chai|tea|pakora|bhaji|khichdi|samosa|dal|tikka|hot|biryani/i;
  }
  if (category === "hot") {
    return /lassi|shake|juice|salad|curd|raita|ice|smoothie|bowl|cold|fresh|lemon/i;
  }
  if (category === "cold") {
    return /soup|tandoori|tikka|curry|dal|khichdi|biryani|masala|butter/i;
  }
  return null;
}

export async function fetchContextualWeather(
  lat: number,
  lng: number,
): Promise<ContextualWeatherSnapshot> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cache = (globalWeather.__twiggyWeatherCache ??= new Map());
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < WEATHER_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat,
    )}&longitude=${encodeURIComponent(lng)}&current=temperature_2m,precipitation,weather_code`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        weather_code?: number;
      };
    };
    const temp = json.current?.temperature_2m;
    const precip = json.current?.precipitation ?? 0;
    const code = json.current?.weather_code ?? 0;
    if (typeof temp !== "number" || !Number.isFinite(temp)) {
      throw new Error("Missing temperature");
    }
    const classified = classifyWeatherCode(temp, code, precip);
    const snapshot: ContextualWeatherSnapshot = {
      available: true,
      category: classified.category,
      temperatureC: temp,
      summary: classified.summary,
      source: "open-meteo",
    };
    cache.set(key, { at: Date.now(), data: snapshot });
    return snapshot;
  } catch {
    // Honest fallback: never invent weather conditions when API is unreachable
    return {
      available: false,
      category: "unavailable",
      temperatureC: null,
      summary: "Live weather unavailable — using time-of-day context",
      source: "time-only-fallback",
    };
  }
}
