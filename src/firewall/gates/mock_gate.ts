import type { DecisionGateProvider } from "../../providers/types.js";
import type { GateResult, GateScores, OracleRequest } from "../../types/firewall.js";

function isGateResult(value: GateScores | GateResult): value is GateResult {
  return "status" in value;
}

export function createMockGate(
  responder: GateScores | GateResult | ((request: OracleRequest) => GateResult | Promise<GateResult>),
): DecisionGateProvider {
  return {
    id: "ollama-prob-gate",
    async evaluate(request, signal) {
      if (signal.aborted) return { status: "error", reason: "aborted" };
      if (typeof responder === "function") return responder(request);
      if (isGateResult(responder)) return responder;
      return { status: "scored", scores: responder };
    },
  };
}
