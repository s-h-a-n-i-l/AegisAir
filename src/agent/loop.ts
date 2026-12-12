import { driveTurn } from "./harness.js";
import {
  AgentStepSchema,
  type AgentStep,
  type ToolCall,
  type LocalMessage,
  type LocalTurn,
} from "../types/agent.js";
import type { SecurityMode } from "../types/config.js";
import type { GateProviderId, ProfileName } from "../types/config.js";
import type { FirewallDecision } from "../types/firewall.js";
import type { LocalLLMProvider, StatelessOracleProvider, DecisionGateProvider } from "../providers/types.js";
import type { AuditLedger } from "../audit/ledger.js";
import { canonicalJson } from "../audit/canonical.js";
import { harvestTrace, isRecognizedTestCommand } from "../audit/trace_harvester.js";
import type { InspectorBus } from "../audit/ledger.js";
import { sourceFingerprint, type WorkspaceIndexer } from "../firewall/ast_indexer.js";
import { ApprovalStore } from "../firewall/approval.js";
import { isRewriteable } from "../firewall/index.js";
import type { HumanGate } from "../firewall/human.js";
import { dispatchTool, type WorkspaceJail } from "../tools/registry.js";
import type { ShellRunner } from "../tools/shell.js";
import type { AgentEvent, SessionStats } from "./events.js";
import { ALL_TOOL_NAMES, LOCAL_TOOL_NAMES, buildSystemPrompt } from "./system_prompt.js";

export { ALL_TOOL_NAMES, LOCAL_TOOL_NAMES };

export const MAX_REWRITE_ATTEMPTS = 3;
export const MAX_STEPS = 12;

export interface AgentDeps {
  mode: SecurityMode;
  profile: ProfileName;
  workspaceRoot: string;
  jail: WorkspaceJail;
  local: LocalLLMProvider;
  timeoutMs: number;
  indexer: WorkspaceIndexer;
  ledger: AuditLedger;
  approvals: ApprovalStore;
  gate: DecisionGateProvider | null;
  oracle: StatelessOracleProvider | null;
  human: HumanGate;
  providerId: GateProviderId;
  stats: SessionStats;
  readOnly?: boolean;
  approveAction?: (call: ToolCall) => Promise<boolean>;
  confirmShell?: (command: string) => Promise<boolean>;
  shellRunner?: ShellRunner;
  isolationAvailable?: boolean;
  bus?: InspectorBus;
  onEvent?: (event: AgentEvent) => void;
}

export async function runUserTurn(
  deps: AgentDeps,
  history: readonly LocalMessage[],
  userText: string,
  emit: (event: AgentEvent) => void,
  signal: AbortSignal,
): Promise<{ messages: LocalMessage[]; text: string }> {
  const messages: LocalMessage[] = [{ role: "system", text: buildSystemPrompt(deps.mode, deps.readOnly) }];
  for (const previous of history) {
    if (previous.role === "system") continue;
    if (deps.mode === "strict-airgap" &&
        ((previous.role === "assistant" && previous.step.kind === "tool_call" && previous.step.call.name === "ask_frontier_oracle") ||
         (previous.role === "tool" && previous.result.ok && previous.result.result.name === "ask_frontier_oracle"))) continue;
    messages.push(previous);
  }
  messages.push({ role: "user", text: userText });
  const emitEvent = (event: AgentEvent): void => {
    emit(event);
    deps.onEvent?.(event);
  };

  let rewrites = 0;
  let lastDecision: FirewallDecision | undefined;
  const failures = new Map<string, number>();
  const stop = (text: string) => {
    emitEvent({ kind: "local_final", text });
    messages.push({ role: "assistant", step: { kind: "final", text } });
    return { messages, text };
  };

  const turn = { ...makeTurn(deps.mode, messages) };
  if (deps.readOnly) {
    const writable = new Set(["create_file", "edit_file", "run_shell"]);
    turn.tools = turn.tools.filter(name => !writable.has(name));
  }
  const available = new Set<string>(turn.tools);
  const reads = new Set<string>();
  let steps = 0;
  const final = (text: string): AgentStep => ({ kind: "final", text });
  async function nextStep(): Promise<AgentStep> {
    if (steps++ >= MAX_STEPS) return final("Stopped after the local step limit.");
    signal.throwIfAborted();
    let next: AgentStep;
    try {
      next = AgentStepSchema.parse(await deps.local.next(turn, signal));
    } catch {
      return final("Local model request failed or returned an invalid step.");
    }
    if (next.kind === "final") return next;
    const allowed = available.has(next.call.name);
    const key = allowed ? canonicalJson([next.call.name, next.call.input]) : "unavailable";
    const attempts = failures.get(key) ?? 0;
    if (attempts >= 2) return final("Stopped: the same action failed twice. Try a different approach.");
    if (allowed && reads.has(key)) {
      // Small models sometimes keep re-reading a file after verifying a write.
      // Give them one text-only completion, never dispatch a tool from it.
      const finish: LocalTurn = {
        ...turn, tools: [],
        messages: [...messages, { role: "user", text: "This read already succeeded. Answer now from the available results. State any unfinished work." }],
      };
      try {
        const answer = AgentStepSchema.parse(await deps.local.next(finish, signal));
        if (answer.kind === "final") return answer;
      } catch {
        signal.throwIfAborted();
      }
      return final("Stopped a repeated read. Check the last tool result before continuing.");
    }
    if (allowed) return next;
    failures.set(key, attempts + 1);
    deps.stats.firewallBlocks += 1;
    emitEvent({ kind: "firewall_block", detail: deps.readOnly && next.call.name !== "ask_frontier_oracle" ? "read-only" : "strict-airgap" });
    messages.push({ role: "user", text: "Unavailable. Use only listed local tools or answer directly." });
    return nextStep();
  }

  async function execute(call: ToolCall): Promise<string> {
    const key = canonicalJson([call.name, call.input]);
    const attempts = failures.get(key) ?? 0;
    emitEvent({ kind: "local_tool", name: call.name });
    messages.push({ role: "assistant", step: { kind: "tool_call", call } });
    deps.stats.toolCalls += 1;
    lastDecision = undefined;
    const shellCommand = call.name === "run_shell" ? call.input.command : undefined;
    const fingerprintBefore = shellCommand !== undefined && isRecognizedTestCommand(shellCommand)
      ? await sourceFingerprint(deps.workspaceRoot).catch(() => undefined)
      : undefined;

    const result = await dispatchTool(call, {
      jail: deps.jail,
      available,
      timeoutMs: deps.timeoutMs,
      signal,
      ...(deps.approveAction ? { approveAction: deps.approveAction } : {}),
      ...(deps.confirmShell ? { confirmShell: deps.confirmShell } : {}),
      ...(deps.shellRunner ? { shellRunner: deps.shellRunner } : {}),
      ...(deps.isolationAvailable !== undefined ? { isolationAvailable: deps.isolationAvailable } : {}),
      onMutation: () => deps.indexer.invalidate(),
      oracle: {
        mode: deps.mode,
        workspaceRoot: deps.workspaceRoot,
        indexer: deps.indexer,
        gate: deps.gate,
        human: deps.human,
        ledger: deps.ledger,
        approvals: deps.approvals,
        timeoutMs: deps.timeoutMs,
        providerId: deps.providerId,
        oracle: deps.oracle,
        stats: deps.stats,
        onEvent: emitEvent,
        onReview: scores => emitEvent({ kind: "review", scores }),
        noteDecision: (decision) => {
          lastDecision = decision;
        },
      },
    });

    if (result.ok && result.result.id !== call.id) {
      messages.push({
        role: "tool",
        result: {
          ok: false,
          id: call.id,
          code: "execution_failed",
          message: "Tool result did not match the call id.",
        },
      });
      return "invalid result";
    }
    messages.push({ role: "tool", result });
    if (result.ok) {
      if (["create_file", "edit_file", "run_shell"].includes(call.name)) reads.clear();
      else if (call.name !== "ask_frontier_oracle") reads.add(key);
    }
    if (!result.ok || (result.result.name === "run_shell" && result.result.output.exitCode !== 0)) {
      failures.set(key, attempts + 1);
    } else {
      failures.delete(key);
    }

    if (
      result.ok &&
      result.result.name === "run_shell" &&
      result.result.output.exitCode === 0 &&
      fingerprintBefore !== undefined &&
      shellCommand !== undefined &&
      isRecognizedTestCommand(shellCommand)
    ) {
      const fingerprintAfter = await sourceFingerprint(deps.workspaceRoot).catch(() => undefined);
      if (!fingerprintAfter) return "unverified";
      await harvestTrace({
        workspaceRoot: deps.workspaceRoot,
        profile: deps.profile,
        mode: deps.mode,
        messages,
        verification: { source: "tests", callId: call.id, exitCode: 0 },
        testCommand: shellCommand,
        fingerprintBefore,
        fingerprintAfter,
        ...(deps.bus ? { bus: deps.bus } : {}),
      });
    }

    if (!result.ok && lastDecision && isRewriteable(lastDecision) && rewrites < MAX_REWRITE_ATTEMPTS) {
      rewrites += 1;
      deps.stats.rewrites += 1;
      emitEvent({ kind: "retry", attempt: rewrites });
      messages.push({
        role: "user",
        text: "The firewall blocked that outbound question. Rewrite it in generic terms with no secrets, paths, or private names.",
      });
      lastDecision = undefined;
    }
    return result.ok ? "completed" : result.code;
  }

  try {
    const answer = await driveTurn({ tools: turn.tools, model: deps.local.model, userText, signal, next: nextStep, execute });
    return stop(answer);
  } catch {
    return stop(signal.aborted ? "Session cancelled." : "DeepSeek Harness could not complete the turn.");
  }
}

function makeTurn(mode: SecurityMode, messages: readonly LocalMessage[]): LocalTurn {
  if (mode === "strict-airgap") return { mode, messages, tools: LOCAL_TOOL_NAMES };
  if (mode === "virtual-airgap") return { mode, messages, tools: ALL_TOOL_NAMES };
  return { mode: "hybrid-auto", messages, tools: ALL_TOOL_NAMES };
}
