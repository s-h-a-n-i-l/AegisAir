import { OracleRequestSchema, type HumanDecision, type OracleRequest } from "../types/firewall.js";

export interface ApprovalIO {
  write(text: string): void;
  question(prompt: string): Promise<string>;
  isTTY: boolean;
}

export async function promptApproval(request: OracleRequest, io: ApprovalIO): Promise<HumanDecision> {
  if (!io.isTTY) return { action: "reject" };
  io.write(renderBox(request));
  const choice = (await io.question("")).trim().toLowerCase();
  if (choice === "a" || choice === "approve") return { action: "approve" };
  if (choice === "e" || choice === "edit") {
    const question = (await io.question("New abstract question: ")).trim();
    const example = (await io.question("New synthetic example (blank to omit): ")).trim();
    const replacement = OracleRequestSchema.safeParse({
      abstract_question: question,
      ...(example.length > 0 ? { minimal_synthetic_example: example } : {}),
    });
    if (!replacement.success) return { action: "reject" };
    return { action: "edit", replacement: replacement.data };
  }
  return { action: "reject" };
}

function renderBox(request: OracleRequest): string {
  const lines = [
    "┌─ Firewall review ──────────────────────────────",
    "│ abstract_question:",
    ...indent(request.abstract_question),
  ];
  if (request.minimal_synthetic_example !== undefined) {
    lines.push("│ minimal_synthetic_example:");
    lines.push(...indent(request.minimal_synthetic_example));
  }
  lines.push("│");
  lines.push("│ [A]pprove   [E]dit   [R]eject");
  lines.push("└────────────────────────────────────────────────");
  return `${lines.join("\n")}\n`;
}

function indent(text: string): string[] {
  return inert(text).split(/\r?\n/).map((line) => `│   ${line}`);
}

export function inert(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, (char) => {
    const hex = char.charCodeAt(0).toString(16).padStart(2, "0");
    return `\\x${hex}`;
  });
}
