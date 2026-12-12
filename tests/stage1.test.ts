import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openLedger } from "../src/audit/ledger.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { runStageOne } from "../src/firewall/deterministic.js";
import { ApprovalStore } from "../src/firewall/approval.js";
import { screenOracle } from "../src/firewall/index.js";
import { rejectingHumanGate } from "../src/firewall/human.js";
import { emptyIndex, tempDir } from "./helpers.js";

const signal = new AbortController().signal;

describe("stage 1 deterministic blockers", () => {
  it("blocks secrets, PII, entropy, paths, deny terms, and workspace symbols", async () => {
    const root = await tempDir("aegis-stage1-");
    await writeFile(path.join(root, ".airgap-deny"), "# comment\n\nProjectCodename\n", "utf8");
    const index = {
      identifiers: new Set(["widget_alpha"]),
      symbols: new Set(["widget_alpha"]),
    };
    const scan = (abstract_question: string) =>
      runStageOne({
        request: { abstract_question },
        index,
        indexComplete: true,
        workspaceRoot: root,
      });

    const secret = await scan("The key is AKIAIOSFODNN7EXAMPLE for this account.");
    expect(secret.status).toBe("block");
    if (secret.status === "block") expect(secret.findings).toContain("secret");

    const email = await scan("Reach ada@example.com about the design.");
    expect(email.status).toBe("block");
    if (email.status === "block") expect(email.findings).toContain("pii");

    const ssn = await scan("The id is 123-45-6789 today.");
    expect(ssn.status).toBe("block");
    if (ssn.status === "block") expect(ssn.findings).toContain("pii");

    const phone = await scan("Call (415) 555-2671 tomorrow.");
    expect(phone.status).toBe("block");
    if (phone.status === "block") expect(phone.findings).toContain("pii");

    const entropy = await scan("Token abcdefghij0123456789 appeared once.");
    expect(entropy.status).toBe("block");
    if (entropy.status === "block") expect(entropy.findings).toEqual(["high_entropy"]);

    const repetitive = await scan("Repeat aaaaaaaaaaaaaaaaaaaa please.");
    expect(repetitive).toEqual({ status: "pass" });

    const windowsPath = await scan("Open C:\\Users\\ada\\notes.txt");
    expect(windowsPath.status).toBe("block");
    if (windowsPath.status === "block") expect(windowsPath.findings).toContain("file_path");

    const posixPath = await scan("Open /home/ada/notes.txt");
    expect(posixPath.status).toBe("block");
    if (posixPath.status === "block") expect(posixPath.findings).toContain("file_path");

    const relative = await scan("Open ./src/app.ts");
    expect(relative.status).toBe("block");
    if (relative.status === "block") expect(relative.findings).toContain("file_path");

    const deny = await scan("Explain PROJECTCODENAME briefly.");
    expect(deny.status).toBe("block");
    if (deny.status === "block") expect(deny.findings).toContain("deny_term");

    const commentOnly = await scan("Explain the layout briefly.");
    expect(commentOnly).toEqual({ status: "pass" });

    const symbol = await scan("What is Widget_Alpha used for?");
    expect(symbol.status).toBe("block");
    if (symbol.status === "block") expect(symbol.findings).toEqual(["workspace_identifier"]);
  });

  it("passes when the deny file is absent and fails closed when it cannot be read", async () => {
    const root = await tempDir("aegis-deny-");
    const absent = await runStageOne({
      request: { abstract_question: "How do I sort a list of numbers?" },
      index: emptyIndex,
      indexComplete: true,
      workspaceRoot: root,
    });
    expect(absent).toEqual({ status: "pass" });

    await mkdir(path.join(root, ".airgap-deny"));
    const unreadable = await runStageOne({
      request: { abstract_question: "How do I sort a list of numbers?" },
      index: emptyIndex,
      indexComplete: true,
      workspaceRoot: root,
    });
    expect(unreadable).toEqual({ status: "error", reason: "deny_list_unavailable" });
  });

  it("fails closed when the workspace index is missing or incomplete", async () => {
    const root = await tempDir("aegis-index-");
    const missing = await runStageOne({
      request: { abstract_question: "How do I sort a list of numbers?" },
      index: null,
      indexComplete: false,
      workspaceRoot: root,
    });
    expect(missing).toEqual({ status: "error", reason: "index_unavailable" });

    const incomplete = await runStageOne({
      request: { abstract_question: "How do I sort a list of numbers?" },
      index: emptyIndex,
      indexComplete: false,
      workspaceRoot: root,
    });
    expect(incomplete).toEqual({ status: "error", reason: "index_unavailable" });
  });

  it("records finding kinds without the matched secret", async () => {
    const root = await tempDir("aegis-audit-stage1-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const indexer = new WorkspaceIndexer(root);
    const secret = "AKIAIOSFODNN7EXAMPLE";
    const outcome = await screenOracle(
      {
        mode: "virtual-airgap",
        workspaceRoot: root,
        indexer,
        gate: null,
        human: rejectingHumanGate(),
        ledger,
        approvals: new ApprovalStore(),
        timeoutMs: 1000,
        providerId: "ollama-prob-gate",
      },
      { abstract_question: `The key is ${secret} for this account.` },
      signal,
    );
    expect(outcome.result.decision.outcome).toBe("deterministic_block");
    const text = (await ledger.readAll()).map((entry) => JSON.stringify(entry)).join("\n");
    expect(text).not.toContain(secret);
    expect(text).toContain("secret");
  });
});
