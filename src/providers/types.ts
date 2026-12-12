import type { AgentStep, LocalTurn } from "../types/agent.js";
import type { GateProviderId, LocalProviderId } from "../types/config.js";
import type {
  ApprovedOracleRequest,
  GateResult,
  OracleRequest,
  OracleResponse,
} from "../types/firewall.js";

/** Raw workspace context stays inside the local trust boundary. */
export interface LocalLLMProvider {
  readonly id: LocalProviderId;
  readonly model: string;
  readonly next: (turn: LocalTurn, signal: AbortSignal) => Promise<AgentStep>;
}

/** One isolated local scoring call, without history or tools. */
export interface DecisionGateProvider {
  readonly id: GateProviderId;
  readonly evaluate: (request: Readonly<OracleRequest>, signal: AbortSignal) => Promise<GateResult>;
}

/** One fresh request per approval; no session, workspace, or metadata argument. */
export interface StatelessOracleProvider {
  readonly ask: (request: ApprovedOracleRequest, signal: AbortSignal) => Promise<OracleResponse>;
}
