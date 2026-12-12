import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Server } from "node:http";
import type { InspectorEvent } from "../types/audit.js";

const HOST = "127.0.0.1";
const PORT = 4310;
const ORIGIN = "http://127.0.0.1:4310";

export function inspectorRequestAllowed(headers: IncomingMessage["headers"]): boolean {
  if (headers.host !== `${HOST}:${PORT}`) return false;
  const origin = headers.origin;
  if (origin !== undefined && origin !== ORIGIN) return false;
  return true;
}

export interface InspectorSubscription {
  subscribe(listener: (event: InspectorEvent) => void): () => void;
}

export function startInspector(bus: InspectorSubscription): Promise<Server> {
  const clients = new Set<ServerResponse>();
  const unsubscribe = bus.subscribe((event) => {
    const name = event.kind;
    const payload = JSON.stringify(event);
    for (const client of clients) {
      client.write(`event: ${name}\ndata: ${payload}\n\n`);
    }
  });

  const server = createServer((req, res) => {
    if (!inspectorRequestAllowed(req.headers)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("forbidden");
      return;
    }
    if (req.url === "/events") {
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      res.write(": ok\n\n");
      clients.add(res);
      req.on("close", () => {
        clients.delete(res);
      });
      return;
    }
    if (req.url === "/" || req.url === "") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, HOST, () => {
      server.off("error", reject);
      const original = server.close.bind(server);
      server.close = ((callback) => {
        unsubscribe();
        for (const client of clients) client.end();
        clients.clear();
        return original(callback);
      }) as Server["close"];
      resolve(server);
    });
  });
}

const PAGE = `<!doctype html>
<meta charset="utf-8">
<title>AegisAir inspector</title>
<style>
  body { font: 14px/1.4 ui-monospace, monospace; margin: 24px; background: #111; color: #eee; }
  li { margin: 6px 0; }
</style>
<h1>AegisAir inspector</h1>
<ul id="log"></ul>
<script>
  const log = document.getElementById("log");
  const source = new EventSource("/events");
  const add = (kind, data) => {
    const item = document.createElement("li");
    item.textContent = kind + " " + data;
    log.prepend(item);
  };
  source.addEventListener("egress", (event) => add("egress", event.data));
  source.addEventListener("trace", (event) => add("trace", event.data));
</script>
`;
