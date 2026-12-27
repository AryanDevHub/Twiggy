import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  extractClientIp,
  rateLimitExceededResponse,
  type RateLimitDecision,
} from "@/lib/rate-limit";
import {
  buildTtsRateLimitKey,
  synthesizeSpeech,
  TTS_RATE_LIMIT_MAX_REQUESTS,
  TTS_RATE_LIMIT_WINDOW_MS,
  TtsServiceError,
} from "@/lib/tts";

export const runtime = "nodejs";

const ttsRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkTtsMemoryRateLimit(key: string): RateLimitDecision {
  const now = Date.now();
  const existing = ttsRateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    ttsRateBuckets.set(key, { count: 1, resetAt: now + TTS_RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= TTS_RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        {
          error: "UNAUTHORIZED",
          message: "Authentication is required for voice synthesis.",
        },
        { status: 401 },
      );
    }

    const ip = extractClientIp(req);
    const rateLimit = checkTtsMemoryRateLimit(buildTtsRateLimitKey(user.id, ip));
    if (!rateLimit.allowed) {
      return rateLimitExceededResponse(
        rateLimit.retryAfterSec,
        "Voice synthesis rate limit reached. Please wait a moment.",
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "INVALID_JSON", message: "Request body must be valid JSON." },
        { status: 400 },
      );
    }

    const result = await synthesizeSpeech(body, req.signal);

    return new NextResponse(new Uint8Array(result.audio), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Length": String(result.audio.byteLength),
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof TtsServiceError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      {
        error: "TTS_FAILED",
        message: "Voice synthesis is temporarily unavailable.",
      },
      { status: 502 },
    );
  }
}
