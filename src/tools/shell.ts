import { spawn, spawnSync } from "node:child_process";
import type { ToolInput, ToolOutput } from "../types/agent.js";
import { ShellDenied, ShellTimeout } from "./errors.js";
import { PathEscapeError, type WorkspaceJail } from "./jail.js";

export const MAX_SHELL_OUTPUT = 16_000;

const MUTATING =
  /\b(?:rm|rmdir|del|erase|mv|move|cp|copy|ren|rename|mkdir|rd|chmod|chown|kill|taskkill|curl|wget|ssh|scp|nc|ncat|Invoke-WebRequest|iwr|Invoke-RestMethod|Remove-Item|Set-Content|Add-Content|Out-File|Clear-Content|git\s+(?:commit|push|reset|checkout|clean)|npm\s+(?:publish|install)|pnpm\s+(?:publish|add|install))\b|>/;

const SECRET_FILE = /\.env\b|\.airgap\b|id_rsa|\.pem\b|credentials\.json/i;

export interface ShellRunRequest {
  command: string;
  cwd: string;
  signal: AbortSignal;
  env: NodeJS.ProcessEnv;
}

export interface ShellRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type ShellRunner = (request: ShellRunRequest) => Promise<ShellRunResult>;

export interface ShellOptions {
  timeoutMs: number;
  signal: AbortSignal;
  confirm?: (command: string) => Promise<boolean>;
  runner?: ShellRunner;
  isolationAvailable?: boolean;
}

export function commandNeedsConfirmation(command: string): boolean {
  return MUTATING.test(command);
}

export function detectShellIsolation(): boolean {
  const binary = process.platform === "linux" ? "bwrap" : process.platform === "darwin" ? "sandbox-exec" : null;
  if (!binary) return false;
  const found = spawnSync("which", [binary], { encoding: "utf8" });
  return found.status === 0;
}

export async function runShellCommand(
  jail: WorkspaceJail,
  input: ToolInput<"run_shell">,
  options: ShellOptions,
): Promise<{ result: ToolOutput<"run_shell">; mutated: boolean }> {
  const cwd = await jail.resolve(input.cwd ?? ".");
  if (SECRET_FILE.test(input.command)) throw new PathEscapeError();
  if (commandNeedsConfirmation(input.command)) {
    if (!options.confirm) {
      throw new ShellDenied("Mutating commands require confirmation.");
    }
    const allowed = await options.confirm(input.command);
    if (!allowed) throw new ShellDenied("Command was not confirmed.");
  }

  const isolated = options.isolationAvailable ?? detectShellIsolation();
  const runner = options.runner;
  if (!runner && !isolated) {
    throw new ShellDenied("OS-enforced shell isolation is unavailable.");
  }

  const timeoutMs = Math.min(input.timeoutMs ?? options.timeoutMs, options.timeoutMs);
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const executor = runner ?? ((request: ShellRunRequest) => spawnIsolated(request, jail.root));
    const result = await raceAbort(
      controller.signal,
      executor({
        command: input.command,
        cwd,
        signal: controller.signal,
        env: scrubEnv(),
      }),
    );
    const stdout = cap(result.stdout);
    const stderr = cap(result.stderr);
    return {
      mutated: commandNeedsConfirmation(input.command),
      result: {
        exitCode: result.exitCode,
        stdout: stdout.text,
        stderr: stderr.text,
        truncated: stdout.truncated || stderr.truncated,
      },
    };
  } catch (error) {
    if (error instanceof ShellDenied || error instanceof ShellTimeout || error instanceof PathEscapeError) throw error;
    if (controller.signal.aborted) throw new ShellTimeout();
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", onAbort);
  }
}

function raceAbort(signal: AbortSignal, pending: Promise<ShellRunResult>): Promise<ShellRunResult> {
  if (signal.aborted) return Promise.reject(new ShellTimeout());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new ShellTimeout());
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function cap(text: string): { text: string; truncated: boolean } {
  if (text.length <= MAX_SHELL_OUTPUT) return { text, truncated: false };
  return { text: text.slice(0, MAX_SHELL_OUTPUT), truncated: true };
}

function scrubEnv(): NodeJS.ProcessEnv {
  const keep = ["PATH", "Path", "PATHEXT", "SYSTEMROOT", "SystemRoot", "COMSPEC", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "LC_ALL", "WINDIR"];
  const env: NodeJS.ProcessEnv = {};
  for (const key of keep) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

async function spawnIsolated(request: ShellRunRequest, root: string): Promise<ShellRunResult> {
  if (process.platform === "linux") return spawnCaptured("bwrap", bwrapArgs(request, root), request);
  if (process.platform === "darwin") return spawnCaptured("sandbox-exec", darwinArgs(request, root), request);
  throw new ShellDenied("OS-enforced shell isolation is unavailable.");
}

function bwrapArgs(request: ShellRunRequest, root: string): string[] {
  return [
    "--unshare-net",
    "--unshare-pid",
    "--die-with-parent",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--tmpfs",
    "/tmp",
    "--ro-bind",
    "/usr",
    "/usr",
    "--bind",
    root,
    root,
    "--chdir",
    request.cwd,
    "--",
    "sh",
    "-c",
    request.command,
  ];
}

function darwinArgs(request: ShellRunRequest, root: string): string[] {
  const profile = [
    "(version 1)",
    "(deny default)",
    "(allow process-exec)",
    "(allow process-fork)",
    "(allow file-read*)",
    "(allow signal (target self))",
    `(allow file-write* (subpath ${JSON.stringify(root)}))`,
    "(deny network*)",
  ].join("\n");
  return ["-p", profile, "sh", "-c", request.command];
}

function spawnCaptured(binary: string, args: string[], request: ShellRunRequest): Promise<ShellRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd: request.cwd,
      env: request.env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    const kill = () => {
      if (child.pid) killTree(child.pid);
      else child.kill("SIGKILL");
    };
    if (request.signal.aborted) kill();
    else request.signal.addEventListener("abort", kill, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    });
  });
}

function killTree(pid: number): void {
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    return;
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // The process already exited.
  }
}
