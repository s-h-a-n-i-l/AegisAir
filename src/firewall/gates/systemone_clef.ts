import { z } from "zod";
import { AirGapViolationError } from "../../errors.js";
import type { DecisionGateProvider } from "../../providers/types.js";
import type { HttpTransport } from "../../transport/http.js";
import { TransportAbortError, TransportTimeoutError } from "../../transport/http.js";
import { GateScoresSchema, type GateResult, type OracleRequest } from "../../types/firewall.js";

export const CLEF_MODEL = "clef-flash";

const ClefResponseSchema = z.strictObject({
  model: z.literal(CLEF_MODEL),
  scores: GateScoresSchema,
});

/** Local Clef-Flash score request. Only the two oracle fields are model-visible. */
export function clefRequestBody(request: OracleRequest): {
  model: typeof CLEF_MODEL;
  input: { abstract_question: string; minimal_synthetic_example?: string };
} {
  return {
    model: CLEF_MODEL,
    input: {
      abstract_question: request.abstract_question,
      ...(request.minimal_synthetic_example !== undefined
        ? { minimal_synthetic_example: request.minimal_synthetic_example }
        : {}),
    },
  };
}

export function clefScoreUrl(base: string): string {
  const url = new URL(base);
  const path = url.pathname.replace(/\/$/, "");
  url.pathname = path.endsWith("/v1/clef-flash/score") ? path : `${path}/v1/clef-flash/score`.replace(/\/{2,}/g, "/");
  if (!url.pathname.startsWith("/")) url.pathname = `/${url.pathname}`;
  return url.toString();
}

export function createClefGate(options: {
  url: string;
  transport: HttpTransport;
  timeoutMs: number;
  apiKey?: string;
}): DecisionGateProvider {
  const endpoint = clefScoreUrl(options.url);
  return {
    id: "systemone-clef",
    async evaluate(request, signal): Promise<GateResult> {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json",
      };
      const key = options.apiKey ?? process.env["AEGISAIR_CLEF_API_KEY"];
      if (key && key.length > 0) headers["authorization"] = `Bearer ${key}`;
      try {
        const response = await options.transport({
          url: endpoint,
          method: "POST",
          headers,
          body: JSON.stringify(clefRequestBody(request)),
          signal,
          timeoutMs: options.timeoutMs,
        });
        if (response.status !== 200) return { status: "error", reason: "provider_error" };
        let raw: unknown;
        try {
          raw = JSON.parse(response.body) as unknown;
        } catch {
          return { status: "error", reason: "invalid_response" };
        }
        const parsed = ClefResponseSchema.safeParse(raw);
        if (!parsed.success) return { status: "error", reason: "invalid_response" };
        return { status: "scored", scores: parsed.data.scores };
      } catch (error) {
        if (signal.aborted || error instanceof TransportAbortError) return { status: "error", reason: "aborted" };
        if (error instanceof TransportTimeoutError) return { status: "error", reason: "timeout" };
        if (error instanceof AirGapViolationError) return { status: "error", reason: "unavailable" };
        return { status: "error", reason: "provider_error" };
      }
    },
  };
}
