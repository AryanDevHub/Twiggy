export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/postgresql:\/\/[^\s"'`]+/gi, "[REDACTED_DB_URL]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/\btg_[A-Za-z0-9_-]{12,}/g, "tg_[REDACTED]");
}

export function sanitizeObj(val: unknown, depth = 0): unknown {
  if (depth > 5) return "[MAX_DEPTH]";
  if (typeof val === "string") {
    const clean = redactSecrets(val);
    return clean.length > 600 ? `${clean.slice(0, 600)}…` : clean;
  }
  if (Array.isArray(val)) return val.slice(0, 20).map((x) => sanitizeObj(x, depth + 1));
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (/token|password|secret|cookie|authorization|apiKey/i.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeObj(v, depth + 1);
      }
    }
    return out;
  }
  return val;
}

export interface ParsedDataStream {
  rawText: string;
  toolCalls: Array<{ toolCallId: string; toolName: string; args: unknown }>;
  toolResults: Array<{ toolCallId: string; result: unknown }>;
  finishReason?: string;
  usage?: { promptTokens?: number; completionTokens?: number };
  streamError?: string;
}

export function parseAiDataStream(rawBody: string): ParsedDataStream {
  let rawText = "";
  const toolCalls: ParsedDataStream["toolCalls"] = [];
  const toolResults: ParsedDataStream["toolResults"] = [];
  let finishReason: string | undefined;
  let usage: ParsedDataStream["usage"];
  let streamError: string | undefined;

  for (const line of rawBody.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith("0:")) {
      try {
        const chunk = JSON.parse(line.slice(2));
        if (typeof chunk === "string") rawText += chunk;
      } catch {
        // ignore malformed chunk
      }
    } else if (line.startsWith("9:")) {
      try {
        const tc = JSON.parse(line.slice(2)) as { toolCallId?: string; toolName?: string; args?: unknown };
        if (tc.toolName) {
          toolCalls.push({
            toolCallId: tc.toolCallId ?? "",
            toolName: tc.toolName,
            args: sanitizeObj(tc.args),
          });
        }
      } catch {}
    } else if (line.startsWith("a:")) {
      try {
        const tr = JSON.parse(line.slice(2)) as { toolCallId?: string; result?: unknown };
        toolResults.push({
          toolCallId: tr.toolCallId ?? "",
          result: sanitizeObj(tr.result),
        });
      } catch {}
    } else if (line.startsWith("3:")) {
      streamError = redactSecrets(line.slice(2).slice(0, 300));
    } else if (line.startsWith("e:") || line.startsWith("d:")) {
      try {
        const meta = JSON.parse(line.slice(2)) as {
          finishReason?: string;
          usage?: { promptTokens?: number; completionTokens?: number };
        };
        if (meta.finishReason) finishReason = meta.finishReason;
        if (meta.usage) usage = meta.usage;
      } catch {}
    }
  }

  return {
    rawText: redactSecrets(rawText),
    toolCalls,
    toolResults,
    finishReason,
    usage,
    streamError,
  };
}
