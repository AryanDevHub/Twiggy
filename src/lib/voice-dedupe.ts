/**
 * Pure, testable helpers preventing duplicated Web Speech interim/final phrases,
 * double submission on overlapping `onresult`/`onend`, and TTS echo feedback.
 */

function normalizeSpeech(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,!?;:"'“”‘’।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Collapses repeated consecutive clauses/phrases emitted by Android/Chrome
 * SpeechRecognition (e.g. `"masala dosa nutrition masala dosa nutrition"` ->
 * `"masala dosa nutrition"`). Preserves single intentional repetitions of short words.
 */
export function dedupeRepeatedTranscriptPhrases(raw: string): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  // 1. Exact duplicate sentences separated by punctuation
  const sentences = trimmed
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length > 1) {
    const out: string[] = [];
    const seenPrev = new Set<string>();
    for (const s of sentences) {
      const key = normalizeSpeech(s);
      if (!key) continue;
      if (seenPrev.has(key)) continue;
      seenPrev.add(key);
      out.push(s);
    }
    if (out.length !== sentences.length) {
      return out.join(" ").trim();
    }
  }

  // 2. Repeated consecutive multi-word n-gram (2..12 words): A A -> A
  const words = trimmed.split(" ");
  if (words.length >= 4) {
    const normWords = words.map((w) => normalizeSpeech(w));
    for (let blockLen = Math.floor(words.length / 2); blockLen >= 2; blockLen -= 1) {
      const cleaned: string[] = [];
      const cleanedNorm: string[] = [];
      let i = 0;
      let collapsed = false;
      while (i < words.length) {
        if (i + blockLen * 2 <= words.length) {
          const a = normWords.slice(i, i + blockLen).join(" ");
          const b = normWords.slice(i + blockLen, i + blockLen * 2).join(" ");
          if (a && a === b) {
            cleaned.push(...words.slice(i, i + blockLen));
            cleanedNorm.push(...normWords.slice(i, i + blockLen));
            i += blockLen * 2;
            collapsed = true;
            // Skip any additional back-to-back repeats of the exact same phrase
            while (
              i + blockLen <= words.length &&
              normWords.slice(i, i + blockLen).join(" ") === a
            ) {
              i += blockLen;
            }
            continue;
          }
        }
        cleaned.push(words[i]!);
        cleanedNorm.push(normWords[i]!);
        i += 1;
      }
      if (collapsed) {
        return cleaned.join(" ").trim();
      }
    }
  }

  return trimmed;
}

/**
 * Merges SpeechRecognition `ev.results` into clean `{ interim, finalText }`
 * without re-appending previously finalized indices or duplicating overlapping segments.
 */
export function extractCleanRecognitionTranscripts(
  results: ArrayLike<{
    isFinal?: boolean;
    0?: { transcript?: string; confidence?: number };
  }>,
  consumedFinalCount = 0,
): {
  interim: string;
  finalText: string;
  newFinalCount: number;
  minConfidence: number | null;
} {
  const finalParts: string[] = [];
  const interimParts: string[] = [];
  let newFinalCount = consumedFinalCount;
  let minConfidence: number | null = null;
  let lastNormFinal = "";

  for (let i = 0; i < results.length; i += 1) {
    const res = results[i];
    const text = (res?.[0]?.transcript ?? "").trim();
    if (!text) continue;
    if (res?.isFinal) {
      const norm = normalizeSpeech(text);
      if (i < consumedFinalCount) {
        if (norm) lastNormFinal = norm;
        continue;
      }
      newFinalCount = i + 1;
      const conf = res?.[0]?.confidence;
      if (typeof conf === "number" && conf > 0 && conf <= 1) {
        minConfidence = minConfidence === null ? conf : Math.min(minConfidence, conf);
      }
      if (norm && norm === lastNormFinal) continue;
      lastNormFinal = norm;
      finalParts.push(text);
    } else {
      interimParts.push(text);
    }
  }

  return {
    interim: dedupeRepeatedTranscriptPhrases(interimParts.join(" ")),
    finalText: dedupeRepeatedTranscriptPhrases(finalParts.join(" ")),
    newFinalCount,
    minConfidence,
  };
}

/**
 * Returns true if the recognized speech closely matches the assistant's own
 * recently spoken TTS output (prevents speaker-to-mic feedback loops).
 */
export function shouldSuppressVoiceEcho(
  transcript: string,
  lastSpokenText: string,
  isCurrentlySpeaking: boolean,
  lastSpokenEndedAtMs: number,
  nowMs: number,
): boolean {
  const tNorm = normalizeSpeech(transcript);
  if (!tNorm) return true;
  if (!lastSpokenText) return false;

  const withinCooldown = isCurrentlySpeaking || nowMs - lastSpokenEndedAtMs < 4500;
  if (!withinCooldown) return false;

  const sNorm = normalizeSpeech(lastSpokenText);
  if (!sNorm) return false;

  // Exact substring echo of a >= 4-word assistant phrase
  const tWords = tNorm.split(" ").filter(Boolean);
  if (tWords.length >= 4 && sNorm.includes(tNorm)) return true;

  // High token overlap (> 75%) on >= 4-word transcripts during TTS cooldown
  if (tWords.length >= 4) {
    const sSet = new Set(sNorm.split(" ").filter(Boolean));
    const hits = tWords.filter((w) => sSet.has(w)).length;
    if (hits / tWords.length >= 0.78) return true;
  }

  return false;
}

/**
 * Prevents duplicate submission of the exact same finalized voice transcript
 * inside a short cooldown window (or multiple triggers within one turn).
 */
export interface VoiceSubmitGuard {
  shouldSubmit: (transcript: string, nowMs?: number) => boolean;
  reset: () => void;
}

export function createVoiceSubmitGuard(dedupeWindowMs = 4000): VoiceSubmitGuard {
  let lastNorm = "";
  let lastSubmittedAt = 0;
  return {
    shouldSubmit(transcript: string, nowMs = Date.now()) {
      const cleaned = dedupeRepeatedTranscriptPhrases(transcript);
      const norm = normalizeSpeech(cleaned);
      if (!norm) return false;
      if (norm === lastNorm && nowMs - lastSubmittedAt < dedupeWindowMs) {
        return false;
      }
      lastNorm = norm;
      lastSubmittedAt = nowMs;
      return true;
    },
    reset() {
      lastNorm = "";
      lastSubmittedAt = 0;
    },
  };
}
