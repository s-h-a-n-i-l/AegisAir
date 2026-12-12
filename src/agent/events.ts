import type { ToolName } from "../types/agent.js";
import type { GateScores } from "../types/firewall.js";

export type AgentEvent =
  | { kind: "local_tool"; name: ToolName }
  | { kind: "local_final"; text: string }
  | { kind: "firewall_block"; detail: string }
  | { kind: "firewall_pass" }
  | { kind: "oracle" }
  | { kind: "outbound"; text: string; status: number }
  | { kind: "ledger"; sequence: number }
  | { kind: "review"; scores: GateScores }
  | { kind: "retry"; attempt: number };

export interface SessionStats {
  localCalls: number;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  firewallBlocks: number;
  leaksBlocked: number;
  egressBytes: number;
  egressTokens: number;
  firewallPasses: number;
  oracleCalls: number;
  rewrites: number;
  toolCalls: number;
}

export function emptyStats(): SessionStats {
  return {
    localCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    latencyMs: 0,
    firewallBlocks: 0,
    leaksBlocked: 0,
    egressBytes: 0,
    egressTokens: 0,
    firewallPasses: 0,
    oracleCalls: 0,
    rewrites: 0,
    toolCalls: 0,
  };
}

export interface LocalUsage {
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}
