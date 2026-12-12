import type { SessionStats } from "../agent/events.js";

export function formatSummary(stats: SessionStats): string {
  const rows: [string, string][] = [
    ["Local calls", String(stats.localCalls)],
    ["Prompt tokens", String(stats.promptTokens)],
    ["Completion tokens", String(stats.completionTokens)],
    ["Latency", `${stats.latencyMs} ms`],
    ["Firewall blocks", String(stats.firewallBlocks)],
    ["Firewall passes", String(stats.firewallPasses)],
    ["Oracle calls", String(stats.oracleCalls)],
    ["Rewrites", String(stats.rewrites)],
    ["Tool calls", String(stats.toolCalls)],
  ];
  const label = Math.max(...rows.map((row) => row[0].length));
  const value = Math.max(...rows.map((row) => row[1].length));
  const rule = "─".repeat(label + value + 5);
  const body = rows.map(([name, amount]) => `│ ${name.padEnd(label)} │ ${amount.padStart(value)} │`);
  return [`Session`, `┌${rule}┐`, ...body, `└${rule}┘`].join("\n");
}
