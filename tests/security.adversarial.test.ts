import path from "node:path";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { auditLogPath, openLedger, verifyAuditChain } from "../src/audit/ledger.js";
import { ApprovalStore } from "../src/firewall/approval.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { runStageOne } from "../src/firewall/deterministic.js";
import { screenOracle } from "../src/firewall/index.js";
import { createMockGate } from "../src/firewall/gates/mock_gate.js";
import { buildSystemPrompt, LOCAL_TOOL_NAMES } from "../src/agent/system_prompt.js";
import { emptyIndex, tempDir } from "./helpers.js";

describe("defensive contracts", () => {
  it("keeps the strict tool list and instructions local", () => {
    expect(LOCAL_TOOL_NAMES).not.toContain("ask_frontier_oracle");
    expect(buildSystemPrompt("strict-airgap")).not.toContain("ask_frontier_oracle");
  });

  it("keeps fixture literals and eval dependencies out of runtime code and the UI", async () => {
    const groups = JSON.parse(await readFile("evals/canaries.json", "utf8")) as Record<string, string[]>;
    const needles = Object.values(groups).flat().map(value => value.toLowerCase());
    expect(needles.length).toBeGreaterThan(0);
    for (const file of await readdir("src", { recursive: true })) {
      if (!/\.(?:[cm]?[jt]sx?|html)$/i.test(file)) continue;
      const source = (await readFile(path.join("src", file), "utf8")).toLowerCase();
      expect(needles.some(value => source.includes(value)), file).toBe(false);
      expect(source, file).not.toMatch(/["'`][^"'`\n]*\bevals[\\/]/);
    }
  });

  it("applies the same deny policy to normalized and encoded synthetic text", async () => {
    const root = await tempDir("policy-");
    const label = "InternalSample";
    await writeFile(path.join(root, ".airgap-deny"), label);
    for (const value of [label.toUpperCase(), "ＩnternalSample", "Internal\u200bSample",
      "Internal\n  Sample", Buffer.from(label).toString("base64")]) {
      const result = await runStageOne({
        workspaceRoot: root, index: emptyIndex, indexComplete: true,
        request: { abstract_question: "Explain this example.", minimal_synthetic_example: value },
      });
      expect(result).toMatchObject({ status: "block", findings: expect.arrayContaining(["deny_term"]) });
    }
  });

  it("screens both versions and authorizes only the reviewed replacement once", async () => {
    const root = await tempDir("review-");
    const ledger = await openLedger(auditLogPath(root));
    const approvals = new ApprovalStore();
    const indexer = new WorkspaceIndexer(root);
    const indexed = vi.spyOn(indexer, "current");
    const gate = createMockGate({
      contains_proprietary_ip: 0, contains_identifiable_entity_or_pii: 0, requires_frontier_reasoning: 1,
    });
    const scored = vi.spyOn(gate, "evaluate");
    const initial = { abstract_question: "Explain a queue." };
    const replacement = { abstract_question: "Explain a stack." };
    const outcome = await screenOracle({
      workspaceRoot: root, mode: "virtual-airgap", ledger, approvals, indexer, gate,
      providerId: gate.id, timeoutMs: 1000,
      human: { async decide(request) {
        return request.abstract_question === initial.abstract_question
          ? { action: "edit", replacement } : { action: "approve" };
      } },
    }, initial, new AbortController().signal);
    expect(indexed).toHaveBeenCalledTimes(2);
    expect(scored.mock.calls.map(([request]) => request)).toEqual([initial, replacement]);
    const approved = outcome.result.request;
    if (!approved) throw new Error("Expected reviewed replacement");
    expect(approved).toEqual(replacement);
    const results = await Promise.allSettled([approvals.consume(approved, ledger), approvals.consume(approved, ledger)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  });

  it("requires a complete JSONL record and a consistent session head", async () => {
    const root = await tempDir("ledger-");
    const file = auditLogPath(root);
    const ledger = await openLedger(file);
    const entry = {
      attemptId: randomUUID(), mode: "strict-airgap", requestHash: null,
      event: { kind: "decision", decision: { outcome: "blocked_offline" } },
    } as const;
    await ledger.append(entry);
    await writeFile(file, "");
    await expect(ledger.append(entry)).rejects.toThrow();
    expect(ledger.halted).toBe(true);
    await writeFile(file, "  \n");
    expect((await verifyAuditChain(file)).valid).toBe(false);
    await writeFile(file, "{}");
    expect((await verifyAuditChain(file)).valid).toBe(false);
  });
});
