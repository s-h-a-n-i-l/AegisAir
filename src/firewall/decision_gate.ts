import { GATE_THRESHOLDS, GateResultSchema, type GateResult, type GateScores, type OracleRequest } from "../types/firewall.js";
import type { DecisionGateProvider } from "../providers/types.js";
import { TransportAbortError, TransportTimeoutError } from "../transport/http.js";

export type ScoreClass = "risk_block" | "return_local" | "review";

/** Risk is evaluated first. Equality at either boundary does not trip that rule. */
export function classifyScores(scores: GateScores): ScoreClass {
  if (
    scores.contains_proprietary_ip > GATE_THRESHOLDS.contains_proprietary_ip ||
    scores.contains_identifiable_entity_or_pii > GATE_THRESHOLDS.contains_identifiable_entity_or_pii
  ) {
    return "risk_block";
  }
  if (scores.requires_frontier_reasoning < GATE_THRESHOLDS.requires_frontier_reasoning) {
    return "return_local";
  }
  return "review";
}

export function parseGateResult(value: unknown): GateResult {
  const parsed = GateResultSchema.safeParse(value);
  if (!parsed.success) return { status: "error", reason: "invalid_response" };
  return parsed.data;
}

/**
 * Stage 2 wrapper. Parse errors, missing fields, throws, and timeouts become
 * typed failures. A late provider response cannot overwrite a timeout.
 */
export async function evaluateWithDeadline(
  provider: DecisionGateProvider,
  request: OracleRequest,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<GateResult> {
  if (signal.aborted) return { status: "error", reason: "aborted" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });

  try {
    const cancelled = new Promise<GateResult>((resolve) => {
      controller.signal.addEventListener("abort", () => {
        resolve({ status: "error", reason: signal.aborted ? "aborted" : "timeout" });
      }, { once: true });
    });
    return await Promise.race([cancelled, provider.evaluate(request, controller.signal).then(parseGateResult)]);
  } catch (error) {
    return mapGateError(error, signal.aborted, controller.signal.aborted && !signal.aborted);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

function mapGateError(error: unknown, parentAborted: boolean, timedOut: boolean): GateResult {
  if (timedOut) return { status: "error", reason: "timeout" };
  if (parentAborted || error instanceof TransportAbortError) return { status: "error", reason: "aborted" };
  if (error instanceof TransportTimeoutError) return { status: "error", reason: "timeout" };
  return { status: "error", reason: "provider_error" };
}
