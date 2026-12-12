import { mkdir, open, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { LocalMessage } from "../types/agent.js";
import type { InspectorEvent } from "../types/audit.js";
import {
  TrainingTraceSchema,
  type TraceVerification,
  type TrainingTrace,
} from "../types/audit.js";
import type { ProfileName, SecurityMode } from "../types/config.js";
import { canonicalJson, sha256 } from "./canonical.js";
import type { InspectorBus } from "./ledger.js";

export function traceLogPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, ".airgap", "training-traces.jsonl");
}

const TEST_COMMAND =
  /^(?:pnpm(?:\s+\S+)*\s+test|npm\s+test|npm\s+run\s+test|npx\s+vitest(?:\s+\S+)*|vitest(?:\s+\S+)*|pytest(?:\s+\S+)*|python\s+-m\s+pytest(?:\s+\S+)*)$/;

export function isRecognizedTestCommand(command: string): boolean {
  return TEST_COMMAND.test(command.trim());
}

export interface HarvestInput {
  workspaceRoot: string;
  profile: ProfileName;
  mode: SecurityMode;
  messages: readonly LocalMessage[];
  verification: TraceVerification;
  /** Required when verification.source is "tests". */
  testCommand?: string;
  fingerprintBefore?: string;
  fingerprintAfter?: string;
  bus?: InspectorBus;
}

/**
 * Append one trajectory only after a recognized local test success for the
 * current sources, or after the operator types /verify. Sensitive messages
 * stay in the local trace file and are never forwarded.
 */
export async function harvestTrace(input: HarvestInput): Promise<TrainingTrace | null> {
  if (input.verification.source === "tests") {
    if (!input.testCommand || !isRecognizedTestCommand(input.testCommand)) return null;
    if (!input.fingerprintBefore || input.fingerprintBefore !== input.fingerprintAfter) return null;
  }

  const trace = TrainingTraceSchema.parse({
    version: 1,
    traceId: randomUUID(),
    verifiedAt: new Date().toISOString(),
    profile: input.profile,
    mode: input.mode,
    messages: [...input.messages],
    verification: input.verification,
  });

  const filePath = traceLogPath(input.workspaceRoot);
  const digest = sha256(canonicalJson({ messages: trace.messages, verification: trace.verification }));
  if (await alreadyHarvested(filePath, digest)) return null;

  await mkdir(path.dirname(filePath), { recursive: true });
  const handle = await open(filePath, "a");
  try {
    await handle.write(`${canonicalJson(trace)}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }

  input.bus?.emit({
    kind: "trace",
    trace: {
      version: trace.version,
      traceId: trace.traceId,
      verifiedAt: trace.verifiedAt,
      profile: trace.profile,
      mode: trace.mode,
      verification: trace.verification,
    },
  });
  return trace;
}

async function alreadyHarvested(filePath: string, digest: string): Promise<boolean> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    return false;
  }
  const lines = text.split(/\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  for (const line of lines) {
    if (line.length === 0) continue;
    try {
      const parsed = TrainingTraceSchema.parse(JSON.parse(line));
      const existing = sha256(canonicalJson({ messages: parsed.messages, verification: parsed.verification }));
      if (existing === digest) return true;
    } catch {
      continue;
    }
  }
  return false;
}
