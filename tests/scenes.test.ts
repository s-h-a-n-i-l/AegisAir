import { expect, it } from "vitest";
import { expandBrief, decodeScene, localScenes, Scene } from "../src/dashboard/scenes.js";
import { startDashboard } from "../src/dashboard/server.js";
import { emptyStats } from "../src/agent/events.js";
import { tempDir } from "./helpers.js";

const wire = {
  brand: "Nocturne",
  title: "Dream delivery",
  intro: "Select a night.",
  colors: "#444444 #ffffff #f8755c",
  font: "sans",
  tree: "RSP 11 12 13 2 141 142",
  widgets: ["meter 15", "knob 22"],
  surfaces: ["skin #f8755c satin y 03862 3 123 821 449 123 700"],
  states: {
    A: { next: "C", effect: "bloom", action: "Dream", alternate: "Awake", message: "Pick a night." },
    B: { next: "A", effect: "split", action: "Reset", message: "The sun rises." },
    C: { next: "B", effect: "twirl", action: "Wake", message: "Your parcel arrived." },
  },
};
const spec = decodeScene(wire);

it("preserves model geometry, animation, nested component addresses and edges", () => {
  expect(spec.tree.story).toBe("141");
  expect(spec.tree.widgets[1]).toEqual({ kind: "knob", at: "22" });
  expect(spec.states.A).toMatchObject({ next: "C", effect: "bloom", action: "Dream" });
  expect(spec.surfaces[0]).toMatchObject({ points: "123 821 449 123 700", motion: "03862" });
  expect(() =>
    decodeScene({ ...wire, states: { ...wire.states, A: { ...wire.states.A, next: "A" } } }),
  ).toThrow();
  expect(() => decodeScene({ ...wire, tree: "RSP 11 12 13 2 141 142 script" })).toThrow();
  expect(() =>
    decodeScene({ ...wire, surfaces: ["skin #f8755c satin y 03862 3 000 000 000 000 000"] }),
  ).toThrow();
  expect(() => decodeScene({ ...wire, colors: "url(https://example.org)" })).toThrow();
});
it("bundles only valid local scenes", async () => {
  const { reserve } = await import("../src/dashboard/public/reserve.js");
  expect(reserve.length).toBeGreaterThan(0);
  for (const item of reserve) expect(Scene.parse(item)).toEqual(item);
});

it("only accepts bounded scene data from a tool-free local request", async () => {
  const generate = (data: object) =>
    localScenes("http://127.0.0.1:11434", "local", async (call) => {
      expect(call.url).toBe("http://127.0.0.1:11434/api/chat");
      const body = JSON.parse(call.body!);
      expect(body.tools).toBeUndefined();
      expect(body.messages).toHaveLength(1);
      expect(body.messages[0].content).toContain("Study 37");
      return { status: 200, body: JSON.stringify({ message: { content: JSON.stringify(data) } }) };
    })(37, new AbortController().signal);
  await expect(generate(wire)).resolves.toEqual(spec);
  await expect(generate({ ...wire, surfaces: [] })).rejects.toThrow();
  await expect(generate({ ...wire, code: "arbitrary" })).rejects.toThrow();
  await expect(generate({ ...wire, layout: "invalid" })).rejects.toThrow();
});

it("serves local assets and limits generation to one same-origin request at a time", async () => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const indices: number[] = [];
  const server = await startDashboard(
    {
      workspaceRoot: await tempDir("aegis-scenes-"),
      posture: "strict-airgap",
      profile: "laptop-lite",
      localModel: "local",
      oracleModel: null,
      stats: emptyStats(),
      async generateScene(index) {
        indices.push(index);
        entered.resolve();
        await release.promise;
        return spec;
      },
    },
    { port: 0 },
  );
  const origin = "http://127.0.0.1:" + server.port;
  const post = (id: string, from = origin) =>
    fetch(origin + "/api/scene/" + id, {
      method: "POST",
      headers: { origin: from, "X-Aegis-Site": "2" },
    });
  try {
    expect(await (await fetch(origin)).text()).toContain("gallery.js");
    expect((await fetch(origin + "/three.module.js")).status).toBe(200);
    expect((await post("1", "https://example.org")).status).toBe(403);
    expect((await post("1?prompt=x")).status).toBe(405);
    expect((await fetch(origin + "/api/scene/1")).status).toBe(404);
    const first = post("24");
    await entered.promise;
    expect((await post("25")).status).toBe(429);
    release.resolve();
    expect(await (await first).json()).toEqual(spec);
    expect(indices).toEqual([24]);
  } finally {
    release.resolve();
    await server.close();
  }
});

const brief = {
  title: "Moonrise", invitation: "Choose the moon's orbit.",
  left: "Go_home", right: "Fly away", resultLeft: "You land.", resultRight: "You escape.",
  motif: "orbit", finish: "alloy", palette: "tide", form: "75",
};

it("expands compact designs into bounded, distinct actions and geometry", () => {
  const site = expandBrief(brief, "a moon", 65539);
  expect(site.sculpture).toMatchObject({ symmetry: 7, twist: 5, seed: 3 });
  expect(site.states.A.action).toBe("Go home");
  expect(site.states.A.next).toBe("B");
  expect(site.states.C.next).toBe("B");
  const { brand, title, art, intro, story, button } = site.tree;
  expect(new Set([brand, title, art, intro, story, button]).size).toBe(6);
  const duplicate = expandBrief({ ...brief, left: "Fly away" }, "a moon", 0);
  expect(duplicate.states.A.action).not.toBe(duplicate.states.A.alternate);
  for (const invalid of [{ form: "01" }, { motif: "script" }, { palette: "url(x)" }, { code: "x" }])
    expect(() => expandBrief({ ...brief, ...invalid }, "a moon", 0)).toThrow();
  expect(() => Scene.parse({ ...site, sculpture: undefined })).toThrow();
});

it("uses a compact, schema-constrained request for live scenes", async () => {
  const scene = await localScenes("http://127.0.0.1:11434", "local", async call => {
    const request = JSON.parse(call.body!);
    expect(request.format.properties.motif).toBeDefined();
    expect(request.format.properties.surfaces).toBeUndefined();
    expect(request.options.num_predict).toBe(256);
    return { status: 200, body: JSON.stringify({ message: { content: JSON.stringify(brief) } }) };
  })(24, new AbortController().signal);
  expect(scene.sculpture?.motif).toBe("orbit");
});

it("directs three parallel roles with one invented object and validates each part", async () => {
  const barrier = Promise.withResolvers<void>();
  const calls: string[] = [];
  const layout = { type: "mono", align: "left", size: "bold" };
  const page = { flow: "columns", balance: "equal", frame: "disc", backdrop: "plain", controls: "links", signature: "Lot 3" };
  const concept = { signature: page.signature, name: "Ice House", object: "Melting clock", purpose: "Catch lost hours", paper: "#eeeeee", ink: "#111111", accent: "#fe0222" };
  const motion = { enter: "zoom", leave: "turn", text: "lift", easing: "soft" };
  let attempts = 0;
  const { motif, finish, form, palette, title, ...words } = brief;
  const gen = localScenes("http://127.0.0.1:11434", "writer", async call => {
    const request = JSON.parse(call.body!);
    calls.push(request.model);
    let value: unknown = concept;
    if (calls.length === 2) {
      const { signature, ...details } = page;
      expect(request.options.temperature).toBeGreaterThan(1);
      value = { ...details, ...layout, grid: "a" };
    } else if (calls.length > 2) {
      expect(request.messages[0].content).toContain(concept.object);
      await barrier.promise;
      value = request.model === "writer" ? (++attempts === 1 ? { ...words, invitation: "Try this exact object in under ten words." } : { ...words, invitation: "What if time could melt?" }) :
        request.model === "artist" ? { parts: ["lens 155551 575 555 000 1 y ink","fin 126621 283 655 002 8 y gold"], twist: "3", finish } : motion;
    }
    return { status: 200, body: JSON.stringify({ message: { content: JSON.stringify(value) } }) };
  }, "artist", "director");
  const result = gen(67, new AbortController().signal);
  expect(calls).toEqual(["artist","director"]);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(calls).toEqual(["artist","director","writer","artist","director"]);
  barrier.resolve();
  const site = await result;
  expect(attempts).toBe(2);
  expect(site).toMatchObject({ brand: concept.name, title: concept.object, page, layout, motion, font: "mono", sculpture: { twist: 3 } });
  expect(site.page?.rows.replaceAll(" ", "").split("").sort().join("")).toBe("ACHT");
  expect(site.sculpture?.parts?.[1]?.build).toBe("fin");
  expect(() => Scene.parse({ ...site, motion: { ...motion, enter: "script" } })).toThrow();
  const parts = site.sculpture!.parts!;
  for (const bad of [{ repeat: "999" }, { size: "000" }, { build: "code" }])
    expect(() => Scene.parse({ ...site, sculpture: { ...site.sculpture, parts: [parts[0], { ...parts[1], ...bad }] } })).toThrow();
});
