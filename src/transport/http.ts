import http from "node:http";
import https from "node:https";
import { AirGapViolationError, OfflineTransportError } from "../errors.js";
import type { SecurityMode } from "../types/config.js";

export interface TransportCall {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
  timeoutMs: number;
  /** Single-use egress permit. Required for outbound calls. */
  permit?: string;
}

export interface TransportResponse {
  status: number;
  body: string;
}

export type HttpTransport = (call: TransportCall) => Promise<TransportResponse>;

export class TransportTimeoutError extends Error {
  constructor() {
    super("Transport timed out.");
    this.name = "TransportTimeoutError";
  }
}

export class TransportAbortError extends Error {
  constructor() {
    super("Transport aborted.");
    this.name = "TransportAbortError";
  }
}

function assertLoopback(target: URL): void {
  const host = target.hostname;
  if (host !== "127.0.0.1" && host !== "[::1]") {
    throw new AirGapViolationError("Local channel is pinned to loopback and cannot leave the machine.");
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    throw new AirGapViolationError("Local channel protocol is not allowed.");
  }
}

function sameEndpoint(target: URL, allowed: URL): boolean {
  return (
    target.protocol === allowed.protocol &&
    target.hostname === allowed.hostname &&
    target.port === allowed.port &&
    target.pathname.replace(/\/$/, "") === allowed.pathname.replace(/\/$/, "")
  );
}

function rejectRedirect(response: TransportResponse): TransportResponse {
  if (response.status >= 300 && response.status < 400) {
    throw new AirGapViolationError("Redirects are not followed.");
  }
  return response;
}

/** Pinned on-device channel. Never uses an outbound proxy and never leaves loopback. */
export function createLoopbackTransport(allowedBase: string, connect: HttpTransport = nodeConnect): HttpTransport {
  const allowed = new URL(allowedBase);
  assertLoopback(allowed);
  return async (call) => {
    const target = new URL(call.url);
    assertLoopback(target);
    if (target.protocol !== allowed.protocol || target.hostname !== allowed.hostname || target.port !== allowed.port) {
      throw new AirGapViolationError("Local channel destination does not match the pinned loopback endpoint.");
    }
    return rejectRedirect(await connect(call));
  };
}

export interface OutboundOptions {
  mode: SecurityMode;
  allowedUrl: string;
  takePermit: (permit: string | undefined) => boolean;
  connect?: HttpTransport;
}

/**
 * The only egress path. In strict-airgap this throws before URL parsing, DNS,
 * proxy selection, socket creation, or the injected connector.
 */
export function createOutboundTransport(options: OutboundOptions): HttpTransport {
  const connect = options.connect ?? nodeConnect;
  let allowed: URL | null = null;
  if (options.mode !== "strict-airgap") {
    allowed = new URL(options.allowedUrl);
    if (allowed.protocol !== "https:") {
      throw new AirGapViolationError("Oracle egress must be HTTPS.");
    }
  }
  return async (call) => {
    if (options.mode === "strict-airgap") {
      throw new OfflineTransportError();
    }
    if (!options.takePermit(call.permit)) {
      throw new AirGapViolationError("Outbound network requires a single-use approval permit.");
    }
    const target = new URL(call.url);
    if (!allowed || !sameEndpoint(target, allowed)) {
      throw new AirGapViolationError("Unexpected egress destination.");
    }
    return rejectRedirect(await connect(call));
  };
}

function nodeConnect(call: TransportCall): Promise<TransportResponse> {
  return new Promise((resolve, reject) => {
    if (call.signal.aborted) {
      reject(new TransportAbortError());
      return;
    }
    let settled = false;
    const finish = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const succeed = (response: TransportResponse) => {
      if (settled) return;
      settled = true;
      resolve(response);
    };

    let target: URL;
    try {
      target = new URL(call.url);
    } catch (error) {
      finish(error instanceof Error ? error : new Error("Invalid URL"));
      return;
    }
    const lib = target.protocol === "https:" ? https : http;
    const body = call.body ?? "";
    const request = lib.request(
      target,
      {
        method: call.method,
        headers: {
          ...call.headers,
          "content-length": Buffer.byteLength(body),
        },
        timeout: call.timeoutMs,
        agent: false,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("error", finish);
        response.on("data", (chunk: Buffer | string) => {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        });
        response.on("end", () => {
          succeed({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );

    const abort = () => {
      request.destroy();
      finish(call.signal.aborted ? new TransportAbortError() : new TransportTimeoutError());
    };
    const timer = setTimeout(abort, call.timeoutMs);
    call.signal.addEventListener("abort", abort, { once: true });
    request.on("timeout", () => {
      clearTimeout(timer);
      abort();
    });
    request.on("error", (error) => {
      clearTimeout(timer);
      if (call.signal.aborted) finish(new TransportAbortError());
      else finish(error);
    });
    request.on("close", () => {
      clearTimeout(timer);
      call.signal.removeEventListener("abort", abort);
    });
    if (body.length > 0) request.write(body);
    request.end();
  });
}
