import { request } from "node:http";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openLedger } from "../src/audit/ledger.js";
import { emptyStats } from "../src/agent/events.js";
import { startDashboard } from "../src/dashboard/server.js";
import { tempDir } from "./helpers.js";

describe("localhost inspector", () => {
  it("serves status, audit, and live events on loopback only", async () => {
    const root = await tempDir("aegis-dash-");
    const ledger = await openLedger(path.join(root, ".airgap", "egress-audit.jsonl"));
    await ledger.append({
      attemptId: randomUUID(),
      mode: "strict-airgap",
      requestHash: null,
      event: { kind: "decision", decision: { outcome: "blocked_offline" } },
    });
    const stats = emptyStats();
    stats.firewallBlocks = 2;
    const dashboard = await startDashboard({
      workspaceRoot: root,
      posture: "virtual-airgap",
      profile: "laptop-standard",
      localModel: "qwen3.5:4b",
      gateModel: "qwen3.5:4b",
      oracleModel: null,
      ledger,
      stats,
    }, { port: 0 });
    expect(dashboard.port).toBeGreaterThan(0);

    try {
      const page = await get(dashboard.port, "/inspector");
      expect(page.status).toBe(200);
      expect(page.body).toContain("EventSource");
      expect(page.body).toContain("/api/status");
      expect(page.body).toContain("/api/audit");
      expect(page.body).toContain("Simulate Demo Event Stream");

      const status = await get(dashboard.port, "/api/status");
      expect(status.status).toBe(200);
      const statusJson = JSON.parse(status.body) as {
        posture: string;
        models: { local: string; oracle: string | null };
        stats: { firewallBlocks: number };
        workspace: { files: number };
      };
      expect(statusJson.posture).toBe("virtual-airgap");
      expect(statusJson.models.local).toBe("qwen3.5:4b");
      expect(statusJson.models.oracle).toBeNull();
      expect(statusJson.stats.firewallBlocks).toBe(2);
      expect(statusJson.workspace.files).toBeGreaterThan(0);

      const audit = await get(dashboard.port, "/api/audit");
      expect(audit.status).toBe(200);
      const auditJson = JSON.parse(audit.body) as {
        verification: { valid: boolean; entries: number };
        entries: unknown[];
      };
      expect(auditJson.verification.valid).toBe(true);
      expect(auditJson.verification.entries).toBe(1);
      expect(auditJson.entries).toHaveLength(1);

      const forbidden = await get(dashboard.port, "/api/status", { host: "evil.example" });
      expect(forbidden.status).toBe(403);

      const stream = await readEvents(dashboard.port, () => {
        dashboard.publish({ kind: "local_final", text: "private local answer" });
        dashboard.publish({ kind: "outbound", text: "Explain a queue.", status: 200 });
        dashboard.publish({ kind: "firewall_pass" });
      });
      expect(stream).toContain("\"kind\":\"firewall_pass\"");
      expect(stream).toContain("\"firewallBlocks\":2");
      expect(stream).toContain('"gate":"qwen3.5:4b"');
      expect(stream).toContain("Explain a queue.");
      expect(stream).not.toContain("private local answer");
      expect(stream).toContain("event: audit");
      expect(stream).toContain('"valid":true');
    } finally {
      await dashboard.close();
    }
  });
});

function get(
  port: number,
  pathName: string,
  headers?: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: "127.0.0.1",
      port,
      path: pathName,
      method: "GET",
      headers: { host: `127.0.0.1:${port}`, ...headers },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function readEvents(port: number, publish: () => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: "127.0.0.1",
      port,
      path: "/events",
      method: "GET",
      headers: { host: `127.0.0.1:${port}`, accept: "text/event-stream" },
    }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`events status ${res.statusCode ?? 0}`));
        return;
      }
      publish();
      let body = "";
      res.on("data", (chunk: Buffer) => {
        body += chunk.toString("utf8");
        if (body.includes("firewall_pass") && body.includes("event: audit")) {
          req.destroy();
          resolve(body);
        }
      });
    });
    req.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error);
    });
    req.end();
  });
}
