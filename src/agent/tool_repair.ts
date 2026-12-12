import { randomUUID } from "node:crypto";
import { z, type ZodType } from "zod";
import { AgentStepSchema } from "../types/agent.js";

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeCall(value: unknown): unknown {
  if (!record(value)) return value;
  const { id, name, input, arguments: args, ...extra } = value;
  if (input !== undefined && args !== undefined) return value;
  const raw = input ?? args;
  const parsed = typeof raw === "string" ? parseLoose(raw) : raw;
  if (!record(parsed)) return value;
  const fields = { ...parsed };
  for (const [key, v] of Object.entries(fields)) {
    if (typeof v !== "string") continue;
    const text = v.trim();
    if (["startLine", "lineCount", "startPage", "pageCount", "timeoutMs"].includes(key) && /^\d+$/.test(text)) {
      fields[key] = Number(text);
    }
    if (key === "recursive" && /^(true|false)$/i.test(text)) fields[key] = text.toLowerCase() === "true";
  }
  return { ...extra, id: typeof id === "string" && id.trim() ? id : randomUUID(), name, input: fields };
}

// Coerce only unambiguous scalar fields, then apply the original strict schemas.
export const LocalStepSchema = z.preprocess((value) => {
  if (!record(value)) return value;
  if (value["kind"] === "tool_call") return { ...value, call: normalizeCall(value["call"]) };
  if ("name" in value && ("input" in value || "arguments" in value)) {
    return { kind: "tool_call", call: normalizeCall(value) };
  }
  return value;
}, AgentStepSchema);

/** One extra local completion. A second failure is terminal. */
export async function repairOnce<T>(options: {
  raw: string;
  schema: ZodType<T>;
  repair: (instruction: string, signal: AbortSignal) => Promise<string>;
  signal: AbortSignal;
}): Promise<T | null> {
  const direct = readSchema(options.raw, options.schema);
  if (direct !== null) return direct;
  if (options.signal.aborted) return null;
  let repaired: string;
  try {
    repaired = await options.repair(
      [
        'Fix this step. Return only {"kind":"tool_call","call":{"name":"...","input":{...}}}',
        'or {"kind":"final","text":"..."}. Do not invent arguments.',
        options.raw.slice(0, 1_500),
      ].join("\n"),
      options.signal,
    );
  } catch {
    return null;
  }
  return readSchema(repaired, options.schema);
}

function readSchema<T>(raw: string, schema: ZodType<T>): T | null {
  const value = parseLoose(raw);
  if (value === null) return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseLoose(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.indexOf("{");
    if (start < 0) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < trimmed.length; i += 1) {
      const char = trimmed[i] ?? "";
      if (inString) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (char === "\\") {
          escaped = true;
          continue;
        }
        if (char === "\"") inString = false;
        continue;
      }
      if (char === "\"") {
        inString = true;
        continue;
      }
      if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          if (/[{}]/.test(trimmed.slice(i + 1))) return null;
          try {
            return JSON.parse(trimmed.slice(start, i + 1)) as unknown;
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }
}
