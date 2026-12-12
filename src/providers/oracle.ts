import { randomUUID } from "node:crypto";
import { AirGapViolationError } from "../errors.js";
import type { AuditLedger } from "../audit/ledger.js";
import { ApprovalStore, normalizeRequest } from "../firewall/approval.js";
import { createOutboundTransport, type HttpTransport } from "../transport/http.js";
import type { SecurityMode } from "../types/config.js";
import { OracleResponseSchema, type ApprovedOracleRequest, type OracleRequest, type OracleResponse } from "../types/firewall.js";
import type { StatelessOracleProvider } from "./types.js";

const ORACLE_SYSTEM = "Answer the abstract question briefly. Use only the question and the optional synthetic example.";

export function oracleEndpoint(configured: string): { url: string; style: "openai" | "anthropic" } {
  const url = new URL(configured);
  const pathName = url.pathname.replace(/\/$/, "");
  const anthropic = pathName.endsWith("/v1/messages") || url.hostname.endsWith("anthropic.com");
  if (anthropic) {
    if (!pathName.endsWith("/v1/messages")) url.pathname = "/v1/messages";
    return { url: url.toString(), style: "anthropic" };
  }
  if (!pathName.endsWith("/v1/chat/completions")) {
    const base = pathName.length > 0 ? pathName : "";
    url.pathname = `${base}/v1/chat/completions`.replace("/v1/v1/", "/v1/");
  }
  return { url: url.toString(), style: "openai" };
}

export function oracleUserText(request: OracleRequest): string {
  const normalized = normalizeRequest(request);
  if (normalized.minimal_synthetic_example === undefined) return normalized.abstract_question;
  return `${normalized.abstract_question}\n\nSynthetic example:\n${normalized.minimal_synthetic_example}`;
}

/**
 * One fresh request per approval. The body is built only from the approved
 * question fields. Chat history, paths, and why_local_failed are never forwarded.
 */
export class FrontierOracle implements StatelessOracleProvider {
  private readonly permits = new Set<string>();
  private readonly endpoint: { url: string; style: "openai" | "anthropic" };
  private readonly transport: HttpTransport;

  constructor(private readonly options: {
    mode: SecurityMode;
    url: string;
    model: string;
    timeoutMs: number;
    ledger: AuditLedger;
    approvals: ApprovalStore;
    apiKey?: string;
    connect?: HttpTransport;
    onOutbound?: (text: string, status: number) => void;
  }) {
    this.endpoint = oracleEndpoint(options.url);
    const outbound: {
      mode: SecurityMode;
      allowedUrl: string;
      takePermit: (permit: string | undefined) => boolean;
      connect?: HttpTransport;
    } = {
      mode: options.mode,
      allowedUrl: this.endpoint.url,
      takePermit: (permit) => {
        if (!permit || !this.permits.has(permit)) return false;
        this.permits.delete(permit);
        return true;
      },
    };
    if (options.connect) outbound.connect = options.connect;
    this.transport = createOutboundTransport(outbound);
  }

  async ask(request: ApprovedOracleRequest, signal: AbortSignal): Promise<OracleResponse> {
    if (this.options.mode === "strict-airgap") {
      throw new AirGapViolationError("Strict air-gap forbids the frontier oracle.");
    }
    const normalized = normalizeRequest(request);
    const key = this.options.apiKey ?? process.env["AEGISAIR_ORACLE_API_KEY"];
    if (!key) throw new AirGapViolationError("Oracle credentials are not configured.");
    signal.throwIfAborted();
    await this.options.approvals.consume(request, this.options.ledger);
    signal.throwIfAborted();
    const permit = randomUUID();
    this.permits.add(permit);
    const text = oracleUserText(normalized);
    const payload = this.endpoint.style === "anthropic"
      ? {
          model: this.options.model,
          max_tokens: 1024,
          system: ORACLE_SYSTEM,
          messages: [{ role: "user", content: text }],
        }
      : {
          model: this.options.model,
          temperature: 0,
          messages: [
            { role: "system", content: ORACLE_SYSTEM },
            { role: "user", content: text },
          ],
        };
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    if (this.endpoint.style === "anthropic") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers["authorization"] = `Bearer ${key}`;
    }
    let response;
    try {
      response = await this.transport({
        url: this.endpoint.url,
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal,
        timeoutMs: this.options.timeoutMs,
        permit,
      });
    } catch (error) {
      this.permits.delete(permit);
      throw error;
    }
    // Only a received HTTP response confirms that a request reached the endpoint.
    this.options.onOutbound?.(text, response.status);
    if (response.status !== 200) throw new Error("Oracle request failed.");
    const answer = readAnswer(response.body, this.endpoint.style);
    return OracleResponseSchema.parse({ answer });
  }
}

function readAnswer(body: string, style: "openai" | "anthropic"): string {
  const parsed = JSON.parse(body) as unknown;
  if (style === "anthropic") {
    if (typeof parsed !== "object" || parsed === null || !("content" in parsed) || !Array.isArray(parsed.content)) {
      throw new Error("Oracle response failed validation.");
    }
    const text = parsed.content
      .map((block) => (typeof block === "object" && block !== null && "text" in block && typeof block.text === "string" ? block.text : ""))
      .join("")
      .trim();
    if (text.length === 0) throw new Error("Oracle response failed validation.");
    return text;
  }
  if (typeof parsed !== "object" || parsed === null || !("choices" in parsed) || !Array.isArray(parsed.choices)) {
    throw new Error("Oracle response failed validation.");
  }
  const first = parsed.choices[0];
  if (typeof first !== "object" || first === null || !("message" in first)) {
    throw new Error("Oracle response failed validation.");
  }
  const message = first.message;
  if (typeof message !== "object" || message === null || !("content" in message) || typeof message.content !== "string") {
    throw new Error("Oracle response failed validation.");
  }
  const text = message.content.trim();
  if (text.length === 0) throw new Error("Oracle response failed validation.");
  return text;
}
