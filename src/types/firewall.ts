import { z } from "zod";
import { GateProviderIdSchema } from "./config.js";

// The entire model-visible oracle request. Parsing is not authorization.
export const OracleRequestSchema = z.strictObject({
  abstract_question: z.string().regex(/\S/),
  minimal_synthetic_example: z.string().regex(/\S/).optional(),
});
export type OracleRequest = z.infer<typeof OracleRequestSchema>;
declare const approved: unique symbol;
export type ApprovedOracleRequest = Readonly<OracleRequest> & { readonly [approved]: true };

export const OracleResponseSchema = z.strictObject({ answer: z.string().regex(/\S/) });
export type OracleResponse = z.infer<typeof OracleResponseSchema>;

export const FindingKindSchema = z.enum([
  "secret", "pii", "high_entropy", "file_path", "deny_term", "workspace_identifier",
]);
export type FindingKind = z.infer<typeof FindingKindSchema>;

const deterministicFailures = [
  z.strictObject({ status: z.literal("block"), findings: z.array(FindingKindSchema).nonempty() }),
  z.strictObject({
    status: z.literal("error"),
    reason: z.enum(["deny_list_unavailable", "index_unavailable", "scan_failed"]),
  }),
] as const;
export const DeterministicResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("pass") }),
  ...deterministicFailures,
]);
export type DeterministicResult = z.infer<typeof DeterministicResultSchema>;

export interface WorkspaceIndex {
  readonly identifiers: ReadonlySet<string>;
  readonly symbols: ReadonlySet<string>;
}

export const GATE_THRESHOLDS = {
  contains_proprietary_ip: 0.05,
  contains_identifiable_entity_or_pii: 0.05,
  requires_frontier_reasoning: 0.45,
} as const;

const probability = z.number().min(0).max(1);
export const GateScoresSchema = z.strictObject({
  contains_proprietary_ip: probability,
  contains_identifiable_entity_or_pii: probability,
  requires_frontier_reasoning: probability,
});
export type GateScores = z.infer<typeof GateScoresSchema>;

export const GateErrorSchema = z.enum([
  "timeout", "aborted", "unavailable", "invalid_response", "provider_error",
]);
export type GateError = z.infer<typeof GateErrorSchema>;

// A provider supplies evidence, never an approval or a policy override.
export const GateResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("scored"), scores: GateScoresSchema }),
  z.strictObject({ status: z.literal("error"), reason: GateErrorSchema }),
]);
export type GateResult = z.infer<typeof GateResultSchema>;

export const HumanDecisionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve") }),
  z.strictObject({ action: z.literal("edit"), replacement: OracleRequestSchema }),
  z.strictObject({ action: z.literal("reject") }),
]);
export type HumanDecision = z.infer<typeof HumanDecisionSchema>;

const evidence = { provider: GateProviderIdSchema, scores: GateScoresSchema };
export const FirewallDecisionSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("blocked_offline") }),
  z.strictObject({ outcome: z.literal("invalid_request") }),
  z.strictObject({
    outcome: z.literal("deterministic_block"),
    result: z.discriminatedUnion("status", deterministicFailures),
  }),
  z.strictObject({
    outcome: z.literal("gate_error"), provider: GateProviderIdSchema, reason: GateErrorSchema,
  }),
  z.strictObject({ outcome: z.literal("risk_block"), ...evidence }),
  z.strictObject({ outcome: z.literal("return_local"), ...evidence }),
  z.strictObject({ outcome: z.literal("human_rejected"), ...evidence }),
  z.strictObject({ outcome: z.literal("human_edited"), ...evidence }),
  z.strictObject({ outcome: z.literal("human_approved"), ...evidence }),
  z.strictObject({ outcome: z.literal("auto_approved"), ...evidence }),
]);
export type FirewallDecision = z.infer<typeof FirewallDecisionSchema>;

export type FirewallResult =
  | {
      decision: Extract<FirewallDecision, { outcome: "human_approved" | "auto_approved" }>;
      request: ApprovedOracleRequest;
    }
  | {
      decision: Exclude<FirewallDecision, { outcome: "human_approved" | "auto_approved" }>;
      request?: never;
    };
