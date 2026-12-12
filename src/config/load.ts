import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AgentConfigSchema,
  DecisionGateConfigSchema,
  LocalModelConfigSchema,
  ModelsConfigSchema,
  ProfileNameSchema,
  SecurityModeSchema,
  type AgentConfig,
  type DecisionGateConfig,
  type GateProviderId,
  type LocalModelConfig,
  type ModelsConfig,
  type ProfileName,
  type SecurityMode,
} from "../types/config.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface CliOverrides {
  workspace?: string;
  posture?: string;
  mode?: string;
  offline?: boolean;
  profile?: string;
  autoApproveSafe?: boolean;
  ui?: boolean;
  localProvider?: string;
  localUrl?: string;
  localModel?: string;
  gateProvider?: string;
  clefUrl?: string;
  oracleUrl?: string;
  oracleModel?: string;
  timeoutMs?: string;
}

export function modelsConfigPath(): string {
  return fileURLToPath(new URL("../../config/models.json", import.meta.url));
}

export async function readModels(modelsPath = modelsConfigPath()): Promise<ModelsConfig> {
  const raw = JSON.parse(await readFile(modelsPath, "utf8")) as unknown;
  return ModelsConfigSchema.parse(raw);
}

export function selectProfile(ramBytes: number, models: ModelsConfig): Exclude<ProfileName, "custom"> {
  const gib = ramBytes / 1024 ** 3;
  const names = ["laptop-lite", "laptop-standard", "workstation-32g"] as const;
  for (const name of names) {
    const range = models.profiles[name].ramGiB;
    const max = range.maxExclusive;
    if (gib >= range.minInclusive && (max === undefined || gib < max)) return name;
  }
  return models.defaultProfile === "custom" ? "laptop-standard" : models.defaultProfile;
}

export function ollamaMissingInstructions(): string {
  const common = [
    "The ollama CLI is not on PATH, so AegisAir cannot use the local model.",
    "No model was downloaded.",
  ];
  if (process.platform === "win32") {
    return [...common, "Windows: winget install Ollama.Ollama", "or download https://ollama.com/download/windows", "Then start Ollama and rerun setup."].join("\n");
  }
  if (process.platform === "darwin") {
    return [...common, "macOS: brew install ollama", "Then open the Ollama app or run: brew services start ollama"].join("\n");
  }
  return [...common, "Linux: curl -fsSL https://ollama.com/install.sh | sh", "Then run: systemctl --user start ollama"].join("\n");
}

export function ollamaStoppedInstructions(): string {
  const lines = ["Ollama did not answer http://localhost:11434/api/tags."];
  if (process.platform === "win32") {
    lines.push("Windows: start Ollama from the Start menu, or run `ollama serve` in a terminal.");
  } else if (process.platform === "darwin") {
    lines.push("macOS: open the Ollama app, or run `brew services start ollama`.");
  } else {
    lines.push("Linux: run `systemctl --user start ollama` or `ollama serve`.");
  }
  lines.push("AegisAir will not substitute another backend.");
  return lines.join("\n");
}

function nonempty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function fromEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  return nonempty(env[key]);
}

export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

async function readDotEnv(filePath: string): Promise<Record<string, string>> {
  try {
    return parseDotEnv(await readFile(filePath, "utf8"));
  } catch {
    return {};
  }
}

function layerEnv(base: NodeJS.ProcessEnv, overlay: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (value !== undefined) next[key] = value;
  }
  return next;
}

function parseTimeout(value: string | undefined): number {
  if (value === undefined) return 30_000;
  if (!/^\d+$/.test(value)) throw new ConfigError("AEGISAIR_TIMEOUT_MS must be a positive integer.");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 2_147_483_647) {
    throw new ConfigError("AEGISAIR_TIMEOUT_MS must be a positive integer.");
  }
  return parsed;
}

function parseMode(value: string | undefined): SecurityMode {
  const parsed = SecurityModeSchema.safeParse(value ?? "virtual-airgap");
  if (!parsed.success) {
    throw new ConfigError("Mode must be strict-airgap, virtual-airgap, or hybrid-auto.");
  }
  return parsed.data;
}

function parseProfile(value: string): ProfileName {
  const parsed = ProfileNameSchema.safeParse(value);
  if (!parsed.success) throw new ConfigError(`Unknown profile "${value}".`);
  return parsed.data;
}

function parseUi(value: string | undefined, cli: boolean | undefined): boolean {
  if (cli !== undefined) return cli;
  if (value === undefined) return false;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new ConfigError("AEGISAIR_UI must be true or false.");
}

export async function loadConfig(options: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  cli?: CliOverrides;
  ramBytes?: number;
  modelsPath?: string;
} = {}): Promise<AgentConfig> {
  const cli = options.cli ?? {};
  const cwd = options.cwd ?? process.cwd();
  const workspaceInput = cli.workspace ?? cwd;
  let workspaceRoot: string;
  try {
    workspaceRoot = await realpath(workspaceInput);
    const info = await stat(workspaceRoot);
    if (!info.isDirectory()) throw new ConfigError("Workspace must be a directory.");
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError("Workspace directory is not available.");
  }

  const dotenv = await readDotEnv(path.join(workspaceRoot, ".env"));
  const processEnv = options.env ?? process.env;
  const env: NodeJS.ProcessEnv = { ...dotenv, ...processEnv };
  const cliEnv = layerEnv(env, {
    AEGISAIR_PROFILE: cli.profile,
    AEGISAIR_MODE: cli.posture ?? cli.mode,
    AEGISAIR_TIMEOUT_MS: cli.timeoutMs,
    AEGISAIR_LOCAL_PROVIDER: cli.localProvider,
    AEGISAIR_LOCAL_URL: cli.localUrl,
    AEGISAIR_LOCAL_MODEL: cli.localModel,
    AEGISAIR_GATE_PROVIDER: cli.gateProvider,
    AEGISAIR_CLEF_URL: cli.clefUrl,
    AEGISAIR_ORACLE_URL: cli.oracleUrl,
    AEGISAIR_ORACLE_MODEL: cli.oracleModel,
  });

  const models = await readModels(options.modelsPath);
  const explicitProfile = fromEnv(cliEnv, "AEGISAIR_PROFILE");
  const profile = explicitProfile
    ? parseProfile(explicitProfile)
    : selectProfile(options.ramBytes ?? 16 * 1024 ** 3, models);

  let mode = parseMode(fromEnv(cliEnv, "AEGISAIR_MODE"));
  if (cli.offline) mode = "strict-airgap";
  if (cli.autoApproveSafe && mode !== "strict-airgap") mode = "hybrid-auto";

  const localOverrides: { provider?: string; url?: string; model?: string } = {};
  const localProvider = fromEnv(cliEnv, "AEGISAIR_LOCAL_PROVIDER");
  const localUrl = fromEnv(cliEnv, "AEGISAIR_LOCAL_URL");
  const localModel = fromEnv(cliEnv, "AEGISAIR_LOCAL_MODEL");
  if (localProvider) localOverrides.provider = localProvider;
  if (localUrl) localOverrides.url = localUrl;
  if (localModel) localOverrides.model = localModel;
  const local = resolveLocal(profile, models, localOverrides);
  if (local.provider !== "ollama") {
    throw new ConfigError(
      `Local provider "${local.provider}" has no adapter. Refusing to substitute another backend.`,
    );
  }

  const timeoutMs = parseTimeout(fromEnv(cliEnv, "AEGISAIR_TIMEOUT_MS"));
  const ui = {
    enabled: parseUi(fromEnv(cliEnv, "AEGISAIR_UI"), cli.ui),
    host: "127.0.0.1" as const,
    port: 4310 as const,
  };

  if (mode === "strict-airgap") {
    return AgentConfigSchema.parse({
      mode,
      workspaceRoot,
      profile,
      local,
      timeoutMs,
      ui,
    });
  }

  const gateOverrides: { gate?: string; clefUrl?: string } = {};
  const gateName = fromEnv(cliEnv, "AEGISAIR_GATE_PROVIDER");
  const clefUrl = fromEnv(cliEnv, "AEGISAIR_CLEF_URL");
  if (gateName) gateOverrides.gate = gateName;
  if (clefUrl) gateOverrides.clefUrl = clefUrl;
  const gate = resolveGate(profile, models, local, gateOverrides);
  const oracleUrl = fromEnv(cliEnv, "AEGISAIR_ORACLE_URL");
  const oracleModel = fromEnv(cliEnv, "AEGISAIR_ORACLE_MODEL");
  if (!oracleUrl || !oracleModel) {
    throw new ConfigError("Online mode requires AEGISAIR_ORACLE_URL and AEGISAIR_ORACLE_MODEL. There is no default destination.");
  }
  let oracle: { url: string; model: string };
  try {
    oracle = { url: oracleUrl, model: oracleModel };
    AgentConfigSchema.parse({
      mode,
      workspaceRoot,
      profile,
      local,
      timeoutMs,
      ui,
      gate,
      oracle,
    });
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError("AEGISAIR_ORACLE_URL must be an https URL without embedded credentials.");
  }
  return AgentConfigSchema.parse({
    mode,
    workspaceRoot,
    profile,
    local,
    timeoutMs,
    ui,
    gate,
    oracle,
  });
}

function resolveLocal(
  profile: ProfileName,
  models: ModelsConfig,
  overrides: { provider?: string; url?: string; model?: string },
): LocalModelConfig {
  if (profile === "custom") {
    if (!overrides.provider || !overrides.url || !overrides.model) {
      throw new ConfigError(
        "The custom profile requires AEGISAIR_LOCAL_PROVIDER, AEGISAIR_LOCAL_URL, and AEGISAIR_LOCAL_MODEL.",
      );
    }
    const parsed = LocalModelConfigSchema.safeParse({
      provider: overrides.provider,
      url: overrides.url,
      model: overrides.model,
    });
    if (!parsed.success) throw new ConfigError("Custom local model settings are invalid.");
    return parsed.data;
  }
  const base = models.profiles[profile].local;
  const parsed = LocalModelConfigSchema.safeParse({
    provider: overrides.provider ?? base.provider,
    url: overrides.url ?? base.url,
    model: overrides.model ?? base.model,
  });
  if (!parsed.success) {
    throw new ConfigError("Local model URL must be literal loopback (127.0.0.1 or [::1]).");
  }
  return parsed.data;
}

function resolveGate(
  profile: ProfileName,
  models: ModelsConfig,
  local: LocalModelConfig,
  overrides: { gate?: string; clefUrl?: string },
): DecisionGateConfig {
  const profileGate: GateProviderId | undefined = profile === "custom" ? undefined : models.profiles[profile].gate;
  const gateName = overrides.gate ?? profileGate;
  if (!gateName) {
    throw new ConfigError("Online mode requires AEGISAIR_GATE_PROVIDER. Refusing to guess a gate.");
  }
  if (gateName === "ollama-prob-gate") {
    if (local.provider !== "ollama") {
      throw new ConfigError("ollama-prob-gate requires the ollama local provider. Refusing to substitute a gate.");
    }
    return { provider: "ollama-prob-gate" };
  }
  if (gateName === "systemone-clef") {
    if (!overrides.clefUrl) {
      throw new ConfigError("systemone-clef requires AEGISAIR_CLEF_URL on loopback. Refusing to substitute a gate.");
    }
    const parsed = DecisionGateConfigSchema.safeParse({
      provider: "systemone-clef",
      url: overrides.clefUrl,
    });
    if (!parsed.success) {
      throw new ConfigError("AEGISAIR_CLEF_URL must be a literal loopback URL.");
    }
    return parsed.data;
  }
  throw new ConfigError(`Unknown gate provider "${gateName}".`);
}
