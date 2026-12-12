import { randomInt } from "node:crypto";
import { z } from "zod";
import type { HttpTransport } from "../transport/http.js";

const Scene = z.strictObject({
  layout: z.enum(["panorama", "catalog", "poster", "console", "ticket", "journal", "desktop", "directory"]),
  palette: z.enum([
    "apricot",
    "midnight",
    "ultraviolet",
    "lagoon",
    "lichen",
    "cherry",
    "porcelain",
    "marine",
    "orchid",
    "carbon",
    "lemon",
    "dusk",
  ]),
  type: z.enum(["news", "grotesk", "terminal", "italic", "heavy"]),
  image: z.enum(["eclipse", "botanical", "metropolis", "tides", "crystal", "terrain", "vortex", "portal"]),
  control: z.enum([
    "dial",
    "keys",
    "tabs",
    "switches",
    "shuffle",
    "steps",
    "accordion",
    "chat",
    "map",
    "poll",
  ]),
  ornament: z.enum(["barcode", "signal", "ticker", "clock", "seal", "coordinates"]),
  brand: z.string().trim().min(1).max(32),
  title: z.string().trim().min(1).max(55),
  intro: z.string().trim().min(2).max(160),
  items: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(32),
        result: z.string().trim().min(1).max(110),
      }),
    )
    .min(2)
    .max(5),
});
export type SceneSpec = z.infer<typeof Scene>;
export type SceneGenerator = (index: number, signal: AbortSignal) => Promise<SceneSpec>;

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

// Vary the available vocabulary so even a small model that favors the first
// enum value doesn't settle on one layout. No user text reaches this endpoint.
function vocabulary(recent: SceneSpec[]) {
  const schema = z.toJSONSchema(Scene);
  for (const [name, field] of Object.entries(schema.properties ?? {})) {
    if (typeof field !== "object" || !field.enum) continue;
    const excluded = new Set(
      recent.slice(-Math.min(3, field.enum.length - 3)).map((site) => site[name as keyof SceneSpec]),
    );
    const options = field.enum.filter((value) => typeof value === "string" && !excluded.has(value));
    field.enum = Array.from({ length: 3 }, () => options.splice(randomInt(options.length), 1)[0]!);
  }
  return schema;
}

export function localScenes(url: string, model: string, transport: HttpTransport): SceneGenerator {
  const recent: SceneSpec[] = [];
  return async (index, signal) => {
    const prompt = [
      "Invent a tiny interactive website for " + pick(places) + ". Visitors can " + pick(tasks) + ".",
      "Write in a " +
        pick(voices) +
        " voice. Choose the layout, art, type, ornament and interaction that best suit it.",
      "Brand: invented short business name. Title: catchy 2-5 word headline. Intro: one short line of fictional lore. Do not instruct users to type, pay, download or visit anything.",
      "Create 2 to 5 distinct items. Each label is a short concrete choice. Each result is what happens when clicked, in 4-10 words.",
      "Write the actual English interface copy. Only harmless imaginary consequences. No real-world advice, unsafe actions, credentials, URLs or markup. Study " +
        index +
        ".",
    ].join(" ");
    const response = await transport({
      url: new URL("/api/chat", url).toString(),
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      timeoutMs: 45000,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: vocabulary(recent),
        options: { temperature: 1.05, num_predict: 480, seed: randomInt(2147483647) },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (response.status !== 200) throw new Error("Local generation unavailable.");
    const site = Scene.parse(JSON.parse(JSON.parse(response.body).message.content));
    recent.push(site);
    if (recent.length > 3) recent.shift();
    return site;
  };
}
