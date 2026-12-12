import { readdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ToolInput, ToolOutput } from "../types/agent.js";
import { DeniedPathError, EditMismatchError, isInside, type WorkspaceJail } from "./jail.js";

const MAX_LIST = 500;
const MAX_GREP = 200;
const MAX_CHARS = 32_000;
const MAX_LINES = 400;

const ALWAYS_SKIP = new Set(["node_modules", ".git", ".airgap", "dist", "coverage"]);

export async function listFiles(
  jail: WorkspaceJail,
  input: ToolInput<"list_files">,
): Promise<ToolOutput<"list_files">> {
  const target = await jail.resolve(input.path ?? ".");
  assertNotSensitive(jail.root, target);
  const recursive = input.recursive ?? true;
  const rules = await loadIgnore(jail);
  const info = await readdir(target, { withFileTypes: true }).catch(() => null);
  if (!info) {
    const rel = relativePosix(jail.root, target);
    if (ignored(rel, false, rules) || isSensitiveRelative(rel)) {
      throw new DeniedPathError();
    }
    return { paths: [rel], truncated: false };
  }
  const paths: string[] = [];
  let truncated = false;
  const stack = [target];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (dir === undefined) break;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (ALWAYS_SKIP.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (!(await staysInside(jail.root, abs))) continue;
      const rel = relativePosix(jail.root, abs);
      const isDir = entry.isDirectory();
      if (ignored(rel, isDir, rules) || isSensitiveRelative(rel)) continue;
      if (isDir) {
        if (recursive || dir === target) {
          if (recursive) stack.push(abs);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      if (paths.length >= MAX_LIST) {
        truncated = true;
        break;
      }
      paths.push(rel);
    }
    if (truncated) break;
  }
  paths.sort();
  return { paths, truncated };
}

export async function grepSearch(
  jail: WorkspaceJail,
  input: ToolInput<"grep_search">,
): Promise<ToolOutput<"grep_search">> {
  const root = await jail.resolve(input.path ?? ".");
  assertNotSensitive(jail.root, root);
  const rules = await loadIgnore(jail);
  const files = await walkFiles(jail.root, root, rules);
  const matches: { path: string; line: number; text: string }[] = [];
  let truncated = false;
  for (const file of files) {
    const buffer = await readFile(await jail.resolve(file.abs));
    if (buffer.includes(0)) continue;
    const lines = buffer.toString("utf8").split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      if (!line.includes(input.query)) continue;
      if (matches.length >= MAX_GREP) {
        truncated = true;
        break;
      }
      matches.push({
        path: file.rel,
        line: index + 1,
        text: line.length > 500 ? line.slice(0, 500) : line,
      });
    }
    if (truncated) break;
  }
  return { matches, truncated };
}

export async function readFileWindow(
  jail: WorkspaceJail,
  input: ToolInput<"read_file">,
): Promise<ToolOutput<"read_file">> {
  const abs = await jail.resolve(input.path);
  assertNotSensitive(jail.root, abs);
  const raw = await readFile(abs, "utf8");
  return windowText(raw, input.startLine, input.lineCount);
}

export function windowText(
  raw: string,
  startLine: number | undefined,
  lineCount: number | undefined,
): ToolOutput<"read_file"> {
  const lines = raw.split(/\r?\n/);
  const start = Math.max(1, startLine ?? 1);
  const begin = start - 1;
  if (begin >= lines.length) return { text: "", truncated: false };
  const wanted = lineCount ?? lines.length - begin;
  const take = Math.min(wanted, MAX_LINES);
  const slice = lines.slice(begin, begin + take);
  let truncated = begin + take < lines.length && (lineCount === undefined || lineCount > take);
  let text = slice.join("\n");
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    truncated = true;
  }
  return { text, truncated };
}

export async function createFile(
  jail: WorkspaceJail,
  input: ToolInput<"create_file">,
): Promise<ToolOutput<"create_file">> {
  const parent = await jail.resolve(path.dirname(input.path));
  const file = path.join(parent, path.basename(input.path));
  if (!isInside(jail.root, file)) throw new DeniedPathError();
  assertNotSensitive(jail.root, file);
  await writeFile(file, input.content, { flag: "wx", mode: 0o600 });
  return { path: relativePosix(jail.root, file) };
}

export async function editFile(
  jail: WorkspaceJail,
  input: ToolInput<"edit_file">,
): Promise<ToolOutput<"edit_file">> {
  const abs = await jail.resolve(input.path);
  assertNotSensitive(jail.root, abs);
  const original = await readFile(abs, "utf8");
  const count = countLiteral(original, input.oldText);
  if (count !== 1) throw new EditMismatchError();
  const next = original.replace(input.oldText, () => input.newText);
  if (next === original && input.oldText !== input.newText) throw new EditMismatchError();
  await writeFile(await jail.resolve(abs), next, "utf8");
  const rel = relativePosix(jail.root, abs);
  return { path: rel, replacements: 1 };
}

function countLiteral(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const found = haystack.indexOf(needle, from);
    if (found < 0) break;
    count += 1;
    from = found + needle.length;
  }
  return count;
}

interface ListedFile {
  abs: string;
  rel: string;
}

async function walkFiles(root: string, start: string, rules: IgnoreRule[]): Promise<ListedFile[]> {
  const files: ListedFile[] = [];
  const stack = [start];
  while (stack.length > 0 && files.length < 2000) {
    const dir = stack.pop();
    if (dir === undefined) break;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (ALWAYS_SKIP.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (!(await staysInside(root, abs))) continue;
      const rel = relativePosix(root, abs);
      if (ignored(rel, entry.isDirectory(), rules) || isSensitiveRelative(rel)) continue;
      if (entry.isDirectory()) stack.push(abs);
      else if (entry.isFile()) files.push({ abs, rel });
    }
  }
  return files;
}

interface IgnoreRule {
  negated: boolean;
  dirOnly: boolean;
  regex: RegExp;
  anchored: boolean;
  basename: boolean;
}

async function loadIgnore(jail: WorkspaceJail): Promise<IgnoreRule[]> {
  let text = "";
  try {
    text = await readFile(await jail.resolve(".gitignore"), "utf8");
  } catch {
    return [];
  }
  const rules: IgnoreRule[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    let body = line;
    let negated = false;
    if (body.startsWith("!")) {
      negated = true;
      body = body.slice(1);
    }
    let dirOnly = false;
    if (body.endsWith("/")) {
      dirOnly = true;
      body = body.slice(0, -1);
    }
    const basename = !body.includes("/");
    const anchored = body.startsWith("/");
    if (anchored) body = body.slice(1);
    rules.push({ negated, dirOnly, regex: globToRegExp(body), anchored, basename });
  }
  return rules;
}

function globToRegExp(glob: string): RegExp {
  let source = "";
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i] ?? "";
    const next = glob[i + 1];
    if (char === "*" && next === "*") {
      source += ".*";
      i += 1;
      if (glob[i + 1] === "/") i += 1;
      continue;
    }
    if (char === "*") {
      source += "[^/]*";
      continue;
    }
    if (char === "?") {
      source += "[^/]";
      continue;
    }
    if ("\\^$+?.()|{}[]".includes(char)) source += `\\${char}`;
    else source += char;
  }
  return new RegExp(`^${source}$`);
}

function ignored(rel: string, isDir: boolean, rules: IgnoreRule[]): boolean {
  let skip = false;
  const base = rel.split("/").pop() ?? rel;
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;
    const target = rule.basename ? base : rel;
    const hit = rule.regex.test(target) || (!rule.anchored && rel.split("/").some((part) => rule.regex.test(part)));
    if (hit) skip = !rule.negated;
  }
  return skip;
}

export function isSensitiveRelative(rel: string): boolean {
  const parts = rel.toLowerCase().split(/[\\/]/);
  if (parts.some((part) => part === ".git" || part === ".airgap" || part === "node_modules")) return true;
  const base = parts[parts.length - 1] ?? "";
  if (base === ".airgap-deny" || base === ".env" || (base.startsWith(".env.") && base !== ".env.example")) return true;
  if (base === "credentials.json" || base === "id_rsa" || base.endsWith(".pem") || base.endsWith(".key")) return true;
  return false;
}

function assertNotSensitive(root: string, abs: string): void {
  if (isSensitiveRelative(relativePosix(root, abs))) throw new DeniedPathError();
}

async function staysInside(root: string, abs: string): Promise<boolean> {
  try {
    return isInside(root, await realpath(abs));
  } catch {
    return false;
  }
}

function relativePosix(root: string, abs: string): string {
  const rel = path.relative(root, abs).split(path.sep).join("/");
  if (rel.length === 0) return ".";
  return rel;
}
