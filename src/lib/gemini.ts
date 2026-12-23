import { createGoogleGenerativeAI } from "@ai-sdk/google";

interface KeyEntry {
  key: string;
  index: number; // 1-based index for safe logging (never log the key itself)
  cooldownUntil: number;
}

const QUOTA_COOLDOWN_MS = 60_000; // 1 minute cooldown for 429 / rate limit
const AUTH_COOLDOWN_MS = 5 * 60_000; // 5 minute cooldown for invalid/blocked key

const globalPool = globalThis as unknown as {
  __geminiKeyPool?: {
    entries: KeyEntry[];
    rawSignature: string;
    cursor: number;
  };
};

function readKeysFromEnv(): string[] {
  const rawList = process.env.GEMINI_API_KEYS ?? "";
  const fromList = rawList
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const single =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    "";

  const combined = single ? [single, ...fromList] : fromList;
  return Array.from(new Set(combined));
}

function getPool() {
  const keys = readKeysFromEnv();
  const signature = keys.join("|");

  if (
    !globalPool.__geminiKeyPool ||
    globalPool.__geminiKeyPool.rawSignature !== signature
  ) {
    globalPool.__geminiKeyPool = {
      entries: keys.map((key, idx) => ({
        key,
        index: idx + 1,
        cooldownUntil: 0,
      })),
      rawSignature: signature,
      cursor: 0,
    };
  }

  return globalPool.__geminiKeyPool;
}

/**
 * Returns keys ordered for failover: healthy keys first (round-robin),
 * followed by cooled-down keys as a last resort so requests always try.
 */
export function getOrderedGeminiKeys(): KeyEntry[] {
  const pool = getPool();
  const n = pool.entries.length;
  if (n === 0) return [];

  const start = pool.cursor % n;
  pool.cursor = (pool.cursor + 1) % n;

  const rotated: KeyEntry[] = [];
  for (let i = 0; i < n; i++) {
    rotated.push(pool.entries[(start + i) % n]);
  }

  const now = Date.now();
  const healthy = rotated.filter((e) => e.cooldownUntil <= now);
  const cooling = rotated
    .filter((e) => e.cooldownUntil > now)
    .sort((a, b) => a.cooldownUntil - b.cooldownUntil);

  return [...healthy, ...cooling];
}

export function isQuotaOrKeyExhaustedError(err: unknown): {
  switchKey: boolean;
  reason: string;
  cooldownMs: number;
} {
  const msg =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");

  const lower = msg.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("exhausted")
  ) {
    return {
      switchKey: true,
      reason: "quota_or_rate_limit",
      cooldownMs: QUOTA_COOLDOWN_MS,
    };
  }

  if (
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("401") ||
    lower.includes("403")
  ) {
    return {
      switchKey: true,
      reason: "auth_or_permission",
      cooldownMs: AUTH_COOLDOWN_MS,
    };
  }

  return { switchKey: false, reason: "other", cooldownMs: 0 };
}

export function markGeminiKeyCooldown(key: string, cooldownMs: number): void {
  const pool = getPool();
  const entry = pool.entries.find((e) => e.key === key);
  if (entry) {
    entry.cooldownUntil = Date.now() + cooldownMs;
  }
}

/**
 * Gemini 3.x models require `thoughtSignature` on `functionCall` parts during
 * multi-step tool calls. `@ai-sdk/google` v1.2.x drops that field between steps,
 * causing HTTP 400 INVALID_ARGUMENT. This fetch wrapper injects Google's
 * documented sentinel `"skip_thought_signature_validator"` when missing so
 * multi-step tool calls succeed seamlessly.
 */
const thoughtSignatureSafeFetch: typeof fetch = async (input, init) => {
  if (init?.body && typeof init.body === "string") {
    try {
      const payload = JSON.parse(init.body) as {
        contents?: Array<{
          parts?: Array<{
            functionCall?: unknown;
            thoughtSignature?: string;
            [key: string]: unknown;
          }>;
        }>;
      };

      let patched = false;
      if (Array.isArray(payload.contents)) {
        for (const content of payload.contents) {
          if (!Array.isArray(content.parts)) continue;
          for (const part of content.parts) {
            if (part && part.functionCall && !part.thoughtSignature) {
              part.thoughtSignature = "skip_thought_signature_validator";
              patched = true;
            }
          }
        }
      }

      if (patched) {
        return fetch(input, {
          ...init,
          body: JSON.stringify(payload),
        });
      }
    } catch {
      // Leave non-JSON bodies untouched
    }
  }

  return fetch(input, init);
};

export function createGeminiModel(
  apiKey: string,
  modelId = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
) {
  const provider = createGoogleGenerativeAI({
    apiKey,
    fetch: thoughtSignatureSafeFetch,
  });
  return provider(modelId);
}

export function getGeminiKeyPoolStats() {
  const pool = getPool();
  const now = Date.now();
  return {
    totalKeys: pool.entries.length,
    healthyKeys: pool.entries.filter((e) => e.cooldownUntil <= now).length,
    coolingKeys: pool.entries.filter((e) => e.cooldownUntil > now).length,
  };
}
