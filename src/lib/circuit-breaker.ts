export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

interface CircuitRecord {
  failures: number;
  openedAt: number | null;
  state: CircuitState;
}

const circuits = new Map<string, CircuitRecord>();

export interface CircuitBreakerOptions {
  /** Number of consecutive failures before opening the circuit (default 3). */
  failureThreshold?: number;
  /** Cooldown period in ms before allowing a probe request (default 30_000). */
  cooldownMs?: number;
}

export class CircuitOpenError extends Error {
  constructor(serviceName: string) {
    super(`Circuit breaker open for ${serviceName}`);
    this.name = "CircuitOpenError";
  }
}

/**
 * Lightweight, zero-dependency circuit breaker for external APIs (Gemini, YouTube).
 * Prevents cascading timeouts when an upstream dependency is throttled or down.
 */
export async function withCircuitBreaker<T>(
  serviceName: string,
  fn: () => Promise<T>,
  opts?: CircuitBreakerOptions,
): Promise<T> {
  const threshold = opts?.failureThreshold ?? 3;
  const cooldownMs = opts?.cooldownMs ?? 30_000;
  const now = Date.now();

  const rec = circuits.get(serviceName) ?? {
    failures: 0,
    openedAt: null,
    state: "CLOSED" as CircuitState,
  };

  if (rec.state === "OPEN") {
    if (rec.openedAt !== null && now - rec.openedAt < cooldownMs) {
      throw new CircuitOpenError(serviceName);
    }
    rec.state = "HALF_OPEN";
    circuits.set(serviceName, rec);
  }

  try {
    const result = await fn();
    circuits.set(serviceName, {
      failures: 0,
      openedAt: null,
      state: "CLOSED",
    });
    return result;
  } catch (err) {
    const nextFailures = rec.failures + 1;
    const shouldOpen = rec.state === "HALF_OPEN" || nextFailures >= threshold;
    circuits.set(serviceName, {
      failures: nextFailures,
      openedAt: shouldOpen ? now : rec.openedAt,
      state: shouldOpen ? "OPEN" : "CLOSED",
    });
    throw err;
  }
}

export function getCircuitState(serviceName: string): CircuitState {
  return circuits.get(serviceName)?.state ?? "CLOSED";
}
