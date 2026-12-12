import { describe, expect, it } from "vitest";
import { emptyStats } from "../src/agent/events.js";
import { runUserTurn } from "../src/agent/loop.js";
import { auditLogPath, openLedger } from "../src/audit/ledger.js";
import { ApprovalStore } from "../src/firewall/approval.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { rejectingHumanGate } from "../src/firewall/human.js";
import { OllamaLocalProvider } from "../src/providers/ollama.js";
import { openWorkspace } from "../src/tools/registry.js";
import { tempDir } from "./helpers.js";

const signal = new AbortController().signal;
const turn = { mode: "strict-airgap", messages: [], tools: ["list_files", "read_file"] } as const;

function scripted(...replies: unknown[]) {
  const requests: string[] = [];
  const local = new OllamaLocalProvider({
    url: "http://127.0.0.1:11434", model: "test", timeoutMs: 1000,
    async transport(call) {
      requests.push(call.body ?? "");
      const message = replies.shift();
      return { status: 200, body: JSON.stringify({ choices: [{ message }] }) };
    },
  });
  return { local, requests };
}

describe("small local models", () => {
  it("normalizes a single fenced step in prose without another model call", async () => {
    const step = { kind: "tool_call", call: { name: "read_file", input: { path: "a}b", startLine: "2" } } };
    const { local, requests } = scripted({ content: `Reading:\n\`\`\`json\n${JSON.stringify(step)}\n\`\`\`\nDone.` });
    expect(await local.next(turn, signal)).toMatchObject({
      kind: "tool_call", call: { name: "read_file", input: { path: "a}b", startLine: 2 } },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]).not.toContain("ask_frontier_oracle");
  });

  it.each([{ recursive: "false" }, '```json\n{"recursive":"false"}\n```'])("accepts structured and fenced native arguments", async args => {
    const { local } = scripted({ tool_calls: [{ function: { name: "list_files", arguments: args } }] });
    expect(await local.next(turn, signal)).toMatchObject({ call: { input: { recursive: false } } });
  });

  it("repairs one invalid step, without coercing arbitrary strings to booleans", async () => {
    const { local, requests } = scripted(
      { content: '{"name":"list_files","arguments":{"recursive":"maybe"}}' },
      { content: 'Now: {"name":"list_files","arguments":{"recursive":"true"}}' },
    );
    expect(await local.next(turn, signal)).toMatchObject({ call: { input: { recursive: true } } });
    expect(requests).toHaveLength(2);
  });

  it("stops before dispatching a third identical failed action despite fresh IDs", async () => {
    const root = await tempDir("slm-");
    const { local, requests } = scripted(...[1, 2, 3].map(id => ({
      tool_calls: [{ id: String(id), function: { name: "read_file", arguments: { path: "missing.md" } } }],
    })));
    const stats = emptyStats();
    const result = await runUserTurn({
      mode: "strict-airgap", profile: "laptop-lite", workspaceRoot: root, jail: await openWorkspace(root),
      local, timeoutMs: 1000, indexer: new WorkspaceIndexer(root), ledger: await openLedger(auditLogPath(root)),
      approvals: new ApprovalStore(), oracle: null, gate: null, human: rejectingHumanGate(),
      providerId: "ollama-prob-gate", stats,
    }, [], "Read the file", () => {}, signal);
    expect(result.text).toContain("failed twice");
    expect(stats.toolCalls).toBe(2);
    expect(requests).toHaveLength(3);
  });
});

it("withholds mutating tools in read-only mode and rejects forged calls before dispatch", async () => {
  const root = await tempDir("readonly-");
  const { local, requests } = scripted(
    { tool_calls: [{ function: { name: "create_file", arguments: { path: "new.ts", content: "x" } } }] },
    { content: "No changes." },
  );
  const stats = emptyStats();
  const result = await runUserTurn({
    mode: "strict-airgap", profile: "laptop-lite", workspaceRoot: root, jail: await openWorkspace(root),
    local, timeoutMs: 1000, indexer: new WorkspaceIndexer(root), ledger: await openLedger(auditLogPath(root)),
    approvals: new ApprovalStore(), oracle: null, gate: null, human: rejectingHumanGate(),
    providerId: "ollama-prob-gate", stats, readOnly: true,
  }, [], "Inspect this project", () => {}, signal);
  expect(result.text).toBe("No changes.");
  expect(stats.toolCalls).toBe(0);
  expect(requests).toHaveLength(2);
  for (const body of requests) {
    expect(JSON.stringify(JSON.parse(body).tools)).not.toMatch(/run_shell|create_file|edit_file|ask_frontier_oracle/);
  }
});

it("finishes repeated successful reads with a tool-free summary", async () => {
  const root = await tempDir("slm-repeat-");
  const list = { tool_calls: [{ function: { name: "list_files", arguments: {} } }] };
  const { local, requests } = scripted(list, list, { content: "The directory is empty." });
  const stats = emptyStats();
  const result = await runUserTurn({
    mode: "strict-airgap", profile: "laptop-lite", workspaceRoot: root, jail: await openWorkspace(root),
    local, timeoutMs: 1000, indexer: new WorkspaceIndexer(root), ledger: await openLedger(auditLogPath(root)),
    approvals: new ApprovalStore(), oracle: null, gate: null, human: rejectingHumanGate(),
    providerId: "ollama-prob-gate", stats,
  }, [], "List files.", () => {}, signal);
  expect(result.text).toBe("The directory is empty.");
  expect(stats.toolCalls).toBe(1);
  expect(JSON.parse(requests[2]!)).not.toHaveProperty("tools");
});
