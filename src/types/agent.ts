import { z } from "zod";
import { OracleRequestSchema, OracleResponseSchema } from "./firewall.js";
import type { SecurityMode } from "./config.js";

const path = z.string().regex(/\S/);
const positiveInt = z.int().positive();
const nonnegativeInt = z.int().nonnegative();
const readRange = z.strictObject({
  path,
  startLine: positiveInt.optional(),
  lineCount: positiveInt.optional(),
});
const text = z.strictObject({ text: z.string(), truncated: z.boolean() });

// Single registry for tool arguments and successful outputs. Paths are local only.
export const ToolSchemas = {
  list_files: {
    input: z.strictObject({ path: path.optional(), recursive: z.boolean().optional() }),
    output: z.strictObject({ paths: z.array(path), truncated: z.boolean() }),
  },
  grep_search: {
    input: z.strictObject({ query: z.string().min(1), path: path.optional() }),
    output: z.strictObject({
      matches: z.array(z.strictObject({ path, line: positiveInt, text: z.string() })),
      truncated: z.boolean(),
    }),
  },
  read_file: { input: readRange, output: text },
  create_file: {
    input: z.strictObject({ path, content: z.string().max(128_000) }),
    output: z.strictObject({ path }),
  },
  edit_file: {
    input: z.strictObject({ path, oldText: z.string().min(1), newText: z.string() }),
    output: z.strictObject({ path, replacements: z.literal(1) }),
  },
  run_shell: {
    input: z.strictObject({
      command: z.string().regex(/\S/),
      cwd: path.optional(),
      timeoutMs: positiveInt.optional(),
    }),
    output: z.strictObject({
      exitCode: z.int(), stdout: z.string(), stderr: z.string(), truncated: z.boolean(),
    }),
  },
  read_markdown: { input: readRange, output: text },
  read_csv_summary: {
    input: z.strictObject({ path }),
    output: z.strictObject({
      rowCount: nonnegativeInt,
      columns: z.array(z.strictObject({ name: z.string(), missingCount: nonnegativeInt })),
    }),
  },
  extract_pdf_text: {
    input: z.strictObject({ path, startPage: positiveInt.optional(), pageCount: positiveInt.optional() }),
    output: text,
  },
  ask_frontier_oracle: { input: OracleRequestSchema, output: OracleResponseSchema },
} as const;

export type ToolName = keyof typeof ToolSchemas;
export type LocalToolName = Exclude<ToolName, "ask_frontier_oracle">;
export type AvailableTool<M extends SecurityMode> = M extends "strict-airgap" ? LocalToolName : ToolName;
export type ToolInput<N extends ToolName> = z.infer<(typeof ToolSchemas)[N]["input"]>;
export type ToolOutput<N extends ToolName> = z.infer<(typeof ToolSchemas)[N]["output"]>;

// Schema constructors preserve the correlation between each name and its payload.
function schemaFor<N extends ToolName, K extends "input" | "output">(
  name: N, key: K,
): (typeof ToolSchemas)[N][K] {
  return ToolSchemas[name][key];
}

function call<N extends ToolName>(name: N) {
  return z.strictObject({
    id: z.string().min(1), name: z.literal(name), input: schemaFor(name, "input"),
  });
}
function success<N extends ToolName>(name: N) {
  return z.strictObject({
    id: z.string().min(1), name: z.literal(name), output: schemaFor(name, "output"),
  });
}

export const ToolCallSchema = z.discriminatedUnion("name", [
  call("list_files"), call("grep_search"), call("read_file"), call("edit_file"), call("create_file"),
  call("run_shell"), call("read_markdown"), call("read_csv_summary"),
  call("extract_pdf_text"), call("ask_frontier_oracle"),
]);
export type ToolCall = z.infer<typeof ToolCallSchema>;

export const ToolResultSchema = z.discriminatedUnion("ok", [
  z.strictObject({
    ok: z.literal(true),
    result: z.discriminatedUnion("name", [
      success("list_files"), success("grep_search"), success("read_file"), success("edit_file"), success("create_file"),
      success("run_shell"), success("read_markdown"), success("read_csv_summary"),
      success("extract_pdf_text"), success("ask_frontier_oracle"),
    ]),
  }),
  z.strictObject({
    ok: z.literal(false),
    id: z.string().min(1),
    code: z.enum(["invalid_input", "denied", "return_local", "timeout", "execution_failed"]),
    message: z.string().min(1),
  }),
]);
export type ToolResult = z.infer<typeof ToolResultSchema>;

export const AgentStepSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("tool_call"), call: ToolCallSchema }),
  z.strictObject({ kind: z.literal("final"), text: z.string() }),
]);
export type AgentStep = z.infer<typeof AgentStepSchema>;

export const LocalMessageSchema = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("system"), text: z.string() }),
  z.strictObject({ role: z.literal("user"), text: z.string() }),
  z.strictObject({ role: z.literal("assistant"), step: AgentStepSchema }),
  z.strictObject({ role: z.literal("tool"), result: ToolResultSchema }),
]);
export type LocalMessage = z.infer<typeof LocalMessageSchema>;

export type LocalTurn<M extends SecurityMode = SecurityMode> = {
  [K in M]: {
    readonly mode: K;
    readonly messages: readonly LocalMessage[];
    readonly tools: readonly AvailableTool<K>[];
  };
}[M];
