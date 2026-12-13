import { createRequire } from "node:module";
import type { SceneGenerator } from "./scenes.js";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { auditLogPath, readAuditSnapshot, type AuditLedger } from "../audit/ledger.js";
import { GENESIS_HASH } from "../audit/canonical.js";
import type { AgentEvent, SessionStats } from "../agent/events.js";
import type { SecurityMode } from "../types/config.js";

const HOST = "127.0.0.1";

export interface DashboardContext {
  workspaceRoot: string;
  posture: SecurityMode;
  profile: string;
  localModel: string;
  gateModel?: string | null;
  ledger?: AuditLedger;
  oracleModel: string | null;
  stats: SessionStats;
  generateScene?: SceneGenerator;
}

export interface DashboardHandle {
  readonly port: number;
  publish: (event: AgentEvent) => void;
  close: () => Promise<void>;
}

export async function startDashboard(
  ctx: DashboardContext,
  options?: { port?: number },
): Promise<DashboardHandle> {
  const page = await readInspectorPage();
  const assets = new Map<string, string>();
  for (const file of ["gallery.html", "gallery.js", "art.js", "studio.js", "reserve.js", "gallery.css"]) {
    assets.set("/" + file, await readFile(new URL("./public/" + file, import.meta.url), "utf8"));
  }
  for (const file of ["three.module.js", "three.core.js"]) {
    assets.set(
      "/" + file,
      await readFile(path.join(path.dirname(createRequire(import.meta.url).resolve("three")), file), "utf8"),
    );
  }
  assets.set("/gsap.js", await readFile(createRequire(import.meta.url).resolve("gsap/dist/gsap.min.js"), "utf8"));
  const lifetime = new AbortController();
  let busy = false;
  async function scene(res: ServerResponse, index: number) {
    if (!ctx.generateScene) return sendText(res, 503, "Local generation unavailable");
    if (busy) return sendText(res, 429, "Model busy");
    busy = true;
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    try {
      const spec = await ctx.generateScene(index, AbortSignal.any([controller.signal, lifetime.signal]));
      if (!res.destroyed) sendJson(res, 200, spec);
    } catch {
      if (!res.destroyed) sendText(res, 503, "Local generation unavailable");
    } finally {
      busy = false;
    }
  }
  const started = Date.now();
  const clients = new Set<ServerResponse>();
  const port = options?.port ?? 4310;
  let refresh = Promise.resolve();
  const refreshAudit = () => {
    if (!clients.size) return;
    refresh = refresh
      .then(async () => {
        const { verification, entries } = await readAudit(ctx);
        const snapshot = { verification, entries: entries.slice(-100) };
        for (const client of clients) writeSse(client, "audit", snapshot);
      })
      .catch(() => {
        for (const client of clients)
          writeSse(client, "audit", { verification: { valid: false }, entries: [] });
      });
  };

  const publish = (event: AgentEvent): void => {
    const at = new Date().toISOString();
    const kpi = { ...ctx.stats, at };
    const safeEvent = event.kind === "local_final" ? { kind: event.kind } : event;
    for (const client of clients) {
      writeSse(client, "agent", { at, event: safeEvent });
      writeSse(client, "kpi", kpi);
    }
    if (event.kind === "ledger") refreshAudit();
  };

  const server = createServer((req, res) => {
    void handle(req, res, {
      page,
      assets,
      scene,
      ctx,
      started,
      clients,
      refreshAudit,
      boundPort: () => boundPort(server),
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      client.write(": keepalive\n\n");
    }
    refreshAudit();
  }, 15_000);
  heartbeat.unref();

  return {
    port: boundPort(server),
    publish,
    close: () => {
      lifetime.abort();
      return closeDashboard(server, clients, heartbeat);
    },
  };
}

interface Routes {
  page: string;
  assets: Map<string, string>;
  scene: (res: ServerResponse, index: number) => Promise<void>;
  ctx: DashboardContext;
  started: number;
  clients: Set<ServerResponse>;
  refreshAudit: () => void;
  boundPort: () => number;
}

async function handle(req: IncomingMessage, res: ServerResponse, deps: Routes): Promise<void> {
  try {
    await route(req, res, deps);
  } catch {
    if (!res.headersSent) sendText(res, 500, "inspector request failed");
  }
}

async function route(req: IncomingMessage, res: ServerResponse, deps: Routes): Promise<void> {
  const port = deps.boundPort();
  if (!requestAllowed(req.headers, port)) {
    sendText(res, 403, "forbidden");
    return;
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  const match = /^\/api\/scene\/(\d{1,15})$/.exec(req.url ?? "");
  if (match && req.method === "POST") {
    if (req.headers.origin !== `http://127.0.0.1:${port}` || req.headers["x-aegis-site"] !== "2") {
      return sendText(res, 403, "forbidden");
    }
    return deps.scene(res, Number(match[1]));
  }
  if (req.method !== "GET") {
    sendText(res, 405, "method not allowed");
    return;
  }
  const pathname = pathnameOf(req.url);
  if (pathname === null) {
    sendText(res, 400, "bad request");
    return;
  }
  const asset = deps.assets.get(pathname === "/" ? "/gallery.html" : pathname);
  if (asset !== undefined) {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    return sendText(
      res,
      200,
      asset,
      pathname.endsWith(".js")
        ? "text/javascript"
        : pathname.endsWith(".css")
          ? "text/css"
          : "text/html; charset=utf-8",
    );
  }
  if (pathname === "/inspector") {
    if (deps.page.length === 0) {
      sendText(res, 500, "inspector page is missing");
      return;
    }
    sendText(res, 200, deps.page, "text/html; charset=utf-8");
    return;
  }
  if (pathname === "/events") {
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    deps.clients.add(res);
    res.on("close", () => {
      deps.clients.delete(res);
    });
    res.write(": connected\n\n");
    writeSse(res, "status", sessionInfo(deps.ctx));
    writeSse(res, "kpi", { ...deps.ctx.stats, at: new Date().toISOString() });
    deps.refreshAudit();
    return;
  }
  if (pathname === "/api/status") {
    const workspace = await workspaceStats(deps.ctx.workspaceRoot);
    sendJson(res, 200, {
      ...sessionInfo(deps.ctx),
      workspace: { root: deps.ctx.workspaceRoot, ...workspace },
      stats: { ...deps.ctx.stats },
      uptimeMs: Date.now() - deps.started,
    });
    return;
  }
  if (pathname === "/api/audit") {
    sendJson(res, 200, await readAudit(deps.ctx));
    return;
  }
  sendText(res, 404, "not found");
}

function requestAllowed(headers: IncomingMessage["headers"], port: number): boolean {
  if (headers.host !== `${HOST}:${port}`) return false;
  const origin = headers.origin;
  if (origin !== undefined && origin !== `http://${HOST}:${port}`) return false;
  return true;
}

function pathnameOf(raw: string | undefined): string | null {
  try {
    return new URL(raw ?? "/", `http://${HOST}`).pathname;
  } catch {
    return null;
  }
}

function boundPort(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Inspector is not bound to a TCP port.");
  }
  return address.port;
}

function writeSse(res: ServerResponse, name: string, data: unknown): void {
  if (res.writableLength > 2_000_000) {
    res.destroy();
    return;
  }
  res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType = "text/plain; charset=utf-8",
): void {
  res.writeHead(status, {
    "content-type": contentType,
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  sendText(res, status, JSON.stringify(body), "application/json; charset=utf-8");
}

function sessionInfo(ctx: DashboardContext) {
  return {
    posture: ctx.posture,
    profile: ctx.profile,
    models: { local: ctx.localModel, gate: ctx.gateModel ?? null, oracle: ctx.oracleModel },
  };
}

async function readAudit(ctx: DashboardContext) {
  const filePath = auditLogPath(ctx.workspaceRoot);
  if (!ctx.ledger) return { path: filePath, ...(await readAuditSnapshot(filePath)) };
  try {
    const entries = await ctx.ledger.readAll();
    const verification = { valid: true, entries: entries.length, head: entries.at(-1)?.hash ?? GENESIS_HASH };
    return { path: filePath, verification, entries };
  } catch {
    return { path: filePath, verification: { valid: false, reason: "unverified" }, entries: [] };
  }
}

async function workspaceStats(root: string): Promise<{ files: number; bytes: number; truncated: boolean }> {
  let files = 0;
  let bytes = 0;
  const skip = new Set(["node_modules", ".git", "dist"]);
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (dir === undefined) break;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink() || skip.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      files += 1;
      try {
        bytes += (await stat(abs)).size;
      } catch {
        // Count the name even when size is unreadable.
      }
      if (files >= 5_000) return { files, bytes, truncated: true };
    }
  }
  return { files, bytes, truncated: false };
}

async function readInspectorPage(): Promise<string> {
  const candidates = [
    fileURLToPath(new URL("./public/index.html", import.meta.url)),
    path.resolve("src/dashboard/public/index.html"),
  ];
  for (const candidate of candidates) {
    try {
      return await readFile(candidate, "utf8");
    } catch {
      // Try the next location. Dev, tests, and dist layouts differ.
    }
  }
  return "";
}

function closeDashboard(
  server: Server,
  clients: Set<ServerResponse>,
  heartbeat: NodeJS.Timeout,
): Promise<void> {
  clearInterval(heartbeat);
  for (const client of clients) client.end();
  clients.clear();
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    // A browser can leave a speculative socket or an aborted scene POST open.
    server.closeAllConnections();
  });
}
