import { AirGapViolationError } from "../errors.js";
import { AuditLedger } from "../audit/ledger.js";
import { canonicalJson, sha256 } from "../audit/canonical.js";
import { OracleRequestSchema, type ApprovedOracleRequest, type OracleRequest } from "../types/firewall.js";

export function normalizeRequest(request: OracleRequest): OracleRequest {
  return OracleRequestSchema.parse({
    abstract_question: request.abstract_question,
    ...(request.minimal_synthetic_example !== undefined
      ? { minimal_synthetic_example: request.minimal_synthetic_example }
      : {}),
  });
}

export function hashOracleRequest(request: OracleRequest): string {
  return sha256(canonicalJson(normalizeRequest(request)));
}

interface Seal {
  attemptId: string;
  requestHash: string;
  request: OracleRequest;
}

/** Single-use binding between an immutable candidate and a durable decision. */
export class ApprovalStore {
  private readonly pending = new Map<string, Seal>();

  seal(request: OracleRequest, attemptId: string, requestHash: string): ApprovedOracleRequest {
    const normalized = normalizeRequest(request);
    const hash = hashOracleRequest(normalized);
    if (hash !== requestHash) {
      throw new AirGapViolationError("Approval digest does not match the candidate.");
    }
    this.pending.set(hash, { attemptId, requestHash: hash, request: normalized });
    return Object.freeze(normalized) as ApprovedOracleRequest;
  }

  revoke(requestHash: string): void {
    this.pending.delete(requestHash);
  }

  async consume(request: OracleRequest, ledger: AuditLedger): Promise<{ attemptId: string; requestHash: string }> {
    const normalized = normalizeRequest(request);
    const hash = hashOracleRequest(normalized);
    const record = this.pending.get(hash);
    if (!record || record.request !== request) {
      throw new AirGapViolationError("Oracle approval is missing or already used.");
    }
    // Claim the immutable approval before the first await, including on I/O failure.
    this.pending.delete(hash);
    const entries = await ledger.readAll();
    const decision = entries.find(
      (entry) => entry.attemptId === record.attemptId && entry.event.kind === "decision" && entry.requestHash === hash,
    );
    if (!decision || decision.event.kind !== "decision") {
      throw new AirGapViolationError("Durable approval record is missing.");
    }
    const outcome = decision.event.decision.outcome;
    if (outcome !== "human_approved" && outcome !== "auto_approved") {
      throw new AirGapViolationError("Durable approval record does not authorize a send.");
    }
    return { attemptId: record.attemptId, requestHash: hash };
  }
}
