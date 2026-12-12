import { z } from "zod";
import { LocalMessageSchema } from "./agent.js";
import { ProfileNameSchema, SecurityModeSchema } from "./config.js";
import { FirewallDecisionSchema } from "./firewall.js";

export const Sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
export type Sha256 = z.infer<typeof Sha256Schema>;

// Metadata only. Decision and delivery are separate append-only events.
export const AuditEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("decision"), decision: FirewallDecisionSchema }),
  z.strictObject({
    kind: z.literal("delivery"),
    status: z.enum(["succeeded", "failed", "timeout", "aborted"]),
  }),
]);
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const AuditBodySchema = z.strictObject({
  version: z.literal(1),
  sequence: z.int().positive(),
  timestamp: z.iso.datetime(),
  attemptId: z.uuid(),
  mode: SecurityModeSchema,
  requestHash: Sha256Schema.nullable(),
  event: AuditEventSchema,
  previousHash: Sha256Schema,
});
export type AuditBody = z.infer<typeof AuditBodySchema>;
export const AuditEntrySchema = AuditBodySchema.extend({ hash: Sha256Schema });
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const AuditVerificationSchema = z.discriminatedUnion("valid", [
  z.strictObject({ valid: z.literal(true), entries: z.int().nonnegative(), head: Sha256Schema }),
  z.strictObject({
    valid: z.literal(false),
    line: z.int().positive(),
    reason: z.enum(["unreadable", "invalid_entry", "bad_sequence", "broken_link", "hash_mismatch"]),
  }),
]);
export type AuditVerification = z.infer<typeof AuditVerificationSchema>;

export const TraceVerificationSchema = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("tests"), callId: z.string().min(1), exitCode: z.literal(0) }),
  z.strictObject({ source: z.literal("user"), command: z.literal("/verify") }),
]);
export type TraceVerification = z.infer<typeof TraceVerificationSchema>;

// Unlike the audit, these trajectories contain sensitive local workspace data.
export const TrainingTraceSchema = z.strictObject({
  version: z.literal(1),
  traceId: z.uuid(),
  verifiedAt: z.iso.datetime(),
  profile: ProfileNameSchema,
  mode: SecurityModeSchema,
  messages: z.array(LocalMessageSchema).nonempty(),
  verification: TraceVerificationSchema,
});
export type TrainingTrace = z.infer<typeof TrainingTraceSchema>;

export const InspectorEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("egress"), entry: AuditEntrySchema }),
  z.strictObject({ kind: z.literal("trace"), trace: TrainingTraceSchema.omit({ messages: true }) }),
]);
export type InspectorEvent = z.infer<typeof InspectorEventSchema>;
