import crypto from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { hashRateLimitIdentifier } from "@/lib/rate-limit";
import {
  ALLOWED_TTS_VOICES,
  DEFAULT_TTS_VOICE,
  SINGLE_TTS_VOICE,
  TTS_MAX_TEXT_LENGTH,
  type AllowedTtsVoice,
} from "@/lib/tts-constants";

export {
  ALLOWED_TTS_VOICES,
  DEFAULT_TTS_VOICE,
  SINGLE_TTS_VOICE,
  TTS_MAX_TEXT_LENGTH,
  type AllowedTtsVoice,
};

export const TTS_MAX_CONCURRENT_SYNTHESIS = 4;
export const TTS_RATE_LIMIT_MAX_REQUESTS = 20;
export const TTS_RATE_LIMIT_WINDOW_MS = 60_000;

export const TtsSynthesizeSchema = z.object({
  text: z.string().trim().min(1, "Text is required").max(TTS_MAX_TEXT_LENGTH),
  voice: z.literal(SINGLE_TTS_VOICE).optional().default(SINGLE_TTS_VOICE),
  rate: z.union([z.literal(1), z.literal("+0%")]).optional().default("+0%"),
});

export type ValidatedTtsInput = {
  text: string;
  voice: AllowedTtsVoice;
  rate: string;
};

export interface TtsProvider {
  name: string;
  synthesize(input: ValidatedTtsInput, signal?: AbortSignal): Promise<Buffer>;
}

export class TtsServiceError extends Error {
  status: number;
  code: string;

  constructor(code: string, message: string, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function normalizeTtsRate(rate: number | string | undefined): string {
  if (typeof rate === "string") {
    const trimmed = rate.trim();
    if (/^[+-](?:[0-4]?\d|50)%$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return normalizeTtsRate(parsed);
    }
    return "+0%";
  }
  const numeric = typeof rate === "number" && Number.isFinite(rate) ? rate : 1.0;
  const clamped = Math.min(1.5, Math.max(0.75, numeric));
  const pct = Math.round((clamped - 1.0) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Strips markup, raw JSON payloads, URLs, and sensitive PII/financial tokens
 * before assistant text leaves our infrastructure to an external speech provider.
 */
export function sanitizeTextForTts(rawText: string): string {
  const withoutBlocks = rawText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "email")
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "phone number")
    .replace(/\b\d{12,19}\b/g, "reference number")
    .replace(/\b(?:Bearer|sk-|AIza)[A-Za-z0-9._-]{8,}\b/g, "credential")
    .replace(/[`*_#>~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return withoutBlocks.slice(0, TTS_MAX_TEXT_LENGTH).trim();
}

export function buildTtsRateLimitKey(userId: string | null, ip: string): string {
  if (userId) {
    return `voice:tts:user:${hashRateLimitIdentifier(userId)}`;
  }
  return `voice:tts:ip:${hashRateLimitIdentifier(ip)}`;
}

function resolveVenvPythonPath(): string | null {
  const root = process.cwd();
  const candidates = [
    path.join(root, ".venv", "Scripts", "python.exe"),
    path.join(root, ".venv", "bin", "python"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active += 1;
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) next();
  }
}

const synthesisSemaphore = new Semaphore(TTS_MAX_CONCURRENT_SYNTHESIS);

type PendingTtsRequest = {
  resolve: (audio: Buffer) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onAbort: () => void;
  signal?: AbortSignal;
};

type PersistentWorkerState = {
  child: ChildProcessWithoutNullStreams;
  stdoutBuffer: string;
  pending: Map<string, PendingTtsRequest>;
};

const globalForTts = globalThis as unknown as {
  __twiggyTtsWorker?: PersistentWorkerState | null;
};

function getOrSpawnPersistentWorker(
  pythonExe: string,
  workerScript: string,
): PersistentWorkerState {
  const existing = globalForTts.__twiggyTtsWorker;
  if (existing && !existing.child.killed && existing.child.exitCode === null) {
    return existing;
  }

  const child = spawn(pythonExe, [workerScript, "--server"], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
    },
  });

  const state: PersistentWorkerState = {
    child,
    stdoutBuffer: "",
    pending: new Map(),
  };

  const failAll = (err: Error) => {
    for (const [id, req] of state.pending.entries()) {
      clearTimeout(req.timer);
      req.signal?.removeEventListener("abort", req.onAbort);
      state.pending.delete(id);
      req.reject(err);
    }
    if (globalForTts.__twiggyTtsWorker === state) {
      globalForTts.__twiggyTtsWorker = null;
    }
  };

  child.stdout.on("data", (chunk: Buffer) => {
    state.stdoutBuffer += chunk.toString("utf8");
    let newlineIdx = state.stdoutBuffer.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = state.stdoutBuffer.slice(0, newlineIdx).trim();
      state.stdoutBuffer = state.stdoutBuffer.slice(newlineIdx + 1);
      newlineIdx = state.stdoutBuffer.indexOf("\n");
      if (!line) continue;

      try {
        const parsed = JSON.parse(line) as {
          id?: string;
          ok?: boolean;
          audioBase64?: string;
          code?: string;
        };
        if (!parsed.id) continue;
        const req = state.pending.get(parsed.id);
        if (!req) continue;
        state.pending.delete(parsed.id);
        clearTimeout(req.timer);
        req.signal?.removeEventListener("abort", req.onAbort);

        if (parsed.ok && parsed.audioBase64) {
          const audioBuffer = Buffer.from(parsed.audioBase64, "base64");
          if (audioBuffer.length === 0) {
            req.reject(
              new TtsServiceError(
                "TTS_EMPTY_AUDIO",
                "Voice synthesis returned empty audio.",
                502,
              ),
            );
          } else {
            req.resolve(audioBuffer);
          }
        } else if (parsed.code === "INVALID_INPUT") {
          req.reject(
            new TtsServiceError(
              "INVALID_TTS_INPUT",
              "Invalid text or voice parameters.",
              400,
            ),
          );
        } else {
          req.reject(
            new TtsServiceError(
              "TTS_FAILED",
              "Voice synthesis is temporarily unavailable.",
              502,
            ),
          );
        }
      } catch {
        // Ignore malformed non-JSON lines
      }
    }
  });

  child.stderr.on("data", () => {
    // Keep stderr drained without logging assistant text
  });

  child.on("error", () => {
    failAll(
      new TtsServiceError(
        "TTS_FAILED",
        "Voice synthesis is temporarily unavailable.",
        502,
      ),
    );
  });

  child.on("close", () => {
    failAll(
      new TtsServiceError(
        "TTS_FAILED",
        "Voice synthesis is temporarily unavailable.",
        502,
      ),
    );
  });

  globalForTts.__twiggyTtsWorker = state;
  return state;
}

export class EdgeTtsPythonProvider implements TtsProvider {
  name = "edge-tts-python";

  async synthesize(input: ValidatedTtsInput, signal?: AbortSignal): Promise<Buffer> {
    const pythonExe = resolveVenvPythonPath();
    const workerScript = path.join(process.cwd(), "tts_service", "edge_tts_worker.py");
    if (!pythonExe || !fs.existsSync(workerScript)) {
      throw new TtsServiceError(
        "TTS_UNAVAILABLE",
        "Voice synthesis is temporarily unavailable.",
        503,
      );
    }

    await synthesisSemaphore.acquire();
    try {
      return await new Promise<Buffer>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new TtsServiceError("TTS_ABORTED", "Voice synthesis cancelled.", 499));
          return;
        }

        const worker = getOrSpawnPersistentWorker(pythonExe, workerScript);
        const reqId = crypto.randomUUID();

        const cleanup = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          worker.pending.delete(reqId);
        };

        const onAbort = () => {
          if (!worker.pending.has(reqId)) return;
          cleanup();
          reject(new TtsServiceError("TTS_ABORTED", "Voice synthesis cancelled.", 499));
        };

        const timer = setTimeout(() => {
          if (!worker.pending.has(reqId)) return;
          cleanup();
          reject(
            new TtsServiceError(
              "TTS_TIMEOUT",
              "Voice synthesis timed out. Please try again.",
              504,
            ),
          );
        }, 15_000);

        worker.pending.set(reqId, {
          resolve,
          reject,
          timer,
          onAbort,
          signal,
        });
        signal?.addEventListener("abort", onAbort, { once: true });

        worker.child.stdin.write(
          JSON.stringify({
            id: reqId,
            text: input.text,
            voice: input.voice,
            rate: input.rate,
          }) + "\n",
        );
      });
    } finally {
      synthesisSemaphore.release();
    }
  }
}

let activeTtsProvider: TtsProvider = new EdgeTtsPythonProvider();

export function getTtsProvider(): TtsProvider {
  return activeTtsProvider;
}

export function setTtsProviderForTesting(provider: TtsProvider): void {
  activeTtsProvider = provider;
}

export async function synthesizeSpeech(
  rawBody: unknown,
  signal?: AbortSignal,
  provider: TtsProvider = getTtsProvider(),
): Promise<{ audio: Buffer; voice: AllowedTtsVoice; contentType: "audio/mpeg" }> {
  const parsed = TtsSynthesizeSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new TtsServiceError(
      "INVALID_TTS_INPUT",
      parsed.error.issues[0]?.message ?? "Invalid TTS request payload.",
      400,
    );
  }

  const sanitizedText = sanitizeTextForTts(parsed.data.text);
  if (!sanitizedText) {
    throw new TtsServiceError(
      "EMPTY_TTS_TEXT",
      "Text cannot be empty after formatting cleanup.",
      400,
    );
  }

  const normalizedRate = normalizeTtsRate(parsed.data.rate);
  const audio = await provider.synthesize(
    {
      text: sanitizedText,
      voice: parsed.data.voice,
      rate: normalizedRate,
    },
    signal,
  );

  return {
    audio,
    voice: parsed.data.voice,
    contentType: "audio/mpeg",
  };
}
