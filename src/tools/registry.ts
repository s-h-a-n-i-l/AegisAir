import { ToolCallSchema, ToolResultSchema, type ToolCall, type ToolName, type ToolResult } from "../types/agent.js";
import { ShellDenied, ShellTimeout } from "./errors.js";
import { createFile, editFile, grepSearch, listFiles, readFileWindow } from "./fs.js";
import { extractPdfText, readCsvSummary, readMarkdown } from "./docs.js";
import { runAskFrontierOracle, type OracleToolDeps } from "./frontier_oracle.js";
import { DeniedPathError, EditMismatchError, PathEscapeError, WorkspaceJail, openWorkspace } from "./jail.js";
import { runShellCommand, type ShellRunner } from "./shell.js";

export { DeniedPathError, EditMismatchError, PathEscapeError, WorkspaceJail, openWorkspace };

export interface DispatchContext {
  jail: WorkspaceJail;
  available: ReadonlySet<string>;
  timeoutMs: number;
  signal: AbortSignal;
  approveAction?: (call: ToolCall) => Promise<boolean>;
  confirmShell?: (command: string) => Promise<boolean>;
  shellRunner?: ShellRunner;
  isolationAvailable?: boolean;
  oracle?: OracleToolDeps;
  onMutation?: () => void;
}

export async function dispatchTool(call: ToolCall, ctx: DispatchContext): Promise<ToolResult> {
  const parsed = ToolCallSchema.safeParse(call);
  const id = typeof call === "object" && call !== null && "id" in call && typeof call.id === "string" && call.id.length > 0
    ? call.id
    : "unspecified";
  if (!parsed.success) {
    return failure(id, "invalid_input", "Tool input failed validation.");
  }
  if (!ctx.available.has(parsed.data.name) ||
      (parsed.data.name === "ask_frontier_oracle" && ctx.oracle?.mode === "strict-airgap")) {
    return failure(parsed.data.id, "denied", "Tool is not available in this posture.");
  }
  try {
    const action = parsed.data;
    if (ctx.approveAction && ["edit_file", "create_file", "run_shell"].includes(action.name)
        && !(await ctx.approveAction(action))) {
      return failure(id, "denied", "Action declined. Do not retry it.");
    }
    ctx.signal.throwIfAborted();
    const value = await execute(action, ctx);
    return ToolResultSchema.parse(value);
  } catch (error) {
    if (error instanceof PathEscapeError || error instanceof DeniedPathError) {
      return failure(parsed.data.id, "denied", "Path is outside the workspace jail.");
    }
    if (error instanceof ShellDenied) {
      return failure(parsed.data.id, "denied", error.message);
    }
    if (error instanceof ShellTimeout) {
      return failure(parsed.data.id, "timeout", "Command timed out.");
    }
    if (error instanceof EditMismatchError) {
      return failure(parsed.data.id, "execution_failed", "Edit requires exactly one match. The file was not changed.");
    }
    return failure(parsed.data.id, "execution_failed", "Tool execution failed.");
  }
}

async function execute(call: ToolCall, ctx: DispatchContext): Promise<unknown> {
  switch (call.name) {
    case "list_files":
      return ok(call.id, call.name, await listFiles(ctx.jail, call.input));
    case "grep_search":
      return ok(call.id, call.name, await grepSearch(ctx.jail, call.input));
    case "read_file":
      return ok(call.id, call.name, await readFileWindow(ctx.jail, call.input));
    case "create_file": {
      const output = await createFile(ctx.jail, call.input);
      ctx.onMutation?.();
      return ok(call.id, call.name, output);
    }
    case "edit_file": {
      const output = await editFile(ctx.jail, call.input);
      ctx.onMutation?.();
      return ok(call.id, call.name, output);
    }
    case "run_shell": {
      const output = await runShellCommand(ctx.jail, call.input, {
        timeoutMs: ctx.timeoutMs,
        signal: ctx.signal,
        ...(ctx.confirmShell ? { confirm: ctx.confirmShell } : {}),
        ...(ctx.shellRunner ? { runner: ctx.shellRunner } : {}),
        ...(ctx.isolationAvailable !== undefined ? { isolationAvailable: ctx.isolationAvailable } : {}),
      });
      if (output.mutated) ctx.onMutation?.();
      return ok(call.id, call.name, output.result);
    }
    case "read_markdown":
      return ok(call.id, call.name, await readMarkdown(ctx.jail, call.input));
    case "read_csv_summary":
      return ok(call.id, call.name, await readCsvSummary(ctx.jail, call.input));
    case "extract_pdf_text":
      return ok(call.id, call.name, await extractPdfText(ctx.jail, call.input));
    case "ask_frontier_oracle":
      if (!ctx.oracle) return failure(call.id, "denied", "The frontier oracle is not available in this posture.");
      return runAskFrontierOracle(call.id, call.input, ctx.oracle, ctx.signal);
    default:
      return failure("unspecified", "denied", "Tool is not available in this posture.");
  }
}

function ok(id: string, name: ToolName, output: unknown): unknown {
  return { ok: true, result: { id, name, output } };
}

function failure(id: string, code: "invalid_input" | "denied" | "return_local" | "timeout" | "execution_failed", message: string): ToolResult {
  return { ok: false, id, code, message };
}
