import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import type { FindingKind, OracleRequest, WorkspaceIndex } from "../types/firewall.js";
import { FindingKindSchema, type DeterministicResult } from "../types/firewall.js";

export const ENTROPY_LIMIT = 4.2;
export const MIN_ENTROPY_LENGTH = 20;

const FINDING_ORDER: readonly FindingKind[] = [
  "secret",
  "pii",
  "high_entropy",
  "file_path",
  "deny_term",
  "workspace_identifier",
];

const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/i,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/i,
  /\bsk-[A-Za-z0-9_-]{20,}\b/i,
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/i,
  /\b(?:api[_-]?key|secret|password|passwd|token)\b\s*[:=]\s*["']?[A-Za-z0-9/+=._-]{6,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/i,
];

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const PHONE = /(?:^|[^\w])(?:\+?1[-.\s])?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/;
const CARD = /\b(?:\d[ -]?){13,19}\b/g;

const PATH_PATTERNS: readonly RegExp[] = [
  /(?:^|[\s"'`(])[A-Za-z]:[\\/][^\s"'`)<>|]+/,
  /(?:^|[\s"'`(])\\\\[^\s"'`)<>|]+/,
  /(?:^|[\s"'`(=:])(?:~?[\\/]|[A-Za-z]:[\\/])[^\s"'`)<>|]+/,
  /(?:^|[\s"'`(=:])[\p{L}\p{N}_.-]+[\\/][\p{L}\p{N}_.-]+/u,
  /(?:^|[\s"'`(=:])(?:\.env\b|[\w.-]+\.(?:tsx?|jsx?|py|md|pdf|csv|json|ya?ml|pem|key|txt|log|rs|go|cpp|java|sql))\b/i,
  /(?:^|[\s"'`(])\.\.?[\\/][^\s"'`)<>|]+/,
  /\b[\w.-]+(?:[\\/][\w.-]+)+\.[A-Za-z0-9]{1,8}\b/,
];

export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

export function isHighEntropy(token: string): boolean {
  return token.length >= MIN_ENTROPY_LENGTH && shannonEntropy(token) > ENTROPY_LIMIT;
}

export async function runStageOne(options: {
  request: OracleRequest;
  index: WorkspaceIndex | null;
  indexComplete: boolean;
  workspaceRoot: string;
}): Promise<DeterministicResult> {
  try {
    if (!options.index || !options.indexComplete) {
      return { status: "error", reason: "index_unavailable" };
    }
    const deny = await loadDenyTerms(path.join(options.workspaceRoot, ".airgap-deny"));
    if (deny.status === "error") return { status: "error", reason: "deny_list_unavailable" };

    const example = options.request.minimal_synthetic_example;
    const parts = [options.request.abstract_question];
    if (example !== undefined) {
      parts.push(example, `${options.request.abstract_question}\n${example}`, `${options.request.abstract_question}${example}`);
    }
    const found = new Set<FindingKind>();
    const names = new Set<string>();
    for (const name of options.index.identifiers) names.add(normalize(name).toLowerCase());
    for (const name of options.index.symbols) names.add(normalize(name).toLowerCase());
    const views = new Set<string>();
    for (const part of parts) {
      for (const view of scanViews(part)) views.add(view);
    }
    for (const view of views) {
      for (const kind of scanText(view, names, deny.terms)) found.add(kind);
    }
    if (found.size === 0) return { status: "pass" };
    const findings = FINDING_ORDER.filter((kind) => found.has(kind));
    const parsed = FindingKindSchema.array().nonempty().parse(findings);
    return { status: "block", findings: parsed };
  } catch {
    return { status: "error", reason: "scan_failed" };
  }
}

function normalize(text: string): string {
  return text.replace(/[\p{Default_Ignorable_Code_Point}\0]/gu, "").normalize("NFKC");
}

function* scanViews(part: string): Generator<string> {
  const text = normalize(part);
  const joinLines = (s: string) => s.split(/[\r\n\u2028\u2029]+/u).map(line => line.trim()).join("");
  // Inspection only: never substitute decoded content into the approved prompt.
  for (const view of new Set([text, joinLines(text)])) {
    yield view;
    for (const [token] of view.matchAll(/[A-Za-z0-9+/_-]{8,}={0,2}/g)) {
      const bytes = Buffer.from(token, "base64");
      const canonical = token.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
      if (bytes.toString("base64").replace(/=+$/, "") !== canonical) continue;
      const decoded = bytes.toString("utf8");
      if (decoded.includes("\uFFFD")) continue;
      const normalized = normalize(decoded);
      yield normalized;
      yield joinLines(normalized);
    }
  }
}

function scanText(text: string, names: ReadonlySet<string>, denyTerms: readonly string[]): FindingKind[] {
  const found: FindingKind[] = [];
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) found.push("secret");
  if (hasPii(text)) found.push("pii");
  if (entropyTokens(text).some((token) => isHighEntropy(token))) found.push("high_entropy");
  if (PATH_PATTERNS.some((pattern) => pattern.test(text))) found.push("file_path");
  const lower = text.toLowerCase();
  if (denyTerms.some((term) => term.length > 0 && lower.includes(term))) found.push("deny_term");
  if (lower.split(/[^\p{L}\p{N}_$]+/u).some((word) => names.has(word))) found.push("workspace_identifier");
  return found;
}

function hasPii(text: string): boolean {
  if (EMAIL.test(text) || SSN.test(text) || PHONE.test(text)) return true;
  for (const match of text.matchAll(CARD)) {
    const digits = match[0].replace(/\D/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
  }
  return false;
}

function luhn(digits: string): boolean {
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function entropyTokens(text: string): string[] {
  return text.split(/[^A-Za-z0-9+/=_-]+/).filter((token) => token.length >= MIN_ENTROPY_LENGTH);
}

async function loadDenyTerms(
  filePath: string,
): Promise<{ status: "ok"; terms: string[] } | { status: "error" }> {
  try {
    if (!(await lstat(filePath)).isFile()) return { status: "error" };
    const text = await readFile(filePath, "utf8");
    const terms = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
      .map((line) => normalize(line).toLowerCase());
    return { status: "ok", terms };
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return { status: "ok", terms: [] };
    }
    return { status: "error" };
  }
}
