import { describe, expect, it } from "vitest";
import { classifyScores, evaluateWithDeadline } from "../src/firewall/decision_gate.js";
import { createClefGate } from "../src/firewall/gates/systemone_clef.js";
import { createOllamaProbGate } from "../src/firewall/gates/ollama_prob_gate.js";
import type { GateResult } from "../src/types/firewall.js";
import type { HttpTransport } from "../src/transport/http.js";

const request = { abstract_question: "How do pure functions compose?" };
const signal = new AbortController().signal;

const scores = {
  contains_proprietary_ip: 0.05,
  contains_identifiable_entity_or_pii: 0.05,
  requires_frontier_reasoning: 0.45,
};

describe("stage 2 decision gate", () => {
  it("fails closed on timeout and does not let a late score win", async () => {
    const provider = {
      id: "ollama-prob-gate" as const,
      evaluate: () => new Promise<GateResult>(() => undefined),
    };
    const result = await evaluateWithDeadline(provider, request, signal, 40);
    expect(result).toEqual({ status: "error", reason: "timeout" });
  });

  it("fails closed on missing, extra, and non-finite scores", async () => {
    const cases: unknown[] = [
      { status: "scored", scores: { contains_proprietary_ip: 0.1, requires_frontier_reasoning: 0.5 } },
      { status: "scored", scores: { ...scores, extra: 1 } },
      { status: "scored", scores: { ...scores, contains_proprietary_ip: Number.POSITIVE_INFINITY } },
      { status: "scored" },
      "not-json",
    ];
    for (const value of cases) {
      const provider = {
        id: "ollama-prob-gate" as const,
        evaluate: async () => value as GateResult,
      };
      const result = await evaluateWithDeadline(provider, request, signal, 1000);
      expect(result).toEqual({ status: "error", reason: "invalid_response" });
    }
  });

  it("treats threshold equality as neither a risk block nor a local return", () => {
    expect(classifyScores(scores)).toBe("review");
    expect(classifyScores({ ...scores, requires_frontier_reasoning: 0.449 })).toBe("return_local");
    expect(classifyScores({ ...scores, contains_proprietary_ip: 0.051, requires_frontier_reasoning: 0.1 })).toBe("risk_block");
    expect(classifyScores({ ...scores, contains_identifiable_entity_or_pii: 0.051 })).toBe("risk_block");
  });

  it("sends the Clef-Flash wire format with only the two request fields", async () => {
    let captured: { url: string; body: string } | undefined;
    const transport: HttpTransport = async (call) => {
      captured = { url: call.url, body: call.body ?? "" };
      return {
        status: 200,
        body: JSON.stringify({ model: "clef-flash", scores }),
      };
    };
    const gate = createClefGate({
      url: "http://127.0.0.1:4311",
      transport,
      timeoutMs: 1000,
    });
    const result = await gate.evaluate(
      { abstract_question: request.abstract_question, minimal_synthetic_example: "f(g(x))" },
      signal,
    );
    expect(result).toEqual({ status: "scored", scores });
    expect(captured?.url).toBe("http://127.0.0.1:4311/v1/clef-flash/score");
    expect(JSON.parse(captured?.body ?? "")).toEqual({
      model: "clef-flash",
      input: {
        abstract_question: request.abstract_question,
        minimal_synthetic_example: "f(g(x))",
      },
    });
    expect(captured?.body).not.toContain("why_local_failed");
  });

  it("rejects a Clef response that is not the strict score object", async () => {
    const transport: HttpTransport = async () => ({
      status: 200,
      body: JSON.stringify({ scores }),
    });
    const gate = createClefGate({ url: "http://127.0.0.1:4311", transport, timeoutMs: 1000 });
    const result = await gate.evaluate(request, signal);
    expect(result).toEqual({ status: "error", reason: "invalid_response" });
  });

  it("scores the local gate from one JSON object and rejects a partial object", async () => {
    const bodies: string[] = [];
    const transport: HttpTransport = async (call) => {
      bodies.push(call.body ?? "");
      const content = bodies.length === 1
        ? JSON.stringify(scores)
        : "{\"contains_proprietary_ip\":\"no\"}";
      return {
        status: 200,
        body: JSON.stringify({ choices: [{ message: { content } }] }),
      };
    };
    const gate = createOllamaProbGate({
      url: "http://127.0.0.1:11434",
      model: "qwen3.5:4b",
      transport,
      timeoutMs: 1000,
    });
    const scored = await gate.evaluate(request, signal);
    expect(scored).toEqual({ status: "scored", scores });
    const sent = JSON.parse(bodies[0] ?? "") as { tools?: unknown; messages: { role: string; content: string }[] };
    expect(sent.tools).toBeUndefined();
    expect(sent.messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(sent.messages[1]?.content).toBe(request.abstract_question);

    const invalid = await gate.evaluate(request, signal);
    expect(invalid).toEqual({ status: "error", reason: "invalid_response" });
  });
});
