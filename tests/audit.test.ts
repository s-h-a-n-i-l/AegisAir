import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalJson, GENESIS_HASH, sha256 } from "../src/audit/canonical.js";
import { openLedger, verifyAuditChain } from "../src/audit/ledger.js";
import { harvestTrace } from "../src/audit/trace_harvester.js";
import { sourceFingerprint } from "../src/firewall/ast_indexer.js";
import { AuditBodySchema } from "../src/types/audit.js";
import { tempDir } from "./helpers.js";

describe("audit hash chain", () => {
  it("round-trips, and detects a flipped hash, a relinked previous hash, and a bad sequence", async () => {
    const root = await tempDir("aegis-audit-");
    const file = path.join(root, ".airgap", "egress-audit.jsonl");
    const ledger = await openLedger(file);
    await ledger.append({
      attemptId: randomUUID(),
      mode: "strict-airgap",
      requestHash: null,
      event: { kind: "decision", decision: { outcome: "blocked_offline" } },
    });
    await ledger.append({
      attemptId: randomUUID(),
      mode: "strict-airgap",
      requestHash: null,
      event: { kind: "delivery", status: "failed" },
    });
    const ok = await verifyAuditChain(file);
    expect(ok.valid).toBe(true);
    if (ok.valid) expect(ok.entries).toBe(2);

    const lines = (await readFile(file, "utf8")).split(/\n/).filter((line) => line.length > 0);
    const flipped = JSON.parse(lines[0] ?? "{}") as { hash: string };
    flipped.hash = `${flipped.hash.slice(0, 63)}${flipped.hash.endsWith("0") ? "1" : "0"}`;
    await writeFile(file, `${canonicalJson(flipped)}\n${lines[1]}\n`, "utf8");
    const mismatch = await verifyAuditChain(file);
    expect(mismatch).toMatchObject({ valid: false, line: 1, reason: "hash_mismatch" });

    await writeFile(file, `${lines[0]}\n${lines[1]}\n`, "utf8");
    const second = JSON.parse(lines[1] ?? "{}") as Record<string, unknown>;
    delete second["hash"];
    second["previousHash"] = GENESIS_HASH;
    const relinked = { ...second, hash: sha256(canonicalJson(AuditBodySchema.parse(second))) };
    await writeFile(file, `${lines[0]}\n${canonicalJson(relinked)}\n`, "utf8");
    const broken = await verifyAuditChain(file);
    expect(broken).toMatchObject({ valid: false, line: 2, reason: "broken_link" });

    const sequenced = JSON.parse(lines[1] ?? "{}") as Record<string, unknown>;
    delete sequenced["hash"];
    sequenced["sequence"] = 3;
    const resealed = { ...sequenced, hash: sha256(canonicalJson(AuditBodySchema.parse(sequenced))) };
    await writeFile(file, `${lines[0]}\n${canonicalJson(resealed)}\n`, "utf8");
    const sequence = await verifyAuditChain(file);
    expect(sequence).toMatchObject({ valid: false, line: 2, reason: "bad_sequence" });
  });

  it("accepts an empty file and rejects a missing file", async () => {
    const root = await tempDir("aegis-empty-audit-");
    const empty = path.join(root, "empty.jsonl");
    await writeFile(empty, "", "utf8");
    const result = await verifyAuditChain(empty);
    expect(result).toEqual({ valid: true, entries: 0, head: GENESIS_HASH });
    const missing = await verifyAuditChain(path.join(root, "missing.jsonl"));
    expect(missing).toEqual({ valid: false, line: 1, reason: "unreadable" });
  });

  it("harvests a matching test run and a user verify, and skips stale or unrecognized commands", async () => {
    const root = await tempDir("aegis-trace-");
    await writeFile(path.join(root, "widget.py"), "def widget_alpha():\n    return 1\n", "utf8");
    const fingerprint = await sourceFingerprint(root);
    const messages = [{ role: "user" as const, text: "Check the widget." }];
    const skipped = await harvestTrace({
      workspaceRoot: root,
      profile: "laptop-standard",
      mode: "strict-airgap",
      messages,
      verification: { source: "tests", callId: "t", exitCode: 0 },
      testCommand: "echo ok",
      fingerprintBefore: fingerprint,
      fingerprintAfter: fingerprint,
    });
    expect(skipped).toBeNull();

    const stale = await harvestTrace({
      workspaceRoot: root,
      profile: "laptop-standard",
      mode: "strict-airgap",
      messages,
      verification: { source: "tests", callId: "t", exitCode: 0 },
      testCommand: "pnpm test",
      fingerprintBefore: fingerprint,
      fingerprintAfter: "0".repeat(64),
    });
    expect(stale).toBeNull();

    const harvested = await harvestTrace({
      workspaceRoot: root,
      profile: "laptop-standard",
      mode: "strict-airgap",
      messages,
      verification: { source: "tests", callId: "t", exitCode: 0 },
      testCommand: "pnpm test",
      fingerprintBefore: fingerprint,
      fingerprintAfter: fingerprint,
    });
    expect(harvested?.verification).toEqual({ source: "tests", callId: "t", exitCode: 0 });

    const verified = await harvestTrace({
      workspaceRoot: root,
      profile: "laptop-standard",
      mode: "strict-airgap",
      messages,
      verification: { source: "user", command: "/verify" },
    });
    expect(verified?.verification).toEqual({ source: "user", command: "/verify" });
    const text = await readFile(path.join(root, ".airgap", "training-traces.jsonl"), "utf8");
    expect(text).toContain("widget");
  });
});
