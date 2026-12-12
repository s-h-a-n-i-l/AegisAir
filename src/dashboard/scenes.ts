import { randomInt } from "node:crypto";
import { z } from "zod";
import type { HttpTransport } from "../transport/http.js";

const text = (max: number) => z.string().trim().min(1).max(max);
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const Surface = z.strictObject({
  method: z.enum(["skin", "sweep", "fold", "revolve", "ribbon", "hull"]),
  points: z.string().regex(/^[0-9]{3}( [0-9]{3}){4,11}$/),
  color,
  finish: z.enum(["chrome", "glass", "satin", "ink", "wire"]),
  axis: z.enum(["x", "y", "z"]),
  motion: z.string().regex(/^[0-9]{5}$/),
  copies: z.enum(["1", "2", "3", "5", "8"]),
});
const State = z.strictObject({
  message: text(100),
  action: text(30),
  next: z.enum(["A", "B", "C"]),
  effect: z.enum(["invert", "bloom", "split", "twirl", "freeze", "shrink", "mirror", "melt"]),
});
const path = z.string().regex(/^[1-5]{1,4}$/);
const widget = z.enum(["meter", "stamp", "rule", "ticker", "history", "knob", "back", "clock", "badge"]);
export const Scene = z.strictObject({
  brand: text(36),
  title: text(60),
  intro: text(148),
  paper: color,
  ink: color,
  accent: color,
  font: z.enum(["serif", "mono", "sans", "italic", "black"]),
  tree: z.strictObject({
    boxes: z.string().regex(/^[RSPGC]{2,9}$/),
    brand: path,
    title: path,
    intro: path,
    art: path,
    story: path,
    button: path,
    widgets: z
      .array(z.strictObject({ kind: widget, at: path }))
      .min(1)
      .max(4),
  }),
  surfaces: z.array(Surface).min(1).max(3),
  states: z.strictObject({
    A: State.extend({ alternate: text(32), next: z.enum(["B", "C"]) }),
    B: State.extend({ next: z.enum(["A", "C"]) }),
    C: State.extend({ next: z.enum(["A", "B"]) }),
  }),
});
export type SceneSpec = z.infer<typeof Scene>;
export type SceneGenerator = (index: number, signal: AbortSignal) => Promise<SceneSpec>;
// Compact transport grammar saves hundreds of output tokens. Always expand and
// revalidate before rendering. The browser only ever sees the full Scene type.
const Wire = z.strictObject({
  brand: text(32),
  title: text(50),
  intro: text(100),
  states: Scene.shape.states,
  colors: z.string().regex(/^#[0-9a-fA-F]{6} #[0-9a-fA-F]{6} #[0-9a-fA-F]{6}$/),
  font: Scene.shape.font,
  tree: z.string().regex(/^[RSPGC]{2,8}( [1-5]{1,4}){6}$/),
  widgets: z
    .array(z.string().regex(/^(meter|stamp|rule|ticker|history|knob|back|clock|badge) [1-5]{1,4}$/))
    .min(1)
    .max(3),
  surfaces: z
    .array(
      z
        .string()
        .regex(
          /^(skin|sweep|fold|revolve|ribbon|hull) #[0-9a-fA-F]{6} (chrome|glass|satin|ink|wire) [xyz] [0-9]{5} [12358] [0-3][0-9][0-3] [6-9][0-9][0-3] [0-9][0-9][7-9]( [0-9]{3}){2,7}$/,
        ),
    )
    .min(1)
    .max(3),
});
export function decodeScene(value: unknown): SceneSpec {
  const data = Wire.parse(value);
  const [paper, ink, accent] = data.colors.split(" ");
  const [boxes, brand, title, intro, art, story, button] = data.tree.split(" ");
  const widgets = data.widgets.map((w) => {
    const [kind, at] = w.split(" ");
    return { kind, at };
  });
  const surfaces = data.surfaces.map((s) => {
    const [method, color, finish, axis, motion, copies, ...vertices] = s.split(" ");
    return { method, color, finish, axis, motion, copies, points: vertices.join(" ") };
  });
  const states = data.states;
  return Scene.parse({
    brand: data.brand,
    title: data.title,
    intro: data.intro,
    font: data.font,
    paper,
    ink,
    accent,
    tree: { boxes, brand, title, intro, art, story, button, widgets },
    surfaces,
    states,
  });
}

const places = [
  "a fog-powered airport",
  "a hotel for discarded dreams",
  "a moon with two sunsets",
  "a library under the sea",
  "the last laundromat on Earth",
  "a garden of artificial birds",
  "a post office for lost decades",
  "a city inside a vending machine",
  "an orchestra of insects",
  "a retired satellite",
  "an underwater cinema",
  "a museum of imaginary weather",
  "a train through the afterlife",
  "a florist on Mars",
  "a medieval video arcade",
  "a radio station run by ghosts",
  "a volcano in winter",
  "a floating noodle shop",
  "a desert full of telephone booths",
  "the inside of a whale",
  "a town where shadows vote",
  "a space elevator",
  "an interdimensional bakery",
  "a sleep research colony",
  "an abandoned theme park",
  "a clockmaker on a glacier",
  "a union of talking furniture",
  "a factory that makes luck",
  "an opera for houseplants",
  "a pirate submarine",
];
const tasks = [
  "choose a destination",
  "tune into a transmission",
  "adopt a strange pet",
  "pick a secret service",
  "decode a message",
  "design a ritual",
  "select a lost memory",
  "change the weather",
  "browse a classified ad",
  "order something impossible",
  "program a machine",
  "preview a festival lineup",
  "make a risky bargain",
  "explore an exhibit",
  "borrow a personality",
  "schedule a delivery",
  "choose a new law",
  "consult an oracle",
  "navigate a crisis",
  "select a recipe",
];
const voices = [
  "deadpan",
  "wildly enthusiastic",
  "melancholy",
  "absurd and specific",
  "mysterious",
  "bureaucratic",
  "luxurious",
  "playful",
  "retro-futurist",
];
const pick = (values: string[]) => values[randomInt(values.length)];

const materials = [
  "fluted enamel",
  "pleated silk",
  "an origami animal",
  "molten glass",
  "a spiky seed pod",
  "a twisted ribbon",
  "iridescent porcelain",
  "a mechanical flower",
  "a crystal instrument",
  "a luminous shell",
  "an impossible relic",
  "a coral crown",
];
const designs = [
  "oversized editorial type",
  "a dense technical instrument",
  "a tiny handheld device",
  "an asymmetric print magazine",
  "a transit timetable",
  "a two-column storefront",
  "a playful operating system",
  "a futurist shrine",
  "a stack of punched coupons",
];

export function localScenes(url: string, model: string, transport: HttpTransport): SceneGenerator {
  return async (index, signal) => {
    const prompt = [
      "Design a fictional interactive " +
        pick(designs) +
        " for " +
        pick(places) +
        ". Visitors " +
        pick(tasks) +
        ". Voice: " +
        pick(voices) +
        ".",
      "Minified JSON. Short English copy, intro under 12 words. States: message is fictional status text (6 words), action is a 2 word button label taking you to next. A also has alternate button leading to the other outcome. Give it a different 2 word label. Colors are background, contrasting ink, accent.",
      "Design a tree. boxes defines containers in preorder R=row S=stack P=panel G=grid C=center. After boxes write 6 paths IN ORDER for brand title intro art story button. 21 is second group first child. Use different paths. Put art alone opposite a nested headline group. Group story with button. Add 2 widgets.",
      "Design a 3D object like " +
        pick(materials) +
        ". Write two contrasting surfaces starting with " +
        pick(["ribbon", "skin", "sweep", "hull", "fold", "revolve"]) +
        ". Each line: method color material axis 5 rotation keys copies and control points. Each point is xyz as three digits, 000 to 999 centered at 555. Avoid repeating points. Vary all coordinates widely to sculpt an original silhouette. Use 6-10 points per part. motion is five rotation keyframes from 0 to 9. skin/fold connect strips, sweep follows a path, revolve turns a profile, hull spans vertices.",
      "Write an interactive 3-state story. Start at A. Each action must change the experience. Be concrete and true to this fictional business. The two outcomes B and C should be very different. Choose a visual effect on arrival.",
      "Only harmless fictional outcomes. No real advice, secrets, payment requests, links or code. Study " +
        index +
        ".",
    ].join(" ");
    const response = await transport({
      url: new URL("/api/chat", url).toString(),
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      timeoutMs: 60000,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: z.toJSONSchema(Wire),
        options: { temperature: 1.02, num_predict: 760, seed: randomInt(2147483647) },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (response.status !== 200) throw new Error("Local generation unavailable.");
    return decodeScene(JSON.parse(JSON.parse(response.body).message.content));
  };
}
