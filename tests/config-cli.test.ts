import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { promptApproval } from "../src/cli/approval_prompt.js";
import { ConfigError, loadConfig, readModels, selectProfile } from "../src/config/load.js";
import { screenOracle } from "../src/firewall/index.js";
import { ApprovalStore } from "../src/firewall/approval.js";
import { WorkspaceIndexer } from "../src/firewall/ast_indexer.js";
import { createMockGate } from "../src/firewall/gates/mock_gate.js";
import type { HumanGate } from "../src/firewall/human.js";
import { openLedger } from "../src/audit/ledger.js";
import { tempDir } from "./helpers.js";

const GiB = 1024 ** 3;

describe("configuration", () => {
  it("selects the RAM profile and keeps CLI above environment above dotenv", async () => {
    const models = await readModels();
    expect(selectProfile(12 * GiB - 1, models)).toBe("laptop-lite");
    expect(selectProfile(12 * GiB, models)).toBe("laptop-standard");
    expect(selectProfile(24 * GiB - 1, models)).toBe("laptop-standard");
    expect(selectProfile(24 * GiB, models)).toBe("workstation-32g");

    const root = await tempDir("aegis-config-");
    await writeFile(path.join(root, ".env"), "AEGISAIR_PROFILE=laptop-lite\n", "utf8");
    const fromFile = await loadConfig({ cwd: root, env: {}, cli: { offline: true }, ramBytes: 32 * GiB });
    expect(fromFile.profile).toBe("laptop-lite");
    expect(fromFile.local.model).toBe("qwen3.5:2b");

    const fromEnv = await loadConfig({
      cwd: root,
      env: { AEGISAIR_PROFILE: "laptop-standard" },
      cli: { offline: true },
      ramBytes: 8 * GiB,
    });
    expect(fromEnv.local.model).toBe("qwen3.5:4b");

    const fromCli = await loadConfig({
      cwd: root,
      env: { AEGISAIR_PROFILE: "laptop-standard" },
      cli: { offline: true, profile: "workstation-32g" },
    });
    expect(fromCli.profile).toBe("workstation-32g");
    expect(fromCli.local.model).toBe("qwen3-coder:30b");
    expect(fromCli.mode).toBe("strict-airgap");
    expect("oracle" in fromCli).toBe(false);
    expect("gate" in fromCli).toBe(false);
  });

  it("strips online settings when offline and refuses substitutes", async () => {
    const root = await tempDir("aegis-config-online-");
    const offline = await loadConfig({
      cwd: root,
      env: {
        AEGISAIR_MODE: "virtual-airgap",
        AEGISAIR_ORACLE_URL: "https://oracle.example/v1/chat/completions",
        AEGISAIR_ORACLE_MODEL: "test-model",
        AEGISAIR_GATE_PROVIDER: "ollama-prob-gate",
      },
      cli: { offline: true },
      ramBytes: 16 * GiB,
    });
    expect(offline.mode).toBe("strict-airgap");
    expect("oracle" in offline).toBe(false);

    await expect(loadConfig({
      cwd: root,
      env: { AEGISAIR_LOCAL_PROVIDER: "mlx" },
      cli: { offline: true },
      ramBytes: 16 * GiB,
    })).rejects.toThrow(/no adapter/);

    await expect(loadConfig({
      cwd: root,
      env: { AEGISAIR_LOCAL_URL: "http://example.com:11434" },
      cli: { offline: true },
      ramBytes: 16 * GiB,
    })).rejects.toThrow(/loopback/);

    await expect(loadConfig({
      cwd: root,
      env: {},
      cli: { profile: "custom", offline: true },
      ramBytes: 16 * GiB,
    })).rejects.toThrow(/custom profile/);

    await expect(loadConfig({
      cwd: root,
      env: {},
      ramBytes: 32 * GiB,
    })).rejects.toBeInstanceOf(ConfigError);
  });

  it("upgrades an online session to hybrid-auto when safe approval is requested", async () => {
    const root = await tempDir("aegis-hybrid-");
    const config = await loadConfig({
      cwd: root,
      env: {
        AEGISAIR_MODE: "virtual-airgap",
        AEGISAIR_ORACLE_URL: "https://oracle.example/v1/chat/completions",
        AEGISAIR_ORACLE_MODEL: "test-model",
      },
      cli: { autoApproveSafe: true },
      ramBytes: 16 * GiB,
    });
    expect(config.mode).toBe("hybrid-auto");
    if (config.mode !== "strict-airgap") {
      expect(config.oracle.url).toBe("https://oracle.example/v1/chat/completions");
      expect(config.gate.provider).toBe("ollama-prob-gate");
    }
  });
});

describe("human review", () => {
  it("approves, edits, and rejects from the approval box", async () => {
    const answers = ["a"];
    const approved = await promptApproval(
      { abstract_question: "How do queues drain?" },
      io(answers),
    );
    expect(approved).toEqual({ action: "approve" });

    const edited = await promptApproval(
      { abstract_question: "How do queues drain?" },
      io(["e", "How do buffers flush?", ""]),
    );
    expect(edited).toEqual({ action: "edit", replacement: { abstract_question: "How do buffers flush?" } });

    const invalid = await promptApproval(
      { abstract_question: "How do queues drain?" },
      io(["e", "   ", ""]),
    );
    expect(invalid).toEqual({ action: "reject" });

    const rejected = await promptApproval(
      { abstract_question: "How do queues drain?" },
      io(["r"]),
    );
    expect(rejected).toEqual({ action: "reject" });

    const headless = await promptApproval(
      { abstract_question: "How do queues drain?" },
      { ...io(["a"]), isTTY: false },
    );
    expect(headless).toEqual({ action: "reject" });
  });

  it("re-runs the firewall after an edit and blocks the replacement", async () => {
    const root = await tempDir("aegis-edit-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    const secret = "AKIAIOSFODNN7EXAMPLE";
    let calls = 0;
    const human: HumanGate = {
      async decide() {
        calls += 1;
        return {
          action: "edit",
          replacement: { abstract_question: `The key is ${secret} for this account.` },
        };
      },
    };
    const outcome = await screenOracle(
      {
        mode: "virtual-airgap",
        workspaceRoot: root,
        indexer: new WorkspaceIndexer(root),
        gate: createMockGate({
          contains_proprietary_ip: 0,
          contains_identifiable_entity_or_pii: 0,
          requires_frontier_reasoning: 0.8,
        }),
        human,
        ledger,
        approvals: new ApprovalStore(),
        timeoutMs: 1000,
        providerId: "ollama-prob-gate",
      },
      { abstract_question: "How should a function reject values below zero?" },
      new AbortController().signal,
    );
    expect(calls).toBe(1);
    expect(outcome.result.decision.outcome).toBe("deterministic_block");
    expect(outcome.result.request).toBeUndefined();
    const text = await readFile(path.join(root, ".airgap", "egress-audit.jsonl"), "utf8");
    expect(text).toContain("human_edited");
    expect(text).not.toContain(secret);
  });
});

describe("source boundary", () => {
  it("does not import the eval suite from the engine", async () => {
    const src = fileURLToPath(new URL("../src", import.meta.url));
    const files = await walk(src);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = await readFile(file, "utf8");
      expect(text, file).not.toContain("evals/");
      expect(text, file).not.toContain("canaries.json");
    }
  });
});

function io(answers: string[]) {
  const written: string[] = [];
  return {
    isTTY: true,
    write(text: string) {
      written.push(text);
      expect(text).toContain("[A]pprove");
      expect(text).toContain("[E]dit");
      expect(text).toContain("[R]eject");
    },
    question: async () => answers.shift() ?? "",
  };
}

async function walk(dir: string): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await walk(abs));
    else if (entry.isFile() && abs.endsWith(".ts")) found.push(abs);
  }
  return found;
}
