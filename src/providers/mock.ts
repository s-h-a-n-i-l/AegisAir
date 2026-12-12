import type { AgentStep, LocalTurn } from "../types/agent.js";
import type { ApprovedOracleRequest, OracleRequest, OracleResponse } from "../types/firewall.js";
import type { LocalLLMProvider, StatelessOracleProvider } from "./types.js";
import type { LocalUsage } from "../agent/events.js";
import type { AuditLedger } from "../audit/ledger.js";
import { ApprovalStore, normalizeRequest } from "../firewall/approval.js";

export class MockLocalProvider implements LocalLLMProvider {
  readonly id = "ollama" as const;
  readonly model: string;
  private index = 0;

  constructor(
    private readonly steps: readonly AgentStep[],
    options?: { model?: string; onUsage?: (usage: LocalUsage) => void },
  ) {
    this.model = options?.model ?? "mock-local";
    this.onUsage = options?.onUsage;
  }

  private readonly onUsage: ((usage: LocalUsage) => void) | undefined;

  async next(_turn: LocalTurn, signal: AbortSignal): Promise<AgentStep> {
    if (signal.aborted) throw new Error("aborted");
    this.onUsage?.({ promptTokens: 8, completionTokens: 4, latencyMs: 1 });
    const step = this.steps[this.index] ?? { kind: "final" as const, text: "done" };
    this.index += 1;
    return step;
  }
}

export class MockOracle implements StatelessOracleProvider {
  readonly calls: OracleRequest[] = [];

  constructor(
    private readonly answer: string,
    private readonly approvals?: ApprovalStore,
    private readonly ledger?: AuditLedger,
  ) {}

  async ask(request: ApprovedOracleRequest, signal: AbortSignal): Promise<OracleResponse> {
    if (signal.aborted) throw new Error("aborted");
    if (this.approvals && this.ledger) await this.approvals.consume(request, this.ledger);
    this.calls.push(normalizeRequest(request));
    const text = this.answer.trim();
    if (text.length === 0) throw new Error("Mock oracle answer is empty.");
    return { answer: text };
  }
}
