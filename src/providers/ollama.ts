import type { AgentStep, ToolName } from "../types/agent.js";
import type { LocalTurn } from "../types/agent.js";
import type { LocalLLMProvider } from "./types.js";
import type { HttpTransport } from "../transport/http.js";
import type { LocalUsage } from "../agent/events.js";
import { LocalStepSchema, parseLoose, repairOnce } from "../agent/tool_repair.js";

const DESCRIPTIONS: Record<ToolName, string> = {
  list_files: "List files inside the workspace.",
  grep_search: "Search file contents for a literal string.",
  read_file: "Read a window of a text file. Line numbers are 1-based.",
  create_file: "Create a new text file in an existing workspace directory. Never overwrites.",
  edit_file: "Replace one exact occurrence of oldText with newText.",
  run_shell: "Run a command in the workspace. Mutating commands need confirmation.",
  read_markdown: "Read a markdown file.",
  read_csv_summary: "Summarize a CSV file.",
  extract_pdf_text: "Extract text from a local PDF.",
  ask_frontier_oracle: "Ask one abstract question. No secrets, paths, or identifiers.",
};

const PARAMETERS: Record<ToolName, object> = {
  list_files: { type: "object", properties: { path: { type: "string" }, recursive: { type: "boolean" } } },
  grep_search: { type: "object", properties: { query: { type: "string" }, path: { type: "string" } }, required: ["query"] },
  read_file: { type: "object", properties: { path: { type: "string" }, startLine: { type: "integer" }, lineCount: { type: "integer" } }, required: ["path"] },
  create_file: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] },
  edit_file: { type: "object", properties: { path: { type: "string" }, oldText: { type: "string" }, newText: { type: "string" } }, required: ["path", "oldText", "newText"] },
  run_shell: { type: "object", properties: { command: { type: "string" }, cwd: { type: "string" }, timeoutMs: { type: "integer" } }, required: ["command"] },
  read_markdown: { type: "object", properties: { path: { type: "string" }, startLine: { type: "integer" }, lineCount: { type: "integer" } }, required: ["path"] },
  read_csv_summary: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  extract_pdf_text: { type: "object", properties: { path: { type: "string" }, startPage: { type: "integer" }, pageCount: { type: "integer" } }, required: ["path"] },
  ask_frontier_oracle: {
    type: "object",
    properties: { abstract_question: { type: "string" }, minimal_synthetic_example: { type: "string" } },
    required: ["abstract_question"],
  },
};

interface ChatMessage {
  role: string;
  content?: string | null;
  tool_call_id?: string;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
}

export class OllamaLocalProvider implements LocalLLMProvider {
  readonly id = "ollama" as const;
  readonly model: string;

  constructor(private readonly options: {
    model: string;
    url: string;
    transport: HttpTransport;
    timeoutMs: number;
    onUsage?: (usage: LocalUsage) => void;
  }) {
    this.model = options.model;
  }

  async next(turn: LocalTurn, signal: AbortSignal): Promise<AgentStep> {
    const messages = toMessages(turn);
    const first = await this.complete(messages, toolDefs(turn.tools), signal);
    const value = interpret(first.content, first.toolCalls);
    const parsed = LocalStepSchema.safeParse(value);
    if (parsed.success) return parsed.data;

    const repaired = await repairOnce({
      raw: first.raw,
      schema: LocalStepSchema,
      signal,
      repair: async (instruction, repairSignal) => {
        const second = await this.complete(
          [...messages, { role: "user", content: instruction }],
          null,
          repairSignal,
        );
        return JSON.stringify(interpret(second.content, second.toolCalls));
      },
    });
    if (!repaired) throw new Error("Local model did not return a valid step.");
    return repaired;
  }

  private async complete(
    messages: ChatMessage[],
    tools: object[] | null,
    signal: AbortSignal,
  ): Promise<{ content: string; toolCalls: RawToolCall[]; raw: string; usage?: { prompt_tokens?: number; completion_tokens?: number } }> {
    const started = performance.now();
    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      temperature: 0,
      reasoning_effort: "none",
      stream: false,
    };
    if (tools && tools.length > 0) body["tools"] = tools;
    let reported = false;
    try {
      const response = await this.options.transport({
        url: new URL("/v1/chat/completions", this.options.url).toString(),
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
        signal,
        timeoutMs: this.options.timeoutMs,
      });
      this.options.onUsage?.(usageFrom(response.body, started));
      reported = true;
      if (response.status !== 200) throw new Error("Local model request failed.");
      return readChat(response.body);
    } catch (error) {
      if (!reported) {
        this.options.onUsage?.({ promptTokens: 0, completionTokens: 0, latencyMs: elapsed(started) });
      }
      throw error;
    }
  }
}

interface RawToolCall {
  id?: string;
  function?: { name?: string; arguments?: unknown };
}

function usageFrom(body: string, started: number): LocalUsage {
  let promptTokens = 0;
  let completionTokens = 0;
  try {
    const parsed = JSON.parse(body) as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
    if (typeof parsed.usage?.prompt_tokens === "number" && Number.isFinite(parsed.usage.prompt_tokens)) {
      promptTokens = parsed.usage.prompt_tokens;
    }
    if (typeof parsed.usage?.completion_tokens === "number" && Number.isFinite(parsed.usage.completion_tokens)) {
      completionTokens = parsed.usage.completion_tokens;
    }
  } catch {
    // Telemetry stays zero when the body is not JSON. The caller still records latency.
  }
  return { promptTokens, completionTokens, latencyMs: elapsed(started) };
}

function elapsed(started: number): number {
  return Math.max(0, Math.round(performance.now() - started));
}

function readChat(body: string): { content: string; toolCalls: RawToolCall[]; raw: string } {
  const parsed = JSON.parse(body) as {
    choices?: { message?: { content?: string | null; tool_calls?: RawToolCall[] } }[];
  };
  const message = parsed.choices?.[0]?.message;
  const content = typeof message?.content === "string" ? message.content : "";
  const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  return { content, toolCalls, raw: toolCalls.length ? JSON.stringify(toolCalls) : content };
}

function interpret(content: string, toolCalls: RawToolCall[]): unknown {
  if (toolCalls.length === 1) {
    const call = toolCalls[0];
    const name = call?.function?.name;
    const args = call?.function?.arguments;
    if (!name || args === undefined) return null;
    return { kind: "tool_call", call: { id: call?.id, name, input: args } };
  }
  if (toolCalls.length > 1) return null;
  if (content.includes("{")) {
    const object = parseLoose(content);
    if (object && typeof object === "object" && ("kind" in object || "name" in object)) return object;
    if (/"(?:kind|name|tool_call|arguments)"\s*:/.test(content)) return null;
  }
  if (content.trim().length > 0) return { kind: "final", text: content };
  return null;
}

function toolDefs(names: readonly string[]): object[] {
  return names.map((name) => ({
    type: "function",
    function: {
      name,
      description: DESCRIPTIONS[name as ToolName],
      parameters: PARAMETERS[name as ToolName],
    },
  }));
}

function toMessages(turn: LocalTurn): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const message of turn.messages) {
    if (message.role === "system" || message.role === "user") {
      messages.push({ role: message.role, content: message.text });
      continue;
    }
    if (message.role === "assistant") {
      if (message.step.kind === "final") {
        messages.push({ role: "assistant", content: message.step.text });
      } else {
        messages.push({
          role: "assistant",
          content: null,
          tool_calls: [{
            id: message.step.call.id,
            type: "function",
            function: {
              name: message.step.call.name,
              arguments: JSON.stringify(message.step.call.input),
            },
          }],
        });
      }
      continue;
    }
    const id = message.result.ok ? message.result.result.id : message.result.id;
    messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(message.result) });
  }
  return messages;
}
