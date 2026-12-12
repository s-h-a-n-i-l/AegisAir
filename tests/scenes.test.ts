import { expect, it } from "vitest";
import { decodeScene, localScenes, Scene } from "../src/dashboard/scenes.js";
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
