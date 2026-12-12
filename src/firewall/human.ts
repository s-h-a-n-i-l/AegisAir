import type { HumanDecision, OracleRequest } from "../types/firewall.js";

export interface HumanGate {
  decide(request: OracleRequest, signal: AbortSignal): Promise<HumanDecision>;
}

export function approvingHumanGate(): HumanGate {
  return {
    async decide() {
      return { action: "approve" };
    },
  };
}

export function rejectingHumanGate(): HumanGate {
  return {
    async decide() {
      return { action: "reject" };
    },
  };
}
