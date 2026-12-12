import { z } from "zod";

export const SecurityModeSchema = z.enum(["strict-airgap", "virtual-airgap", "hybrid-auto"]);
export type SecurityMode = z.infer<typeof SecurityModeSchema>;

export const ProfileNameSchema = z.enum([
  "laptop-lite", "laptop-standard", "workstation-32g", "custom",
]);
export type ProfileName = z.infer<typeof ProfileNameSchema>;

export const LocalProviderIdSchema = z.enum(["ollama", "mlx", "llama.cpp", "vllm"]);
export type LocalProviderId = z.infer<typeof LocalProviderIdSchema>;
export const GateProviderIdSchema = z.enum(["ollama-prob-gate", "systemone-clef"]);
export type GateProviderId = z.infer<typeof GateProviderIdSchema>;

const LoopbackUrlSchema = z.url({
  protocol: /^https?$/,
  hostname: /^(127\.0\.0\.1|\[::1\])$/,
}).regex(/^https?:\/\/(?:127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/[^\s?#\\]*)?$/);

export const LocalModelConfigSchema = z.strictObject({
  provider: LocalProviderIdSchema,
  url: LoopbackUrlSchema,
  model: z.string().min(1),
});
export type LocalModelConfig = z.infer<typeof LocalModelConfigSchema>;

const HardwareProfileSchema = z.strictObject({
  ramGiB: z.strictObject({
    minInclusive: z.int().nonnegative(),
    maxExclusive: z.int().positive().optional(),
  }),
  local: LocalModelConfigSchema,
  gate: GateProviderIdSchema,
});
export type HardwareProfile = z.infer<typeof HardwareProfileSchema>;

export const ModelsConfigSchema = z.strictObject({
  defaultProfile: ProfileNameSchema,
  profiles: z.strictObject({
    "laptop-lite": HardwareProfileSchema,
    "laptop-standard": HardwareProfileSchema,
    "workstation-32g": HardwareProfileSchema,
    custom: z.strictObject({ source: z.literal("env-or-cli") }),
  }),
});
export type ModelsConfig = z.infer<typeof ModelsConfigSchema>;

// Credentials are resolved inside adapters, never stored in run configuration.
export const DecisionGateConfigSchema = z.discriminatedUnion("provider", [
  z.strictObject({ provider: z.literal("ollama-prob-gate") }),
  z.strictObject({ provider: z.literal("systemone-clef"), url: LoopbackUrlSchema }),
]);
export type DecisionGateConfig = z.infer<typeof DecisionGateConfigSchema>;

export const OracleConfigSchema = z.strictObject({
  url: z.url({ protocol: /^https$/ }).regex(/^https:\/\/[^/@\s?#\\]+(?:\/[^\s?#\\]*)?$/),
  model: z.string().min(1),
});
export type OracleConfig = z.infer<typeof OracleConfigSchema>;

export const InspectorConfigSchema = z.strictObject({
  enabled: z.boolean(),
  host: z.literal("127.0.0.1"),
  port: z.literal(4310),
});
export type InspectorConfig = z.infer<typeof InspectorConfigSchema>;

// Resolved configuration, after CLI/environment/default precedence.
const common = {
  workspaceRoot: z.string().min(1),
  profile: ProfileNameSchema,
  local: LocalModelConfigSchema,
  timeoutMs: z.int().positive().max(2_147_483_647),
  ui: InspectorConfigSchema,
};
const online = { ...common, gate: DecisionGateConfigSchema, oracle: OracleConfigSchema };
export const AgentConfigSchema = z.discriminatedUnion("mode", [
  z.strictObject({ ...common, mode: z.literal("strict-airgap") }),
  z.strictObject({ ...online, mode: z.literal("virtual-airgap") }),
  z.strictObject({ ...online, mode: z.literal("hybrid-auto") }),
]);
export type AgentConfig = z.infer<typeof AgentConfigSchema>;
