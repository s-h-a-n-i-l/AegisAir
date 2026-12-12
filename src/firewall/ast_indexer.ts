import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { WorkspaceIndex } from "../types/firewall.js";

const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "coverage",
  ".git",
  ".airgap",
  ".venv",
  "venv",
  "__pycache__",
  "build",
  "out",
]);

const SOURCE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py"]);

const STOP = new Set([
  "abstract", "any", "as", "async", "await", "boolean", "break", "case", "catch", "class", "const",
  "continue", "debugger", "declare", "default", "delete", "do", "else", "enum", "export", "extends",
  "false", "finally", "for", "from", "function", "get", "if", "implements", "import", "in",
  "instanceof", "interface", "let", "module", "namespace", "never", "new", "null", "number",
  "object", "of", "package", "private", "protected", "public", "return", "set", "static", "string",
  "super", "switch", "symbol", "this", "throw", "true", "try", "type", "typeof", "undefined", "var",
  "void", "while", "with", "yield",
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif",
  "else", "except", "false", "finally", "for", "from", "global", "if", "import", "in", "is",
  "lambda", "none", "nonlocal", "not", "or", "pass", "raise", "return", "true", "try", "while",
  "with", "yield", "self",
  "data", "file", "path", "name", "value", "index", "error", "result", "config", "model", "request",
  "response", "text", "line", "lines", "read", "write", "list", "search", "query", "output", "input",
  "status", "message", "code", "test", "tests", "main", "init", "setup", "utils", "helper", "helpers",
  "types", "src", "node", "args", "kwargs", "params", "options", "item", "items", "key", "keys",
  "content", "buffer", "stream", "dir", "user", "users", "token", "tokens", "prompt", "system",
  "tool", "tools", "call", "calls", "step", "steps", "agent", "local", "oracle", "gate", "score",
  "scores", "audit", "trace", "hash", "mode", "profile", "workspace", "root", "timeout", "signal",
  "string", "number", "boolean", "array", "object", "promise", "error", "console", "window",
  "document", "exports", "require", "process", "buffer", "json", "math", "date", "regexp", "map",
  "set", "symbol", "constructor", "prototype", "tostring", "valueof", "length", "push", "pop",
  "join", "split", "trim", "slice", "filter", "reduce", "foreach", "callback", "resolve", "reject",
  "then", "catch", "async", "await", "undefined", "nan", "infinity",
]);

export interface IndexSnapshot {
  readonly index: WorkspaceIndex;
  readonly fingerprint: string;
  readonly complete: boolean;
}

interface SourceFile {
  rel: string;
  abs: string;
}

export class WorkspaceIndexer {
  private snapshot: IndexSnapshot | null = null;

  constructor(readonly root: string) {}

  invalidate(): void {
    this.snapshot = null;
  }

  async current(): Promise<IndexSnapshot> {
    try {
      return await this.refresh();
    } catch {
      this.invalidate();
      return { index: { identifiers: new Set(), symbols: new Set() }, fingerprint: "", complete: false };
    }
  }

  private async refresh(): Promise<IndexSnapshot> {
    const fingerprint = await sourceFingerprint(this.root);
    if (this.snapshot && this.snapshot.complete && this.snapshot.fingerprint === fingerprint) {
      return this.snapshot;
    }
    const built = await buildIndex(this.root, fingerprint);
    const after = await sourceFingerprint(this.root);
    if (built.complete && after !== fingerprint) {
      this.snapshot = {
        index: { identifiers: new Set(), symbols: new Set() },
        fingerprint: after,
        complete: false,
      };
      return this.snapshot;
    }
    this.snapshot = built;
    return built;
  }
}

export async function sourceFingerprint(root: string): Promise<string> {
  const files = await collectSources(root);
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(`${file.rel}\0`).update(createHash("sha256").update(await readFile(file.abs)).digest());
  }
  return hash.digest("hex");
}

async function buildIndex(root: string, fingerprint: string): Promise<IndexSnapshot> {
  const identifiers = new Set<string>();
  const symbols = new Set<string>();
  let complete = true;
  let files: SourceFile[];
  try {
    files = await collectSources(root);
  } catch {
    return { index: { identifiers, symbols }, fingerprint, complete: false };
  }
  for (const file of files) {
    try {
      const buffer = await readFile(file.abs);
      if (buffer.includes(0)) {
        complete = false;
        continue;
      }
      const kind = file.rel.toLowerCase().endsWith(".py") ? "py" : "js";
      const source = stripComments(new TextDecoder("utf-8", { fatal: true }).decode(buffer).normalize("NFKC"), kind);
      for (const name of declaredNames(source)) {
        if (!isProprietary(name)) continue;
        symbols.add(name);
        identifiers.add(name);
      }
      for (const name of identifierNames(source)) {
        if (!isProprietary(name)) continue;
        identifiers.add(name);
      }
    } catch {
      complete = false;
    }
  }
  return { index: { identifiers, symbols }, fingerprint, complete };
}

async function collectSources(root: string): Promise<SourceFile[]> {
  const found: SourceFile[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (dir === undefined) break;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SOURCE_EXT.has(ext)) continue;
      if (entry.name.endsWith(".min.js") || entry.name.endsWith(".d.ts") || entry.name.endsWith(".map")) {
        continue;
      }
      const rel = path.relative(root, abs).split(path.sep).join("/");
      found.push({ rel, abs });
    }
  }
  found.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  return found;
}

export function isProprietary(name: string): boolean {
  if (name.length < 4 || name.length > 80) return false;
  const lower = name.toLowerCase();
  if (STOP.has(lower)) return false;
  if (name.startsWith("_") && name.replace(/_/g, "").length < 4) return false;
  const camel = /[a-z][A-Z]/.test(name) || /[A-Z][a-z]/.test(name);
  const snake = name.includes("_");
  const digit = /\d/.test(name);
  if (camel || snake || digit) return true;
  return name.length >= 10;
}

function declaredNames(source: string): string[] {
  const patterns = [
    /\b(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
    /\bclass\s+([A-Za-z_$][\w$]*)/g,
    /\b(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/g,
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g,
    /\bdef\s+([A-Za-z_]\w*)/g,
  ];
  const names: string[] = [];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const name = match[1];
      if (name) names.push(name);
    }
  }
  return names;
}

function identifierNames(source: string): string[] {
  return [...source.matchAll(/[\p{ID_Start}_$][\p{ID_Continue}$]{3,}/gu)].map((match) => match[0]);
}

function stripComments(source: string, kind: "js" | "py"): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < source.length; i += 1) {
    const current = source[i] ?? "";
    const next = source[i + 1];
    if (quote) {
      out += current;
      if (current === "\\" && kind === "js") {
        out += next ?? "";
        i += 1;
        continue;
      }
      if (current === quote) quote = null;
      continue;
    }
    if (current === "\"" || current === "'" || (current === "`" && kind === "js")) {
      quote = current;
      out += current;
      continue;
    }
    if (kind === "js" && current === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    if (kind === "js" && current === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 1;
      out += " ";
      continue;
    }
    if (kind === "py" && current === "#") {
      while (i < source.length && source[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    out += current;
  }
  return out;
}
