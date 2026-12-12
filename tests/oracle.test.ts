import { randomUUID } from "node:crypto";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openLedger } from "../src/audit/ledger.js";
import { AirGapViolationError, OfflineTransportError } from "../src/errors.js";
import { ApprovalStore, hashOracleRequest } from "../src/firewall/approval.js";
import { createMockGate } from "../src/firewall/gates/mock_gate.js";
import { rejectingHumanGate } from "../src/firewall/human.js";
import { screenOracle } from "../src/firewall/index.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { FrontierOracle } from "../src/providers/oracle.js";
import { createOutboundTransport, type HttpTransport } from "../src/transport/http.js";
import { tempDir } from "./helpers.js";

const signal = new AbortController().signal;
const review = {
  contains_proprietary_ip: 0,
  contains_identifiable_entity_or_pii: 0,
  requires_frontier_reasoning: 0.5,
};

describe("strict air-gap and stateless oracle", () => {
  it("throws before any outbound connect in strict-airgap", async () => {
    let connects = 0;
    const connect: HttpTransport = async () => {
      connects += 1;
      return { status: 200, body: "" };
    };
    const transport = createOutboundTransport({
      mode: "strict-airgap",
      allowedUrl: "https://oracle.example/v1/chat/completions",
      connect,
      takePermit: () => true,
    });
    await expect(transport({
      url: "https://oracle.example/v1/chat/completions",
      method: "POST",
      headers: {},
      body: "{}",
      signal,
      timeoutMs: 1000,
      permit: "unused",
    })).rejects.toBeInstanceOf(OfflineTransportError);
    expect(connects).toBe(0);

    const root = await tempDir("aegis-strict-oracle-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const approvals = new ApprovalStore();
    const question = { abstract_question: "How do pure functions compose?" };
    const request = approvals.seal(question, randomUUID(), hashOracleRequest(question));
    let oracleConnects = 0;
    const oracle = new FrontierOracle({
      mode: "strict-airgap",
      url: "https://oracle.example/v1/chat/completions",
      model: "test-model",
      timeoutMs: 1000,
      ledger,
      approvals,
      apiKey: "test-key",
      connect: async () => {
        oracleConnects += 1;
        return { status: 200, body: "" };
      },
    });
    await expect(oracle.ask(request, signal)).rejects.toBeInstanceOf(AirGapViolationError);
    expect(oracleConnects).toBe(0);
  });

  it("sends only the approved question, once, and does not follow redirects or other hosts", async () => {
    const root = await tempDir("aegis-oracle-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const approvals = new ApprovalStore();
    const indexer = new WorkspaceIndexer(root);
    const bodies: string[] = [];
    const receipts: string[] = [];
    let connects = 0;
    const connect: HttpTransport = async (call) => {
      connects += 1;
      bodies.push(call.body ?? "");
      return {
        status: 200,
        body: JSON.stringify({ choices: [{ message: { content: "Compose the functions." } }] }),
      };
    };
    const oracle = new FrontierOracle({
      mode: "hybrid-auto",
      url: "https://oracle.example/v1/chat/completions",
      model: "test-model",
      timeoutMs: 1000,
      ledger,
      approvals,
      apiKey: "test-key",
      connect,
      onOutbound: text => receipts.push(text),
    });

    const rejected = await screenOracle(
      {
        mode: "hybrid-auto",
        workspaceRoot: root,
        indexer,
        gate: createMockGate(review),
        human: rejectingHumanGate(),
        ledger,
        approvals,
        timeoutMs: 1000,
        providerId: "ollama-prob-gate",
      },
      {
        abstract_question: "How do pure functions compose?",
        why_local_failed: "C:\\secret\\notes.txt",
      },
      signal,
    );
    expect(rejected.result.decision.outcome).toBe("invalid_request");
    expect(connects).toBe(0);

    const first = await approve(root, ledger, approvals, indexer, {
      abstract_question: "How do pure functions compose?",
      minimal_synthetic_example: "f(g(x))",
    });
    await oracle.ask(first, signal);
    const second = await approve(root, ledger, approvals, indexer, {
      abstract_question: "How do queues drain?",
    });
    await oracle.ask(second, signal);

    expect(connects).toBe(2);
    const parsed = bodies.map((body) => JSON.parse(body) as {
      model: string;
      temperature: number;
      messages: { role: string; content: string }[];
      why_local_failed?: string;
    });
    expect(Object.keys(parsed[0] ?? {}).sort()).toEqual(["messages", "model", "temperature"]);
    expect(parsed[0]?.messages).toEqual([
      {
        role: "system",
        content: "Answer the abstract question briefly. Use only the question and the optional synthetic example.",
      },
      {
        role: "user",
        content: "How do pure functions compose?\n\nSynthetic example:\nf(g(x))",
      },
    ]);
    expect(parsed[1]?.messages[1]?.content).toBe("How do queues drain?");
    expect(receipts).toEqual(parsed.map(body => body.messages[1]?.content));
    expect(bodies[1]).not.toContain("pure functions");
    expect(bodies.join("\n")).not.toContain("why_local_failed");
    expect(bodies.join("\n")).not.toContain("notes.txt");

    await expect(oracle.ask(first, signal)).rejects.toBeInstanceOf(AirGapViolationError);
    expect(connects).toBe(2);

    let redirected = 0;
    const redirecting: HttpTransport = async () => {
      redirected += 1;
      return { status: 302, body: "" };
    };
    const redirectOracle = new FrontierOracle({
      mode: "hybrid-auto",
      url: "https://oracle.example/v1/chat/completions",
      model: "test-model",
      timeoutMs: 1000,
      ledger,
      approvals,
      apiKey: "test-key",
      connect: redirecting,
    });
    const third = await approve(root, ledger, approvals, indexer, {
      abstract_question: "How do buffers flush?",
    });
    await expect(redirectOracle.ask(third, signal)).rejects.toBeInstanceOf(AirGapViolationError);
    expect(redirected).toBe(1);

    let foreign = 0;
    const outbound = createOutboundTransport({
      mode: "virtual-airgap",
      allowedUrl: "https://oracle.example/v1/chat/completions",
      connect: async () => {
        foreign += 1;
        return { status: 200, body: "" };
      },
      takePermit: () => true,
    });
    await expect(outbound({
      url: "https://evil.example/v1/chat/completions",
      method: "POST",
      headers: {},
      signal,
      timeoutMs: 1000,
      permit: "once",
    })).rejects.toBeInstanceOf(AirGapViolationError);
    expect(foreign).toBe(0);
  });

  it("uses the Anthropic messages shape for an Anthropic endpoint", async () => {
    const root = await tempDir("aegis-anthropic-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const approvals = new ApprovalStore();
    const indexer = new WorkspaceIndexer(root);
    let captured: { body: string; headers: Record<string, string> } | undefined;
    const oracle = new FrontierOracle({
      mode: "hybrid-auto",
      url: "https://api.anthropic.com/v1/messages",
      model: "test-model",
      timeoutMs: 1000,
      ledger,
      approvals,
      apiKey: "test-key",
      connect: async (call) => {
        captured = { body: call.body ?? "", headers: call.headers };
        return {
          status: 200,
          body: JSON.stringify({ content: [{ type: "text", text: "Drain from the head." }] }),
        };
      },
    });
    const request = await approve(root, ledger, approvals, indexer, {
      abstract_question: "How do queues drain?",
    });
    const response = await oracle.ask(request, signal);
    expect(response.answer).toBe("Drain from the head.");
    const body = JSON.parse(captured?.body ?? "") as {
      system: string;
      messages: { role: string; content: string }[];
    };
    expect(body.messages).toEqual([{ role: "user", content: "How do queues drain?" }]);
    expect(body.system).toContain("abstract question");
    expect(captured?.headers["x-api-key"]).toBe("test-key");
    expect(captured?.headers["authorization"]).toBeUndefined();
  });
});

async function approve(
  root: string,
  ledger: Awaited<ReturnType<typeof openLedger>>,
  approvals: ApprovalStore,
  indexer: WorkspaceIndexer,
  input: Record<string, string>,
) {
  const outcome = await screenOracle(
    {
      mode: "hybrid-auto",
      workspaceRoot: root,
      indexer,
      gate: createMockGate(review),
      human: rejectingHumanGate(),
      ledger,
      approvals,
      timeoutMs: 1000,
      providerId: "ollama-prob-gate",
    },
    input,
    signal,
  );
  expect(outcome.result.decision.outcome).toBe("auto_approved");
  if (!outcome.result.request) throw new Error("missing approval");
  return outcome.result.request;
}
