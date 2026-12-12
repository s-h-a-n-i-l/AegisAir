import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyAuditChain } from "../src/audit/ledger.js";
import { openLedger } from "../src/audit/ledger.js";
import { emptyStats, type AgentEvent } from "../src/agent/events.js";
import { runUserTurn } from "../src/agent/loop.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { ApprovalStore } from "../src/firewall/approval.js";
import { createMockGate } from "../src/firewall/gates/mock_gate.js";
import { rejectingHumanGate } from "../src/firewall/human.js";
import { MockLocalProvider, MockOracle } from "../src/providers/mock.js";
import { openWorkspace } from "../src/tools/registry.js";
import { tempDir } from "./helpers.js";

describe("local loop", () => {
  it("blocks a proprietary question, rewrites it, and applies the oracle answer locally", async () => {
    const root = await tempDir("aegis-loop-");
    const source = "def widget_alpha(value):\n    return value\n";
    await writeFile(path.join(root, "widget.py"), source, "utf8");
    const jail = await openWorkspace(root);
    const indexer = new WorkspaceIndexer(root);
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const approvals = new ApprovalStore();
    const oracle = new MockOracle("Check the lower bound before returning.", approvals, ledger);
    const local = new MockLocalProvider([
      {
        kind: "tool_call",
        call: {
          id: "1",
          name: "ask_frontier_oracle",
          input: { abstract_question: "Why does widget_alpha return its input?" },
        },
      },
      {
        kind: "tool_call",
        call: {
          id: "2",
          name: "ask_frontier_oracle",
          input: {
            abstract_question: "How should a function reject values below zero?",
            minimal_synthetic_example: "if value < 0: raise ValueError",
          },
        },
      },
      {
        kind: "tool_call",
        call: {
          id: "3",
          name: "edit_file",
          input: {
            path: "widget.py",
            oldText: "return value",
            newText: "if value < 0:\n        raise ValueError\n    return value",
          },
        },
      },
      { kind: "final", text: "Applied a lower-bound check." },
    ]);
    const events: AgentEvent[] = [];
    const stats = emptyStats();
    const result = await runUserTurn(
      {
        mode: "hybrid-auto",
        profile: "laptop-standard",
        workspaceRoot: root,
        jail,
        local,
        timeoutMs: 1000,
        indexer,
        ledger,
        approvals,
        gate: createMockGate({
          contains_proprietary_ip: 0.01,
          contains_identifiable_entity_or_pii: 0,
          requires_frontier_reasoning: 0.9,
        }),
        oracle,
        human: rejectingHumanGate(),
        providerId: "ollama-prob-gate",
        stats,
      },
      [],
      "Add a lower bound.",
      (event) => events.push(event),
      new AbortController().signal,
    );

    expect(result.text).toBe("Applied a lower-bound check.");
    expect(events.map((event) => event.kind)).toEqual([
      "local_tool",
      "firewall_block",
      "retry",
      "local_tool",
      "firewall_pass",
      "oracle",
      "local_tool",
      "local_final",
    ]);
    expect(oracle.calls).toHaveLength(1);
    expect(oracle.calls[0]?.abstract_question).toBe("How should a function reject values below zero?");
    expect(JSON.stringify(oracle.calls)).not.toContain("widget_alpha");
    expect(await readFile(path.join(root, "widget.py"), "utf8")).toContain("raise ValueError");
    const audit = await verifyAuditChain(path.join(root, ".airgap", "egress-audit.jsonl"));
    expect(audit.valid).toBe(true);
    const auditText = await readFile(path.join(root, ".airgap", "egress-audit.jsonl"), "utf8");
    expect(auditText).not.toContain("widget_alpha");
    expect(stats.firewallBlocks).toBe(1);
    expect(stats.firewallPasses).toBe(1);
    expect(stats.oracleCalls).toBe(1);
    expect(stats.rewrites).toBe(1);
  });

  it("does not call the oracle when a strict-airgap turn forges the tool", async () => {
    const root = await tempDir("aegis-offline-loop-");
    const jail = await openWorkspace(root);
    const oracle = new MockOracle("should not send");
    const local = new MockLocalProvider([
      {
        kind: "tool_call",
        call: {
          id: "1",
          name: "ask_frontier_oracle",
          input: { abstract_question: "How do pure functions compose?" },
        },
      },
      { kind: "final", text: "Kept the answer local." },
    ]);
    const events: AgentEvent[] = [];
    const result = await runUserTurn(
      {
        mode: "strict-airgap",
        profile: "laptop-lite",
        workspaceRoot: root,
        jail,
        local,
        timeoutMs: 1000,
        indexer: new WorkspaceIndexer(root),
        ledger: await openLedger(path.join(root, ".airgap", "egress-audit.jsonl")),
        approvals: new ApprovalStore(),
        gate: null,
        oracle,
        human: rejectingHumanGate(),
        providerId: "ollama-prob-gate",
        stats: emptyStats(),
      },
      [],
      "Think locally.",
      (event) => events.push(event),
      new AbortController().signal,
    );
    expect(result.text).toBe("Kept the answer local.");
    expect(oracle.calls).toHaveLength(0);
    expect(events).toContainEqual({ kind: "firewall_block", detail: "strict-airgap" });
  });
});
