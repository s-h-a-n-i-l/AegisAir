import { requireLocalModel } from "../src/providers/local-check.js";
import { createLoopbackTransport } from "../src/transport/http.js";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ollamaMissingInstructions, ollamaStoppedInstructions, readModels, selectProfile } from "../src/config/load.js";
import { ProfileNameSchema } from "../src/types/config.js";
import { parseLoose } from "../src/agent/tool_repair.js";

const TAGS_URL = "http://127.0.0.1:11434/api/tags";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function command(binary: string, args: string[]): { ok: boolean; stdout: string } {
  const result = spawnSync(binary, args, { encoding: "utf8" });
  if (result.error) return { ok: false, stdout: "" };
  return { ok: result.status === 0, stdout: result.stdout ?? "" };
}

async function main(): Promise<void> {
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(major) || major < 24) fail("Node.js 24 or newer is required.");

  const pnpm = process.platform === "win32"
    ? command("cmd.exe", ["/d", "/c", "pnpm.cmd --version"])
    : command("pnpm", ["--version"]);
  if (!pnpm.ok) {
    process.stderr.write("pnpm was not found. Install it from https://pnpm.io/installation and run pnpm install.\n");
  } else {
    process.stdout.write(`pnpm ${pnpm.stdout.trim()}\n`);
  }

  const ollama = command("ollama", ["--version"]);
  if (!ollama.ok) fail(ollamaMissingInstructions());

  let tags: { models?: { name?: string }[] };
  try {
    const response = await fetch(TAGS_URL, { redirect: "error", signal: AbortSignal.timeout(5_000) });
    if (!response.ok) fail(ollamaStoppedInstructions());
    tags = await response.json() as { models?: { name?: string }[] };
  } catch {
    fail(ollamaStoppedInstructions());
  }

  const models = await readModels();
  const requestedProfile = arg("--profile");
  const profile = requestedProfile
    ? ProfileNameSchema.parse(requestedProfile)
    : selectProfile(os.totalmem(), models);
  if (profile === "custom" && !arg("--model")) {
    fail("The custom profile needs --model.");
  }
  const base = profile === "custom"
    ? { provider: "ollama" as const, url: "http://127.0.0.1:11434", model: arg("--model") ?? "" }
    : models.profiles[profile].local;
  const model = arg("--model") ?? base.model;
  const names = (tags.models ?? []).map((item) => item.name ?? "");
  const present = names.some(name => name === model || name === `${model}:latest`);
  if (!present) {
    process.stdout.write(`Pulling ${model}. This is the only download, and progress is shown below.\n`);
    const code = await pull(model);
    if (code !== 0) fail(`ollama pull ${model} failed.`);
  } else {
    process.stdout.write(`Model ${model} is already local. Skipping download.\n`);
  }

  await requireLocalModel(base.url, model, createLoopbackTransport(base.url), 15000);
  await smoke(base.url, model);
  const ramGiB = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const saved = {
    profile,
    ramGiB,
    local: { provider: "ollama", url: base.url, model },
    smoke: { chat: true, toolCall: true },
    savedAt: new Date().toISOString(),
  };
  const directory = path.join(process.cwd(), ".airgap");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "local-config.json"), `${JSON.stringify(saved, null, 2)}\n`, "utf8");
  process.stdout.write(`Saved .airgap/local-config.json for ${profile} (${model}).\n`);
}

function pull(model: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("ollama", ["pull", model], { stdio: "inherit" });
    child.on("error", () => resolve(1));
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function smoke(base: string, model: string): Promise<void> {
  const chat = await post(`${base}/v1/chat/completions`, {
    model,
    stream: false,
    messages: [{ role: "user", content: "Reply with the single word pong." }],
  });
  if (!chat.ok) fail("The local chat smoke test failed.");
  const tool = await post(`${base}/v1/chat/completions`, {
    model,
    stream: false,
    messages: [{ role: "user", content: "Call the ping tool with nonce set to ok." }],
    tools: [{
      type: "function",
      function: {
        name: "ping",
        parameters: {
          type: "object",
          properties: { nonce: { type: "string" } },
          required: ["nonce"],
        },
      },
    }],
  });
  if (!tool.ok) fail("The local tool-call smoke test failed.");
  const body = await tool.json() as {
    choices?: { message?: { content?: string; tool_calls?: { function?: { name?: string; arguments?: unknown } }[] } }[];
  };
  const message = body.choices?.[0]?.message;
  const call = message?.tool_calls?.[0]?.function ?? parseLoose(message?.content ?? "");
  if (!call || typeof call !== "object") fail("Expected a ping tool call.");
  const step = "call" in call ? call.call : call;
  if (!step || typeof step !== "object" || !("name" in step) || step.name !== "ping") fail("Expected a ping tool call.");
  const raw = "arguments" in step ? step.arguments : "input" in step ? step.input : null;
  const args = typeof raw === "string" ? parseLoose(raw) : raw;
  if (!args || typeof args !== "object" || !("nonce" in args) || args.nonce !== "ok") fail("Invalid ping arguments.");
}

function post(url: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ...body, reasoning_effort: "none", temperature: 0 }),
  });
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Setup failed."}\n`);
  process.exitCode = 1;
});
