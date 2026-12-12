import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";

const INDEX_HTML_PATH = path.resolve("src/dashboard/public/index.html");

interface ListenerEntry {
  fn: (event: MockEvent) => void;
  capture: boolean;
}

class MockEvent {
  type: string;
  key?: string;
  target: MockElement | null = null;
  constructor(type: string, init?: { key?: string }) {
    this.type = type;
    this.key = init?.key;
  }
}

class MockClassList {
  private el: MockElement;
  constructor(el: MockElement) {
    this.el = el;
  }
  private tokens(): string[] {
    return this.el.className.split(/\s+/).filter(Boolean);
  }
  add(...names: string[]): void {
    const set = new Set(this.tokens());
    for (const n of names) set.add(n);
    this.el.className = [...set].join(" ");
  }
  remove(...names: string[]): void {
    const drop = new Set(names);
    this.el.className = this.tokens().filter(t => !drop.has(t)).join(" ");
  }
  contains(name: string): boolean {
    return this.tokens().includes(name);
  }
}

class MockElement {
  tagName: string;
  id = "";
  className = "";
  hidden = false;
  open = false;
  value = "";
  title = "";
  type = "";
  offsetWidth = 100;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  onclick: ((ev: MockEvent) => void) | null = null;
  classList: MockClassList;
  private _text = "";
  private listeners = new Map<string, ListenerEntry[]>();

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
    this.classList = new MockClassList(this);
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map(c => c.textContent).join("");
  }

  set textContent(val: string) {
    this._text = String(val ?? "");
    this.children = [];
  }

  setAttribute(name: string, value: string): void {
    const v = String(value);
    this.attributes.set(name, v);
    if (name === "id") this.id = v;
    else if (name === "class") this.className = v;
    else if (name === "hidden") this.hidden = true;
    else if (name === "open") this.open = true;
    else if (name === "type") this.type = v;
    else if (name === "value") this.value = v;
    else if (name.startsWith("data-")) {
      const camel = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = v;
    }
  }

  getAttribute(name: string): string | null {
    if (name === "id") return this.id || null;
    if (name === "class") return this.className || null;
    return this.attributes.get(name) ?? null;
  }

  append(...nodes: Array<MockElement | string>): void {
    for (const n of nodes) {
      if (typeof n === "string") {
        this._text += n;
      } else {
        n.parentNode = this;
        this.children.push(n);
      }
    }
  }

  appendChild(node: MockElement): MockElement {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  replaceChildren(...nodes: Array<MockElement | string>): void {
    this._text = "";
    this.children = [];
    this.append(...nodes);
  }

  remove(): void {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter(c => c !== this);
    this.parentNode = null;
  }

  select(): void {
    // No-op for fallback textarea copy.
  }

  scrollIntoView(): void {
    // No-op in headless harness.
  }

  addEventListener(type: string, fn: (event: MockEvent) => void, capture = false): void {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture: Boolean(capture) });
    this.listeners.set(type, list);
  }

  dispatchEvent(event: MockEvent): void {
    event.target = this;
    const chain: MockElement[] = [];
    let cur: MockElement | null = this;
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentNode;
    }
    for (const node of chain) {
      for (const entry of node.listeners.get(event.type) ?? []) {
        if (entry.capture) entry.fn(event);
      }
    }
    if (event.type === "click" && this.onclick) this.onclick(event);
    for (const entry of this.listeners.get(event.type) ?? []) {
      if (!entry.capture) entry.fn(event);
    }
  }

  click(): void {
    this.dispatchEvent(new MockEvent("click"));
  }

  matches(selector: string): boolean {
    const s = selector.trim();
    if (s.includes(",")) return s.split(",").some(part => this.matches(part));
    const attrMatches = [...s.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)];
    let base = s.replace(/\[[^\]]+\]/g, "");
    const classes = [...base.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(m => m[1]);
    base = base.replace(/\.[a-zA-Z0-9_-]+/g, "");
    const idMatch = base.match(/#([a-zA-Z0-9_-]+)/);
    base = base.replace(/#[a-zA-Z0-9_-]+/g, "");
    const tag = base.trim().toUpperCase();

    if (tag && this.tagName !== tag) return false;
    if (idMatch && this.id !== idMatch[1]) return false;
    for (const cls of classes) {
      if (!this.classList.contains(cls)) return false;
    }
    for (const [, attr, expected] of attrMatches) {
      if (attr === "open") {
        if (!this.open) return false;
        continue;
      }
      if (attr === "hidden") {
        if (!this.hidden) return false;
        continue;
      }
      const actual = this.getAttribute(attr);
      if (actual === null) return false;
      if (expected !== undefined && actual !== expected) return false;
    }
    return true;
  }

  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    const visit = (node: MockElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }

  querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function parseBodyDom(html: string): MockElement {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<script>/i);
  if (!bodyMatch) throw new Error("Could not locate body markup before inline script.");
  const markup = bodyMatch[1] ?? "";
  const root = new MockElement("body");
  const stack: MockElement[] = [root];
  const voidTags = new Set(["INPUT", "META", "LINK", "BR", "HR", "IMG", "PATH"]);
  const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;

  for (const match of markup.matchAll(tokenRe)) {
    const [, closeTag, openTag, rawAttrs, text] = match;
    if (closeTag) {
      const upper = closeTag.toUpperCase();
      while (stack.length > 1 && stack[stack.length - 1]?.tagName !== upper) stack.pop();
      if (stack.length > 1) stack.pop();
    } else if (openTag) {
      const el = new MockElement(openTag);
      const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*"([^"]*)")?/g;
      for (const a of (rawAttrs ?? "").matchAll(attrRe)) {
        const name = a[1];
        if (!name || name === "/") continue;
        el.setAttribute(name, a[2] ?? "");
      }
      stack[stack.length - 1]?.appendChild(el);
      const selfClosing = (rawAttrs ?? "").trim().endsWith("/") || voidTags.has(el.tagName);
      if (!selfClosing) stack.push(el);
    } else if (text && text.trim()) {
      stack[stack.length - 1]?.append(text.trim());
    }
  }
  return root;
}

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(e: { data: string }) => void>>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, fn: (e: { data: string }) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  emit(type: string, payload: unknown): void {
    const data = JSON.stringify(payload);
    for (const fn of this.listeners.get(type) ?? []) fn({ data });
  }
}

interface DashboardHarness {
  body: MockElement;
  byId: (id: string) => MockElement;
  eventSources: MockEventSource[];
  flushTimers: (maxSteps?: number) => void;
  dispatchKey: (key: string) => void;
  setActiveElement: (el: MockElement | null) => void;
}

async function mountDashboard(options?: { protocol?: "http:" | "file:" }): Promise<DashboardHarness> {
  const html = await readFile(INDEX_HTML_PATH, "utf8");
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  if (!scriptMatch?.[1]) throw new Error("Inline script missing from index.html");

  const body = parseBodyDom(html);
  MockEventSource.instances = [];
  const docListeners = new Map<string, Array<(ev: MockEvent) => void>>();
  let activeElement: MockElement | null = null;
  let nextTimerId = 1;
  const timers = new Map<number, () => void>();

  const byId = (id: string): MockElement => {
    const found = body.querySelector(`#${id}`);
    if (!found) throw new Error(`Element #${id} not found`);
    return found;
  };

  const mockDocument = {
    body,
    get activeElement() {
      return activeElement;
    },
    getElementById: (id: string) => body.querySelector(`#${id}`),
    querySelector: (sel: string) => body.querySelector(sel),
    querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    createElement: (tag: string) => new MockElement(tag),
    execCommand: () => true,
    addEventListener: (type: string, fn: (ev: MockEvent) => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
  };

  const sandbox = {
    document: mockDocument,
    location: { protocol: options?.protocol ?? "http:" },
    EventSource: MockEventSource,
    Event: MockEvent,
    TextEncoder,
    crypto: webcrypto,
    navigator: { clipboard: { writeText: async () => undefined } },
    setTimeout: (fn: () => void) => {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  };

  vm.runInNewContext(scriptMatch[1], sandbox, { filename: "index.html#script" });

  return {
    body,
    byId,
    eventSources: MockEventSource.instances,
    flushTimers(maxSteps = 50) {
      let ran = 0;
      while (timers.size > 0 && ran < maxSteps) {
        const entry = timers.entries().next().value as [number, () => void] | undefined;
        if (!entry) break;
        timers.delete(entry[0]);
        entry[1]();
        ran += 1;
      }
    },
    dispatchKey(key: string) {
      const ev = new MockEvent("keydown", { key });
      for (const fn of docListeners.get("keydown") ?? []) fn(ev);
    },
    setActiveElement(el: MockElement | null) {
      activeElement = el;
    },
  };
}

describe("dashboard inspector UI", () => {
  it("enforces privacy, zero external network assets, accessibility, and responsive structure", async () => {
    const html = await readFile(INDEX_HTML_PATH, "utf8");
    const script = html.match(/<script>([\s\S]*?)<\/script>/i)?.[1] ?? "";

    // No external network URLs, CDNs, fonts, or unsafe DOM sinks.
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/@import/i);
    expect(html).not.toMatch(/<script\s+src=/i);
    expect(script).not.toMatch(/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
    expect(script).not.toMatch(/\bfetch\s*\(/);

    // Core landmarks, headings, accessibility semantics, and responsive rules.
    expect(html).toContain('<a class="skip-link" href="#main">');
    expect(html).toContain('<h1 class="logo">AegisAir</h1>');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('role="meter"');
    expect(html).toContain("prefers-reduced-motion: reduce");
    expect(html).toContain("@media (max-width: 920px)");
    expect(html).toContain("@media (max-width: 640px)");

    // Server/test compatibility markers preserved.
    expect(html).toContain("EventSource");
    expect(html).toContain("/api/status");
    expect(html).toContain("/api/audit");
    expect(html).toContain("Simulate Demo Event Stream");
  });

  it("renders live SSE telemetry, filters actions/outbox/ledger, and inspects historical firewall decisions", async () => {
    const ui = await mountDashboard({ protocol: "http:" });
    expect(ui.eventSources).toHaveLength(1);
    const sse = ui.eventSources[0]!;
    expect(sse.url).toBe("/events");

    sse.onopen?.();
    expect(ui.byId("conn").textContent).toBe("SSE · Live");

    sse.emit("status", {
      posture: "virtual-airgap",
      profile: "laptop-standard",
      models: { local: "qwen3.5:4b", gate: "qwen3.5:4b", oracle: "claude-sonnet" },
    });
    sse.emit("kpi", {
      localCalls: 3,
      promptTokens: 1200,
      completionTokens: 300,
      latencyMs: 900,
      firewallBlocks: 2,
      leaksBlocked: 2,
      egressBytes: 64,
      egressTokens: 16,
      firewallPasses: 1,
      oracleCalls: 1,
      rewrites: 1,
      toolCalls: 4,
    });

    expect(ui.byId("posture").textContent).toBe("VIRTUAL AIR-GAP");
    expect(ui.byId("local").textContent).toBe("qwen3.5:4b");
    expect(ui.byId("gate").textContent).toBe("qwen3.5:4b");
    expect(ui.byId("oracle").textContent).toBe("claude-sonnet");
    expect(ui.byId("profile").textContent).toBe("laptop-standard");
    expect(ui.byId("blocks").textContent).toBe("2");
    expect(ui.byId("blocks-sub").textContent).toContain("1 rewrite");
    expect(ui.byId("bytes").textContent).toBe("64");
    expect(ui.byId("bytes-sub").textContent).toContain("1 confirmed call");
    expect(ui.byId("calls").textContent).toBe("4 tools");

    const now = "2026-12-12T20:00:00.000Z";
    sse.emit("agent", { at: now, event: { kind: "local_tool", name: "read_file" } });
    sse.emit("agent", { at: now, event: { kind: "firewall_block", detail: "workspace_identifier" } });
    sse.emit("agent", { at: now, event: { kind: "retry", attempt: 1 } });
    sse.emit("agent", {
      at: now,
      event: {
        kind: "review",
        scores: {
          contains_proprietary_ip: 0.02,
          contains_identifiable_entity_or_pii: 0.01,
          requires_frontier_reasoning: 0.88,
        },
      },
    });
    expect(ui.byId("stage2").textContent).toBe("awaiting review");
    const meters = ui.body.querySelectorAll(".track");
    expect(meters[0]?.getAttribute("aria-valuetext")).toBe("IP risk 2.0%");
    expect(meters[2]?.getAttribute("aria-valuetext")).toBe("Frontier-need 88.0%");

    sse.emit("agent", { at: now, event: { kind: "firewall_pass" } });
    sse.emit("agent", { at: now, event: { kind: "oracle" } });
    sse.emit("agent", {
      at: now,
      event: { kind: "outbound", text: "Explain Welford variance update.", status: 200 },
    });
    sse.emit("agent", {
      at: now,
      event: { kind: "outbound", text: "Compare ring buffer sizing strategies.", status: 200 },
    });
    sse.emit("agent", { at: now, event: { kind: "local_final" } });

    // Action category filtering + search.
    expect(ui.byId("actions").querySelectorAll(".row")).toHaveLength(6);
    const blocksBtn = ui.body.querySelector('[data-action-filter="blocks"]')!;
    blocksBtn.click();
    expect(blocksBtn.getAttribute("aria-pressed")).toBe("true");
    expect(ui.byId("actions").querySelectorAll(".row")).toHaveLength(1);
    expect(ui.byId("actions").textContent).toContain("workspace_identifier");
    expect(ui.byId("action-meta").textContent).toBe("1 / 6 shown");

    ui.byId("action-clear").click();
    expect(ui.byId("actions").querySelectorAll(".row")).toHaveLength(6);

    const actionSearch = ui.byId("action-search");
    actionSearch.value = "read_file";
    actionSearch.dispatchEvent(new MockEvent("input"));
    expect(ui.byId("actions").querySelectorAll(".row")).toHaveLength(1);
    expect(ui.byId("actions").textContent).toContain("read_file");

    // Outbox search filtering.
    expect(ui.byId("outbox").querySelectorAll(".receipt")).toHaveLength(2);
    const outboxSearch = ui.byId("outbox-search");
    outboxSearch.value = "Welford";
    outboxSearch.dispatchEvent(new MockEvent("input"));
    expect(ui.byId("outbox").querySelectorAll(".receipt")).toHaveLength(1);
    expect(ui.byId("outbox").textContent).toContain("Explain Welford variance update.");
    ui.byId("outbox-clear").click();
    expect(ui.byId("outbox").querySelectorAll(".receipt")).toHaveLength(2);

    // Audit ledger + historical firewall gate inspection.
    const h1 = "1".repeat(64);
    const h2 = "2".repeat(64);
    const h3 = "3".repeat(64);
    sse.emit("audit", {
      verification: { valid: true, entries: 3, head: h3 },
      entries: [
        {
          version: 1,
          sequence: 1,
          timestamp: now,
          attemptId: "11111111-1111-4111-8111-111111111111",
          mode: "virtual-airgap",
          requestHash: null,
          previousHash: "0".repeat(64),
          hash: h1,
          event: {
            kind: "decision",
            decision: {
              outcome: "deterministic_block",
              result: { status: "block", findings: ["workspace_identifier", "file_path"] },
            },
          },
        },
        {
          version: 1,
          sequence: 2,
          timestamp: now,
          attemptId: "22222222-2222-4222-8222-222222222222",
          mode: "virtual-airgap",
          requestHash: "a".repeat(64),
          previousHash: h1,
          hash: h2,
          event: {
            kind: "decision",
            decision: {
              outcome: "human_approved",
              provider: "ollama-prob-gate",
              scores: {
                contains_proprietary_ip: 0.01,
                contains_identifiable_entity_or_pii: 0.02,
                requires_frontier_reasoning: 0.91,
              },
            },
          },
        },
        {
          version: 1,
          sequence: 3,
          timestamp: now,
          attemptId: "22222222-2222-4222-8222-222222222222",
          mode: "virtual-airgap",
          requestHash: "a".repeat(64),
          previousHash: h2,
          hash: h3,
          event: { kind: "delivery", status: "succeeded" },
        },
      ],
    });

    expect(ui.byId("chain").textContent).toBe("✓ Verified");
    expect(ui.byId("head-hash").textContent).toBe("HEAD 33333333");
    expect(ui.byId("ledger").querySelectorAll("details.ledger-entry")).toHaveLength(3);
    expect(ui.byId("stage2").textContent).toBe("human approved");

    // Expand all / collapse all toggle.
    ui.byId("ledger-toggle-all").click();
    expect(ui.byId("ledger").querySelectorAll("details.ledger-entry").every(d => d.open)).toBe(true);
    expect(ui.byId("ledger-toggle-all").textContent).toBe("Collapse all");
    ui.byId("ledger-toggle-all").click();
    expect(ui.byId("ledger").querySelectorAll("details.ledger-entry").every(d => !d.open)).toBe(true);

    // Filter ledger to Blocked entries only, then inspect #001 in Firewall Gate.
    ui.body.querySelector('[data-ledger-filter="blocks"]')!.click();
    const blockedRows = ui.byId("ledger").querySelectorAll("details.ledger-entry");
    expect(blockedRows).toHaveLength(1);
    expect(blockedRows[0]?.textContent).toContain("#001");

    const inspectBtn = blockedRows[0]!.querySelectorAll("button").find(b => b.textContent === "Inspect in gate");
    expect(inspectBtn).toBeDefined();
    inspectBtn!.click();

    expect(ui.byId("inspect-banner").hidden).toBe(false);
    expect(ui.byId("inspect-seq").textContent).toBe("#001");
    expect(ui.byId("stage1").textContent).toContain("BLOCK · workspace_identifier + file_path");
    expect(ui.byId("stage1-findings").hidden).toBe(false);
    expect(ui.byId("stage1-findings").querySelectorAll(".chip")).toHaveLength(2);

    // Pressing Escape returns gate to latest decision.
    ui.dispatchKey("Escape");
    expect(ui.byId("inspect-banner").hidden).toBe(true);
    expect(ui.byId("stage2").textContent).toBe("human approved");
  });

  it("isolates demo replay from live SSE buffer, withholds tampered entries, respects file:// offline mode, and prevents XSS", async () => {
    // 1. Offline file:// mode creates no EventSource and hides live JSON links.
    const offlineUi = await mountDashboard({ protocol: "file:" });
    expect(offlineUi.eventSources).toHaveLength(0);
    expect(offlineUi.byId("links").hidden).toBe(true);
    expect(offlineUi.byId("conn").textContent).toBe("File preview");

    // 2. Live mode + demo replay isolation.
    const ui = await mountDashboard({ protocol: "http:" });
    const sse = ui.eventSources[0]!;
    sse.onopen?.();
    sse.emit("status", {
      posture: "strict-airgap",
      profile: "laptop-lite",
      models: { local: "qwen3.5:2b", gate: null, oracle: null },
    });

    // Start demo replay.
    ui.byId("simulate").click();
    expect(ui.byId("demo").hidden).toBe(false);
    expect(ui.byId("demo-banner").hidden).toBe(false);
    expect(ui.byId("links").hidden).toBe(true);
    expect(ui.byId("simulate").textContent).toBe("× Exit replay");

    // Inject a live SSE event with an XSS payload while demo replay is active.
    const xssPayload = '<img src=x onerror="alert(1)">';
    sse.emit("agent", {
      at: "2026-12-12T20:05:00.000Z",
      event: { kind: "outbound", text: xssPayload, status: 200 },
    });

    // Complete demo replay; live XSS payload must NOT appear in demo view.
    ui.flushTimers();
    expect(ui.byId("conn").textContent).toBe("Replay · complete");
    expect(ui.byId("outbox").textContent).toContain("streaming mean");
    expect(ui.byId("outbox").textContent).not.toContain(xssPayload);
    expect(ui.byId("ledger").querySelectorAll("details.ledger-entry")).toHaveLength(4);

    // Exit replay -> live view restored with background SSE event intact and safely escaped.
    ui.byId("simulate").click();
    expect(ui.byId("demo").hidden).toBe(true);
    expect(ui.byId("links").hidden).toBe(false);
    expect(ui.byId("posture").textContent).toBe("STRICT AIR-GAP");
    expect(ui.byId("outbox").textContent).toContain(xssPayload);
    expect(ui.byId("outbox").querySelectorAll("img")).toHaveLength(0);

    // Tampered audit chain must withhold all entries and display an alert.
    sse.emit("audit", {
      verification: { valid: false, reason: "hash_mismatch", line: 2 },
      entries: [
        {
          version: 1,
          sequence: 1,
          timestamp: "2026-12-12T20:05:00.000Z",
          attemptId: "11111111-1111-4111-8111-111111111111",
          mode: "strict-airgap",
          requestHash: null,
          previousHash: "0".repeat(64),
          hash: "f".repeat(64),
          event: { kind: "decision", decision: { outcome: "blocked_offline" } },
        },
      ],
    });
    expect(ui.byId("chain").textContent).toBe("× Tampered");
    expect(ui.byId("ledger").querySelectorAll("details.ledger-entry")).toHaveLength(0);
    const alert = ui.byId("ledger").querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain("hash_mismatch at line 2");
  });
});
