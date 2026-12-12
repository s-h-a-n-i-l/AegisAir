import { randomUUID } from "node:crypto";
import type { SecurityMode } from "../types/config.js";
import type { GateProviderId } from "../types/config.js";
import {
  HumanDecisionSchema,
  OracleRequestSchema,
  type ApprovedOracleRequest,
  type FirewallDecision,
  type FirewallResult,
  type GateScores,
} from "../types/firewall.js";
import type { DecisionGateProvider } from "../providers/types.js";
import type { AuditLedger } from "../audit/ledger.js";
import { ApprovalStore, hashOracleRequest, normalizeRequest } from "./approval.js";
import { classifyScores, evaluateWithDeadline } from "./decision_gate.js";
import { runStageOne } from "./deterministic.js";
import type { HumanGate } from "./human.js";
import type { WorkspaceIndexer } from "./ast_indexer.js";

export interface ScreenDeps {
  mode: SecurityMode;
  workspaceRoot: string;
  indexer: WorkspaceIndexer;
  gate: DecisionGateProvider | null;
  human: HumanGate;
  ledger: AuditLedger;
  approvals: ApprovalStore;
  timeoutMs: number;
  providerId: GateProviderId;
  onReview?: (scores: GateScores) => void;
}

export interface ScreenOutcome {
  result: FirewallResult;
  attemptId: string;
  requestHash: string | null;
}

const MAX_EDITS = 8;

export function isRewriteable(decision: FirewallDecision): boolean {
  if (decision.outcome === "risk_block") return true;
  if (decision.outcome === "deterministic_block" && decision.result.status === "block") return true;
  return false;
}

export async function screenOracle(
  deps: ScreenDeps,
  initial: unknown,
  signal: AbortSignal,
): Promise<ScreenOutcome> {
  if (deps.ledger.halted) {
    return deny(gateError(deps, "unavailable"), randomUUID(), null);
  }

  let pending = initial;
  let lastEdited: ScreenOutcome | null = null;

  for (let attempt = 0; attempt < MAX_EDITS; attempt += 1) {
    if (signal.aborted) {
      const outcome = deny(gateError(deps, "aborted"), randomUUID(), null);
      await record(deps, outcome.attemptId, null, outcome.result.decision);
      return outcome;
    }

    const attemptId = randomUUID();
    const parsed = OracleRequestSchema.safeParse(pending);
    if (!parsed.success) {
      const decision: FirewallDecision = { outcome: "invalid_request" };
      await record(deps, attemptId, null, decision);
      return deny(decision, attemptId, null);
    }
    const candidate = Object.freeze(normalizeRequest(parsed.data));
    const requestHash = hashOracleRequest(candidate);

    if (deps.mode === "strict-airgap") {
      const decision: FirewallDecision = { outcome: "blocked_offline" };
      if (!(await record(deps, attemptId, requestHash, decision))) {
        return deny(gateError(deps, "unavailable"), attemptId, null);
      }
      return deny(decision, attemptId, requestHash);
    }

    const snapshot = await deps.indexer.current();
    const stage1 = await runStageOne({
      request: candidate,
      index: snapshot.complete ? snapshot.index : null,
      indexComplete: snapshot.complete,
      workspaceRoot: deps.workspaceRoot,
    });
    if (stage1.status !== "pass") {
      const decision: FirewallDecision = { outcome: "deterministic_block", result: stage1 };
      if (!(await record(deps, attemptId, requestHash, decision))) {
        return deny(gateError(deps, "unavailable"), attemptId, null);
      }
      return deny(decision, attemptId, requestHash);
    }

    if (!deps.gate) {
      const decision = gateError(deps, "unavailable");
      await record(deps, attemptId, requestHash, decision);
      return deny(decision, attemptId, requestHash);
    }

    const gated = await evaluateWithDeadline(deps.gate, candidate, signal, deps.timeoutMs);
    if (gated.status !== "scored") {
      const decision: FirewallDecision = {
        outcome: "gate_error",
        provider: deps.gate.id,
        reason: gated.reason,
      };
      if (!(await record(deps, attemptId, requestHash, decision))) {
        return deny(decision, attemptId, requestHash);
      }
      return deny(decision, attemptId, requestHash);
    }

    const evidence = { provider: deps.gate.id, scores: gated.scores };
    const kind = classifyScores(gated.scores);
    if (kind === "risk_block") {
      const decision: FirewallDecision = { outcome: "risk_block", ...evidence };
      await record(deps, attemptId, requestHash, decision);
      return deny(decision, attemptId, requestHash);
    }
    if (kind === "return_local") {
      const decision: FirewallDecision = { outcome: "return_local", ...evidence };
      await record(deps, attemptId, requestHash, decision);
      return deny(decision, attemptId, requestHash);
    }

    if (deps.mode === "hybrid-auto") {
      return approve(deps, { outcome: "auto_approved", ...evidence }, candidate, attemptId, requestHash);
    }

    let humanDecision;
    try {
      deps.onReview?.({ ...gated.scores });
      humanDecision = HumanDecisionSchema.parse(await deps.human.decide(candidate, signal));
    } catch {
      humanDecision = { action: "reject" as const };
    }
    if (signal.aborted || humanDecision.action === "reject") {
      const decision: FirewallDecision = { outcome: "human_rejected", ...evidence };
      await record(deps, attemptId, requestHash, decision);
      return deny(decision, attemptId, requestHash);
    }
    if (humanDecision.action === "edit") {
      const decision: FirewallDecision = { outcome: "human_edited", ...evidence };
      if (!(await record(deps, attemptId, requestHash, decision))) {
        return deny(gateError(deps, "unavailable"), attemptId, null);
      }
      lastEdited = deny(decision, attemptId, requestHash);
      pending = humanDecision.replacement;
      continue;
    }
    return approve(deps, { outcome: "human_approved", ...evidence }, candidate, attemptId, requestHash);
  }

  return lastEdited ?? deny({ outcome: "invalid_request" }, randomUUID(), null);
}

async function approve(
  deps: ScreenDeps,
  decision: Extract<FirewallDecision, { outcome: "human_approved" | "auto_approved" }>,
  candidate: ReturnType<typeof normalizeRequest>,
  attemptId: string,
  requestHash: string,
): Promise<ScreenOutcome> {
  const approved = deps.approvals.seal(candidate, attemptId, requestHash);
  const recorded = await record(deps, attemptId, requestHash, decision);
  if (!recorded) {
    deps.approvals.revoke(requestHash);
    return deny(gateError(deps, "unavailable"), attemptId, null);
  }
  return allow(decision, approved, attemptId, requestHash);
}

async function record(
  deps: ScreenDeps,
  attemptId: string,
  requestHash: string | null,
  decision: FirewallDecision,
): Promise<boolean> {
  try {
    await deps.ledger.append({
      attemptId,
      mode: deps.mode,
      requestHash,
      event: { kind: "decision", decision },
    });
    return true;
  } catch {
    return false;
  }
}

function gateError(deps: ScreenDeps, reason: "unavailable" | "aborted" | "timeout"): FirewallDecision {
  return { outcome: "gate_error", provider: deps.providerId, reason };
}

function deny(decision: FirewallDecision, attemptId: string, requestHash: string | null): ScreenOutcome {
  if (decision.outcome === "human_approved" || decision.outcome === "auto_approved") {
    throw new Error("An approval cannot be recorded as a denial.");
  }
  return { result: { decision }, attemptId, requestHash };
}

function allow(
  decision: Extract<FirewallDecision, { outcome: "human_approved" | "auto_approved" }>,
  request: ApprovedOracleRequest,
  attemptId: string,
  requestHash: string,
): ScreenOutcome {
  return { result: { decision, request }, attemptId, requestHash };
}
