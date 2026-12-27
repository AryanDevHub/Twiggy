export interface VoiceTurnMetrics {
  turnId: string;
  speechStartAt?: number;
  speechEndAt?: number;
  finalTranscriptAt?: number;
  aiRequestStartAt?: number;
  firstTokenAt?: number;
  firstSentenceAt?: number;
  firstTtsRequestAt?: number;
  firstAudioBytesAt?: number;
  firstPlaybackAt?: number;
  toolStartAt?: number;
  toolEndAt?: number;
  completedAt?: number;
}

export interface ComputedTurnLatencies {
  turnId: string;
  speechEndToFirstTokenMs: number | null;
  speechEndToFirstAudioMs: number | null;
  ttsGenerationMs: number | null;
  toolExecutionMs: number | null;
  totalTurnMs: number | null;
}

export interface LatencySummary {
  count: number;
  p50FirstAudioMs: number | null;
  p95FirstAudioMs: number | null;
  p50FirstTokenMs: number | null;
  p95FirstTokenMs: number | null;
}

const MAX_RECORDED_TURNS = 50;

/**
 * Extracts completed natural sentences from a streaming buffer starting at `startOffset`.
 * Groups short fragments (< minSentenceLength) with the following sentence so TTS remains natural.
 */
export function extractCompletedSentences(
  buffer: string,
  startOffset: number,
  minSentenceLength = 12,
): { sentences: string[]; nextOffset: number } {
  if (!buffer || startOffset >= buffer.length) {
    return { sentences: [], nextOffset: startOffset };
  }

  const sentences: string[] = [];
  let cursor = startOffset;
  const boundaryRe = /[.!?](?:\s+|$)|\n+/g;
  boundaryRe.lastIndex = cursor;

  let pendingStart = cursor;
  let match: RegExpExecArray | null;

  while ((match = boundaryRe.exec(buffer)) !== null) {
    const endIdx = match.index + match[0].length;
    const candidate = buffer.slice(pendingStart, endIdx).trim();
    if (candidate.length >= minSentenceLength) {
      sentences.push(candidate);
      pendingStart = endIdx;
      cursor = endIdx;
    }
  }

  return { sentences, nextOffset: cursor };
}

export function computeTurnLatencies(m: VoiceTurnMetrics): ComputedTurnLatencies {
  const anchor = m.speechEndAt ?? m.finalTranscriptAt ?? m.aiRequestStartAt;
  return {
    turnId: m.turnId,
    speechEndToFirstTokenMs:
      anchor !== undefined && m.firstTokenAt !== undefined
        ? Math.max(0, Math.round(m.firstTokenAt - anchor))
        : null,
    speechEndToFirstAudioMs:
      anchor !== undefined && m.firstPlaybackAt !== undefined
        ? Math.max(0, Math.round(m.firstPlaybackAt - anchor))
        : null,
    ttsGenerationMs:
      m.firstTtsRequestAt !== undefined && m.firstAudioBytesAt !== undefined
        ? Math.max(0, Math.round(m.firstAudioBytesAt - m.firstTtsRequestAt))
        : null,
    toolExecutionMs:
      m.toolStartAt !== undefined && m.toolEndAt !== undefined
        ? Math.max(0, Math.round(m.toolEndAt - m.toolStartAt))
        : null,
    totalTurnMs:
      anchor !== undefined && m.completedAt !== undefined
        ? Math.max(0, Math.round(m.completedAt - anchor))
        : null,
  };
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

export function computeLatencyPercentiles(
  turns: ComputedTurnLatencies[],
): LatencySummary {
  const firstAudios = turns
    .map((t) => t.speechEndToFirstAudioMs)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const firstTokens = turns
    .map((t) => t.speechEndToFirstTokenMs)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  return {
    count: turns.length,
    p50FirstAudioMs: percentile(firstAudios, 50),
    p95FirstAudioMs: percentile(firstAudios, 95),
    p50FirstTokenMs: percentile(firstTokens, 50),
    p95FirstTokenMs: percentile(firstTokens, 95),
  };
}

export class VoiceLatencyRecorder {
  private turns = new Map<string, VoiceTurnMetrics>();
  private order: string[] = [];

  startTurn(turnId: string, initial?: Partial<VoiceTurnMetrics>): VoiceTurnMetrics {
    const record: VoiceTurnMetrics = { turnId, ...initial };
    this.turns.set(turnId, record);
    this.order.push(turnId);
    while (this.order.length > MAX_RECORDED_TURNS) {
      const oldest = this.order.shift();
      if (oldest) this.turns.delete(oldest);
    }
    return record;
  }

  mark(turnId: string, patch: Partial<VoiceTurnMetrics>): void {
    const existing = this.turns.get(turnId) ?? this.startTurn(turnId);
    Object.assign(existing, patch);
  }

  getTurn(turnId: string): ComputedTurnLatencies | null {
    const m = this.turns.get(turnId);
    return m ? computeTurnLatencies(m) : null;
  }

  getSummary(): LatencySummary {
    const computed = this.order
      .map((id) => this.turns.get(id))
      .filter((m): m is VoiceTurnMetrics => Boolean(m))
      .map(computeTurnLatencies);
    return computeLatencyPercentiles(computed);
  }
}
