import { randomUUID } from "node:crypto";
import { Context } from "@deepseek-ai/cordis";
import AgentRegistry from "@deepseek-ai/dsh-agent";
import AgentLoop from "@deepseek-ai/dsh-agent-loop";
import { brandString } from "@deepseek-ai/dsh-brand";
import LlmRuntime, { createUserMessage, LlmAdapter, type StreamChunk, type ToolCallId } from "@deepseek-ai/dsh-llm";
import type { SessionId } from "@deepseek-ai/dsh-session";
import SessionStore from "@deepseek-ai/dsh-session-store";
import SessionData from "@deepseek-ai/dsh-session-data-persisted";
import SessionProjection from "@deepseek-ai/dsh-session-projection";
import SystemPrompt from "@deepseek-ai/dsh-system-prompt";
import ToolRuntime, { defineTool } from "@deepseek-ai/dsh-tools";
import * as NativeRegistry from "@deepseek-ai/dsh-tool-registry-native";
import type { AgentStep, ToolCall, ToolName } from "../types/agent.js";

interface Turn {
  tools: readonly ToolName[];
  model: string;
  userText: string;
  signal: AbortSignal;
  next(): Promise<AgentStep>;
  execute(call: ToolCall): Promise<string>;
}

// AegisAir owns the model-visible transcript (including firewall feedback).
// Only a reference to the validated call goes through the internal registry.
class LocalAdapter extends LlmAdapter {
  pending?: ToolCall | undefined;
  answer?: string;
  constructor(private readonly turn: Turn) { super(); }

  override async resolveModel(provider: string, model: string) {
    return { provider, id: model, name: model };
  }

  override async *stream(): AsyncIterable<StreamChunk> {
    if (this.pending) throw new Error("Tool dispatch did not complete.");
    const step = await this.turn.next();
    this.turn.signal.throwIfAborted();
    if (step.kind === "final") {
      this.answer = step.text;
      yield { type: "block-start", index: 0, blockType: "text" };
      yield { type: "text-delta", index: 0, text: step.text };
      yield { type: "block-end", index: 0, block: { type: "text", text: step.text } };
      yield { type: "finish", reason: { kind: "stop" } };
      return;
    }
    this.pending = step.call;
    const id = brandString<ToolCallId>(randomUUID());
    const name = step.call.name;
    const args = JSON.stringify({ reference: step.call.id });
    yield { type: "block-start", index: 0, blockType: "tool-call" };
    yield { type: "tool-call-delta", index: 0, id, name, argumentsDelta: args };
    yield { type: "block-end", index: 0, block: { type: "tool-call", id, name, arguments: args } };
    yield { type: "finish", reason: { kind: "tool-calls" } };
  }
}

export async function driveTurn(turn: Turn): Promise<string> {
  const ctx = new Context();
  const adapter = new LocalAdapter(turn);
  try {
    await ctx.plugin(LlmRuntime);
    await ctx.plugin(SessionStore);
    await ctx.plugin(SessionData);
    await ctx.plugin(SessionProjection);
    await ctx.plugin(SystemPrompt, {});
    await ctx.plugin(ToolRuntime);
    await ctx.plugin(NativeRegistry);
    await ctx.plugin(AgentRegistry);
    await ctx.plugin(AgentLoop, { maxParallelToolCalls: 1 });
    ctx.llm.registerAdapter(["local"], adapter);
    for (const name of turn.tools) {
      ctx.tools.register(defineTool({
        name, host: "independent", description: "Execute a validated local action.",
        parameters: { reference: { type: "string", required: true, description: "Local call ID" } },
        output: {
          schema: { type: "object", additionalProperties: false, properties: { status: { type: "string", required: true } } },
          render: (_, value) => [{ type: "text", text: value.status }],
        },
        async execute({ reference }) {
          turn.signal.throwIfAborted();
          const call = adapter.pending;
          if (!call || call.name !== name || call.id !== reference) throw new Error("Invalid local action.");
          const status = await turn.execute(call);
          adapter.pending = undefined;
          return { status };
        },
        presentCall: () => ({ card: "generic", title: name, kind: "other" }),
      }));
    }
    const agent = await ctx.agentLoop.create(brandString<SessionId>(randomUUID()), {
      provider: "local", model: turn.model,
    });
    turn.signal.throwIfAborted();
    agent.followup(createUserMessage({ content: [{ type: "text", text: turn.userText }], source: { kind: "user" } }));
    await agent.whenIdle();
    if (adapter.answer === undefined) throw new Error("DeepSeek Harness stopped before completing the turn.");
    return adapter.answer;
  } finally {
    await ctx.fiber.dispose();
  }
}
