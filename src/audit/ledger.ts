import { constants } from "node:fs";
import { lstat, mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import { AirGapViolationError } from "../errors.js";
import type { InspectorEvent } from "../types/audit.js";
import {
  AuditBodySchema,
  AuditEntrySchema,
  type AuditEntry,
  type AuditEvent,
  type AuditVerification,
  type Sha256,
} from "../types/audit.js";
import type { SecurityMode } from "../types/config.js";
import { GENESIS_HASH, canonicalJson, sha256 } from "./canonical.js";

export interface InspectorBus {
  emit(event: InspectorEvent): void;
}

export function auditLogPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, ".airgap", "egress-audit.jsonl");
}

const locks = new Map<string, Promise<void>>();

function withLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(filePath) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  locks.set(
    filePath,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

async function checkLocation(filePath: string): Promise<void> {
  if (!(await lstat(path.dirname(filePath))).isDirectory()) {
    throw new AirGapViolationError("Audit directory is not a regular directory.");
  }
  const info = await lstat(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (info && (!info.isFile() || info.nlink !== 1)) {
    throw new AirGapViolationError("Audit log must be a private regular file.");
  }
}

export async function verifyAuditChain(filePath: string): Promise<AuditVerification> {
  return (await readAuditSnapshot(filePath)).verification;
}

export async function readAuditSnapshot(filePath: string): Promise<{
  verification: AuditVerification;
  entries: AuditEntry[];
}> {
  try {
    await checkLocation(filePath);
    const entries: AuditEntry[] = [];
    const verification = verifyText(await readFile(filePath, "utf8"), entries);
    return { verification, entries: verification.valid ? entries : [] };
  } catch {
    return { verification: { valid: false, line: 1, reason: "unreadable" }, entries: [] };
  }
}

function verifyText(text: string, entries: AuditEntry[]): AuditVerification {
  if (text === "") {
    return { valid: true, entries: 0, head: GENESIS_HASH };
  }

  const lines = text.split(/\n/);
  if (lines.pop() !== "") return { valid: false, line: lines.length + 1, reason: "invalid_entry" };

  let expectedPrevious: Sha256 = GENESIS_HASH;
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index];
    if (line === undefined || line.length === 0) {
      return { valid: false, line: lineNumber, reason: "invalid_entry" };
    }
    let raw: unknown;
    try {
      raw = JSON.parse(line) as unknown;
    } catch {
      return { valid: false, line: lineNumber, reason: "invalid_entry" };
    }
    const parsed = AuditEntrySchema.safeParse(raw);
    if (!parsed.success) {
      return { valid: false, line: lineNumber, reason: "invalid_entry" };
    }
    const entry = parsed.data;
    if (entry.sequence !== lineNumber) {
      return { valid: false, line: lineNumber, reason: "bad_sequence" };
    }
    if (entry.previousHash !== expectedPrevious) {
      return { valid: false, line: lineNumber, reason: "broken_link" };
    }
    const { hash, ...body } = entry;
    let recomputed: string;
    try {
      recomputed = sha256(canonicalJson(AuditBodySchema.parse(body)));
    } catch {
      return { valid: false, line: lineNumber, reason: "hash_mismatch" };
    }
    if (recomputed !== hash) {
      return { valid: false, line: lineNumber, reason: "hash_mismatch" };
    }
    entries.push(entry);
    expectedPrevious = hash;
  }

  return { valid: true, entries: lines.length, head: expectedPrevious };
}

export class AuditLedger {
  private constructor(
    readonly filePath: string,
    private head: Sha256,
    private nextSequence: number,
    private haltedFlag: boolean,
    private readonly bus: InspectorBus | undefined,
  ) {}

  static async open(filePath: string, bus?: InspectorBus): Promise<AuditLedger> {
    filePath = path.resolve(filePath);
    try {
      await mkdir(path.dirname(filePath), { recursive: true });
      await checkLocation(filePath);
      await (await open(filePath, "a", 0o600)).close();
    } catch {
      return new AuditLedger(filePath, GENESIS_HASH, 1, true, bus);
    }
    const verification = await verifyAuditChain(filePath);
    if (!verification.valid) {
      return new AuditLedger(filePath, GENESIS_HASH, 1, true, bus);
    }
    return new AuditLedger(filePath, verification.head, verification.entries + 1, false, bus);
  }

  get halted(): boolean {
    return this.haltedFlag;
  }

  get sequenceHead(): { sequence: number; head: Sha256 } {
    return { sequence: this.nextSequence, head: this.head };
  }

  async readAll(): Promise<AuditEntry[]> {
    return withLock(this.filePath, () => this.checkedEntries());
  }

  private async checkedEntries(): Promise<AuditEntry[]> {
    const { verification, entries } = await readAuditSnapshot(this.filePath);
    if (this.haltedFlag || !verification.valid || verification.head !== this.head ||
        verification.entries !== this.nextSequence - 1) {
      this.haltedFlag = true;
      throw new AirGapViolationError("Audit ledger no longer matches this session.");
    }
    return entries;
  }

  async append(input: {
    attemptId: string;
    mode: SecurityMode;
    requestHash: string | null;
    event: AuditEvent;
  }): Promise<AuditEntry> {
    if (this.haltedFlag) {
      throw new AirGapViolationError("Audit ledger is unavailable.");
    }
    return withLock(this.filePath, async () => {
      await this.checkedEntries();
      const body = AuditBodySchema.parse({
        version: 1,
        sequence: this.nextSequence,
        timestamp: new Date().toISOString(),
        attemptId: input.attemptId,
        mode: input.mode,
        requestHash: input.requestHash,
        event: input.event,
        previousHash: this.head,
      });
      const hash = sha256(canonicalJson(body));
      const entry = AuditEntrySchema.parse({ ...body, hash });
      const line = `${canonicalJson(entry)}\n`;
      try {
        const handle = await open(this.filePath, constants.O_WRONLY | constants.O_APPEND);
        try {
          await handle.writeFile(line, "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
      } catch (error) {
        this.haltedFlag = true;
        throw error;
      }
      this.head = hash;
      this.nextSequence += 1;
      this.bus?.emit({ kind: "egress", entry });
      return entry;
    });
  }
}

export async function openLedger(filePath: string, bus?: InspectorBus): Promise<AuditLedger> {
  return AuditLedger.open(filePath, bus);
}
