import type { ToolResult } from "../types/agent.js";
import type { FirewallDecision } from "../types/firewall.js";
import type { StatelessOracleProvider } from "../providers/types.js";
import type { AuditLedger } from "../audit/ledger.js";
import type { AgentEvent, SessionStats } from "../agent/events.js";
import { screenOracle, type ScreenDeps } from "../firewall/index.js";
import { TransportAbortError, TransportTimeoutError } from "../transport/http.js";

export interface OracleToolDeps extends ScreenDeps {
  oracle: StatelessOracleProvider | null;
  stats: SessionStats;
  onEvent?: (event: AgentEvent) => void;
  noteDecision?: (decision: FirewallDecision) => void;
}

export async function runAskFrontierOracle(
  id: string,
  input: unknown,
  deps: OracleToolDeps,
  signal: AbortSignal,
): Promise<ToolResult> {
  if (deps.mode === "strict-airgap" || !deps.oracle) {
    const blocked: ToolResult = {
      ok: false,
      id,
      code: "denied",
      message: "Strict air-gap mode does not allow outbound questions.",
    };
    deps.noteDecision?.({ outcome: "blocked_offline" });
    deps.onEvent?.({ kind: "firewall_block", detail: "strict-airgap" });
    return blocked;
  }

  const outcome = await screenOracle(deps, input, signal);
  const decision = outcome.result.decision;
  deps.noteDecision?.(decision);

  if (decision.outcome !== "human_approved" && decision.outcome !== "auto_approved") {
    deps.stats.firewallBlocks += 1;
    if (decision.outcome === "risk_block" ||
        (decision.outcome === "deterministic_block" && decision.result.status === "block")) {
      deps.stats.leaksBlocked += 1;
    }
    const failure = failureFor(id, decision);
    deps.onEvent?.({ kind: "firewall_block", detail: failure.detail });
    return failure.result;
  }

  deps.stats.firewallPasses += 1;
  deps.onEvent?.({ kind: "firewall_pass" });
  const request = outcome.result.request;
  if (!request) {
    return { ok: false, id, code: "execution_failed", message: "The oracle call was not approved." };
  }
  deps.onEvent?.({ kind: "oracle" });
  try {
    const response = await deps.oracle.ask(request, signal);
    deps.stats.oracleCalls += 1;
    await deps.ledger.append({
      attemptId: outcome.attemptId,
      mode: deps.mode,
      requestHash: outcome.requestHash,
      event: { kind: "delivery", status: "succeeded" },
    });
    return {
      ok: true,
      result: { id, name: "ask_frontier_oracle", output: { answer: response.answer } },
    };
  } catch (error) {
    const status = deliveryStatus(error, signal);
    try {
      await deps.ledger.append({
        attemptId: outcome.attemptId,
        mode: deps.mode,
        requestHash: outcome.requestHash,
        event: { kind: "delivery", status },
      });
    } catch {
      // A corrupt ledger already forbids another send. The answer is discarded.
    }
    return {
      ok: false,
      id,
      code: status === "timeout" ? "timeout" : "execution_failed",
      message: "The oracle call did not complete.",
    };
  }
}

function failureFor(
  id: string,
  decision: Exclude<FirewallDecision, { outcome: "human_approved" | "auto_approved" }>,
): { result: ToolResult; detail: string } {
  switch (decision.outcome) {
    case "deterministic_block":
      if (decision.result.status === "block") {
        const detail = decision.result.findings.join(", ");
        return {
          detail,
          result: {
            ok: false,
            id,
            code: "denied",
            message: `Firewall blocked the outbound question (${detail}). Rewrite it as a generic question with no secrets, private names, or paths.`,
          },
        };
      }
      return {
        detail: decision.result.reason,
        result: {
          ok: false,
          id,
          code: "denied",
          message: `Firewall could not screen the question (${decision.result.reason}).`,
        },
      };
    case "risk_block":
      return {
        detail: "proprietary or identity risk",
        result: {
          ok: false,
          id,
          code: "denied",
          message: "Firewall blocked the outbound question because it still looks proprietary or identifying. Rewrite it in generic terms.",
        },
      };
    case "return_local":
      return {
        detail: "return local",
        result: {
          ok: false,
          id,
          code: "return_local",
          message: "Firewall returned this question to local reasoning. Answer it from the workspace without an outbound call.",
        },
      };
    case "human_rejected":
      return {
        detail: "human rejected",
        result: { ok: false, id, code: "denied", message: "The operator rejected the outbound question." },
      };
    case "human_edited":
      return {
        detail: "human edited",
        result: { ok: false, id, code: "denied", message: "The edited outbound question was not approved." },
      };
    case "blocked_offline":
      return {
        detail: "strict-airgap",
        result: { ok: false, id, code: "denied", message: "Strict air-gap mode does not allow outbound questions." },
      };
    case "invalid_request":
      return {
        detail: "invalid request",
        result: {
          ok: false,
          id,
          code: "invalid_input",
          message: "Oracle input must be a non-empty abstract_question and an optional minimal_synthetic_example.",
        },
      };
    case "gate_error":
      return {
        detail: decision.reason,
        result: {
          ok: false,
          id,
          code: decision.reason === "timeout" ? "timeout" : "execution_failed",
          message: `The local decision gate failed closed (${decision.reason}).`,
        },
      };
    default:
      return {
        detail: "blocked",
        result: { ok: false, id, code: "denied", message: "The outbound question was not approved." },
      };
  }
}

function deliveryStatus(error: unknown, signal: AbortSignal): "failed" | "timeout" | "aborted" {
  if (signal.aborted) return "aborted";
  if (error instanceof TransportTimeoutError) return "timeout";
  if (error instanceof TransportAbortError) return "aborted";
  return "failed";
}

export type { AuditLedger };
