import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ToolInput, ToolOutput } from "../types/agent.js";
import { DeniedPathError } from "./jail.js";
import type { WorkspaceJail } from "./jail.js";
import { isSensitiveRelative, windowText } from "./fs.js";

const MAX_CHARS = 32_000;

export async function readMarkdown(
  jail: WorkspaceJail,
  input: ToolInput<"read_markdown">,
): Promise<ToolOutput<"read_markdown">> {
  const abs = await jail.resolve(input.path);
  assertAllowed(jail.root, abs, [".md", ".markdown"]);
  const raw = await readFile(abs, "utf8");
  return windowText(raw, input.startLine, input.lineCount);
}

export async function readCsvSummary(
  jail: WorkspaceJail,
  input: ToolInput<"read_csv_summary">,
): Promise<ToolOutput<"read_csv_summary">> {
  const abs = await jail.resolve(input.path);
  assertAllowed(jail.root, abs, [".csv"]);
  const table = parseCsv(await readFile(abs, "utf8"));
  if (table.length === 0 || table[0] === undefined || table[0].length === 0) {
    throw new Error("CSV has no header.");
  }
  const header = table[0];
  const rows = table.slice(1).filter((row) => row.some((cell) => cell.trim().length > 0) || row.length > 1);
  const columns = header.map((name, index) => ({
    name,
    missingCount: rows.reduce((count, row) => count + ((row[index] ?? "").trim().length === 0 ? 1 : 0), 0),
  }));
  return { rowCount: rows.length, columns };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? "";
    if (quoted) {
      if (char === "\"") {
        if (text[i + 1] === "\"") {
          cell += "\"";
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === "\"") {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    if (char !== "\r") cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export async function extractPdfText(
  jail: WorkspaceJail,
  input: ToolInput<"extract_pdf_text">,
): Promise<ToolOutput<"extract_pdf_text">> {
  const abs = await jail.resolve(input.path);
  assertAllowed(jail.root, abs, [".pdf"]);
  const { extractText, getDocumentProxy } = await import("unpdf");
  const data = new Uint8Array(await readFile(abs));
  const pdf = await getDocumentProxy(data);
  const extracted = await extractText(pdf, { mergePages: false });
  const pages = extracted.text;
  const start = Math.max(0, (input.startPage ?? 1) - 1);
  const wanted = input.pageCount ?? Math.max(0, pages.length - start);
  const slice = pages.slice(start, start + wanted);
  let truncated = start + slice.length < pages.length && input.pageCount === undefined ? false : start + wanted < pages.length;
  if (input.pageCount !== undefined && start + wanted < pages.length) truncated = false;
  if (input.pageCount === undefined && start + slice.length < pages.length) truncated = true;
  let text = slice.join("\n\n");
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    truncated = true;
  }
  return { text, truncated };
}

function assertAllowed(root: string, abs: string, extensions: readonly string[]): void {
  const rel = path.relative(root, abs).split(path.sep).join("/");
  if (isSensitiveRelative(rel)) throw new DeniedPathError();
  const ext = path.extname(abs).toLowerCase();
  if (!extensions.includes(ext)) throw new Error("Unsupported document type.");
}
