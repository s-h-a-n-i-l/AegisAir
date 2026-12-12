import { localScenes } from "../dashboard/scenes.js";
import { requireLocalModel } from "../providers/local-check.js";
import { Command } from "commander";
import path from "node:path";
import { totalmem } from "node:os";
import { auditLogPath, openLedger, verifyAuditChain } from "../audit/ledger.js";
import { loadConfig, ollamaStoppedInstructions, type CliOverrides } from "../config/load.js";
import { emptyStats, type AgentEvent, type SessionStats } from "../agent/events.js";
import { startDashboard, type DashboardHandle } from "../dashboard/server.js";
import { WorkspaceIndexer } from "../firewall/ast_indexer.js";
import { ApprovalStore } from "../firewall/approval.js";
import { createOllamaProbGate } from "../firewall/gates/ollama_prob_gate.js";
import { CLEF_MODEL, createClefGate } from "../firewall/gates/systemone_clef.js";
import { OllamaLocalProvider } from "../providers/ollama.js";
import { FrontierOracle } from "../providers/oracle.js";
import { createLoopbackTransport } from "../transport/http.js";
import { openWorkspace } from "../tools/registry.js";
import type { AgentConfig } from "../types/config.js";
import type { AgentDeps } from "../agent/loop.js";
import { runRepl } from "./repl.js";

export async function main(argv: string[] = process.argv): Promise<void> {
  if (argv[2] === "verify-audit") {
    await verifyCommand(argv.slice(3));
    return;
  }
  const program = new Command();
  program
    .name("aegis")
    .description("Local agent with a two-stage egress firewall")
    .option("-w, --workspace <path>", "workspace root")
    .option("--posture <mode>", "strict-airgap | virtual-airgap | hybrid-auto")
    .option("--mode <mode>", "alias of --posture")
    .option("--read-only", "disable file changes and shell commands")
    .option("--offline", "force strict-airgap")
    .option("--profile <name>", "hardware profile")
    .option("--auto-approve-safe", "approve after both machine checks")
    .option("--ui", "start the local inspector")
    .option("--local-provider <id>")
    .option("--local-url <url>")
    .option("--local-model <model>")
    .option("--gate-provider <id>")
    .option("--clef-url <url>")
    .option("--oracle-url <url>")
    .option("--oracle-model <model>")
    .option("--timeout-ms <ms>")
    .action(async (opts: Record<string, unknown>) => {
      await runSession(cliFrom(opts), opts["readOnly"] === true);
    });
  await program.parseAsync(argv);
}

async function verifyCommand(argv: string[]): Promise<void> {
  let workspace = process.cwd();
  const positional: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? "";
    if (token === "--workspace" || token === "-w") {
      workspace = argv[index + 1] ?? workspace;
      index += 1;
      continue;
    }
    if (token.startsWith("--workspace=")) {
      workspace = token.slice("--workspace=".length);
      continue;
    }
    if (token === "--") continue;
    positional.push(token);
  }
  const file = positional[0] ?? path.join(workspace, ".airgap", "egress-audit.jsonl");
  const result = await verifyAuditChain(file);
  if (!result.valid) {
    process.stderr.write(`audit invalid at line ${result.line}: ${result.reason}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`audit ok entries=${result.entries} head=${result.head}\n`);
}

function cliFrom(opts: Record<string, unknown>): CliOverrides {
  const cli: CliOverrides = {};
  const take = (key: "workspace" | "posture" | "mode" | "profile" | "localProvider" | "localUrl" | "localModel" | "gateProvider" | "clefUrl" | "oracleUrl" | "oracleModel" | "timeoutMs", from: string) => {
    const value = opts[from];
    if (typeof value === "string" && value.trim().length > 0) cli[key] = value.trim();
  };
  take("workspace", "workspace");
  take("posture", "posture");
  take("mode", "mode");
  take("profile", "profile");
  take("localProvider", "localProvider");
  take("localUrl", "localUrl");
  take("localModel", "localModel");
  take("gateProvider", "gateProvider");
  take("clefUrl", "clefUrl");
  take("oracleUrl", "oracleUrl");
  take("oracleModel", "oracleModel");
  take("timeoutMs", "timeoutMs");
  if (opts["offline"] === true) cli.offline = true;
  if (opts["autoApproveSafe"] === true) cli.autoApproveSafe = true;
  if (opts["ui"] === true) cli.ui = true;
  return cli;
}

async function runSession(cli: CliOverrides, readOnly: boolean): Promise<void> {
  // A fresh laptop has no Oracle configured. Require operator opt-in to online modes.
  if (!cli.posture && !cli.mode && !cli.autoApproveSafe && !cli.oracleUrl &&
      !process.env["AEGISAIR_MODE"] && !process.env["AEGISAIR_ORACLE_URL"]) {
    cli.offline = true;
  }
  const config = await loadConfig({ cli, env: process.env, cwd: process.cwd(), ramBytes: totalmem() });
  const loopback = createLoopbackTransport(config.local.url);
  try {
    await probeOllama(config, loopback);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Local backend is unavailable."}\n`);
    process.stderr.write(`${ollamaStoppedInstructions()}\n`);
    process.exitCode = 1;
    return;
  }
  await requireLocalModel(config.local.url, config.local.model, loopback, config.timeoutMs);
  const stats = emptyStats();
  let dashboard: DashboardHandle | undefined;
  const deps = await buildDeps(config, loopback, stats, event => dashboard?.publish(event));
  dashboard = config.ui.enabled
    ? await startDashboard({
        workspaceRoot: config.workspaceRoot,
        posture: config.mode,
        profile: config.profile,
        localModel: config.local.model,
        generateScene: localScenes(config.local.url, config.local.model, loopback),
        gateModel: config.mode === "strict-airgap" ? null :
          config.gate.provider === "systemone-clef" ? CLEF_MODEL : config.local.model,
        ledger: deps.ledger,
        oracleModel: config.mode === "strict-airgap" ? null : config.oracle.model,
        stats,
      })
    : undefined;
  if (dashboard) process.stdout.write(`inspector http://127.0.0.1:${dashboard.port}/\n`);
  try {
    await runRepl({ ...deps, readOnly });
  } finally {
    if (dashboard) await dashboard.close();
  }
}

async function probeOllama(config: AgentConfig, transport: ReturnType<typeof createLoopbackTransport>): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.timeoutMs, 5_000));
  try {
    const response = await transport({
      url: new URL("/api/tags", config.local.url).toString(),
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller.signal,
      timeoutMs: Math.min(config.timeoutMs, 5_000),
    });
    if (response.status !== 200) throw new Error("Ollama did not return a tag list.");
  } finally {
    clearTimeout(timer);
  }
}

async function buildDeps(
  config: AgentConfig,
  loopback: ReturnType<typeof createLoopbackTransport>,
  stats: SessionStats,
  onEvent: ((event: AgentEvent) => void) | undefined,
): Promise<AgentDeps> {
  const local = new OllamaLocalProvider({
    model: config.local.model,
    url: config.local.url,
    transport: loopback,
    timeoutMs: config.timeoutMs,
    onUsage: (usage) => {
      stats.localCalls += 1;
      stats.promptTokens += usage.promptTokens;
      stats.completionTokens += usage.completionTokens;
      stats.latencyMs += usage.latencyMs;
    },
  });
  const gate = config.mode === "strict-airgap"
    ? null
    : config.gate.provider === "ollama-prob-gate"
      ? createOllamaProbGate({
          url: config.local.url,
          model: config.local.model,
          transport: loopback,
          timeoutMs: config.timeoutMs,
        })
      : createClefGate({
          url: config.gate.url,
          transport: createLoopbackTransport(config.gate.url),
          timeoutMs: config.timeoutMs,
        });
  const ledger = await openLedger(auditLogPath(config.workspaceRoot), {
    emit(event) {
      if (event.kind === "egress") onEvent?.({ kind: "ledger", sequence: event.entry.sequence });
    },
  });
  const approvals = new ApprovalStore();
  const oracle = config.mode === "strict-airgap"
    ? null
    : new FrontierOracle({
        mode: config.mode,
        url: config.oracle.url,
        model: config.oracle.model,
        timeoutMs: config.timeoutMs,
        ledger,
        approvals,
        onOutbound(text, status) {
          const bytes = Buffer.byteLength(text);
          stats.egressBytes += bytes;
          stats.egressTokens += Math.ceil(bytes / 4);
          onEvent?.({ kind: "outbound", text, status });
        },
      });
  return {
    mode: config.mode,
    profile: config.profile,
    workspaceRoot: config.workspaceRoot,
    jail: await openWorkspace(config.workspaceRoot),
    local,
    timeoutMs: config.timeoutMs,
    indexer: new WorkspaceIndexer(config.workspaceRoot),
    ledger,
    approvals,
    gate,
    oracle,
    human: { async decide() { return { action: "reject" }; } },
    providerId: config.mode === "strict-airgap" ? "ollama-prob-gate" : config.gate.provider,
    stats,
    ...(onEvent ? { onEvent } : {}),
  };
}
