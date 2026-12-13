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
  effect: z.enum(["idle", "invert", "bloom", "split", "twirl", "freeze", "shrink", "mirror", "melt"]),
});
const path = z.string().regex(/^[1-5]{1,4}$/);
const widget = z.enum(["meter", "stamp", "rule", "ticker", "history", "knob", "back", "clock", "badge"]);
const Motif = z.enum(["bloom", "orbit", "shell", "weave", "prism", "vortex"]);
const Layout = z.strictObject({
  composition: z.enum(["poster", "journal", "stage", "index", "gallery", "spread"]),
  align: z.enum(["left", "center", "right"]),
  type: z.enum(["serif", "mono", "sans", "italic", "black"]),
  size: z.enum(["quiet", "bold", "display"]),
});
const Motion = z.strictObject({
  enter: z.enum(["rise", "drift", "zoom", "turn", "still"]),
  leave: z.enum(["sink", "drift", "zoom", "turn", "still"]),
  text: z.enum(["lift", "slide", "fade", "still"]),
  easing: z.enum(["linear", "soft", "late"]),
});
// Samples along an arbitrary spatial spline, followed by a width envelope.
const Layer = z.strictObject({
  section: z.enum(["blade", "tube", "pleat", "beads", "facet"]),
  path: z.string().regex(/^[0-9]{3}( [0-9]{3}){3,6}$/).refine(s => new Set(s.split(" ")).size >= 2),
  widths: z.string().regex(/^[0-9]{4}$/),
  copies: z.enum(["1", "2", "3", "4", "5", "6", "8", "12"]),
  axis: z.enum(["x", "y", "z"]),
});
const Geometry = z.strictObject({
  finish: z.enum(["pearl", "alloy", "opal"]),
  twist: z.string().regex(/^[0-9]$/),
  layers: z.array(Layer).min(1).max(3),
});
// Direct the story, sculpture and page from a single invented exhibit.
const Page = z.strictObject({
  // Each row is a set of columns. Repeated letters are resolved before layout.
  rows: z.string().regex(/^[HTAC]{1,3}( [HTAC]{1,3}){1,3}$/),
  balance: z.enum(["equal", "wide-left", "wide-right"]),
  backdrop: z.enum(["plain", "blueprint", "spotlight", "print", "horizon"]),
  frame: z.enum(["free", "arch", "disc", "plate"]),
  controls: z.enum(["ticket", "links", "block", "round"]),
  signature: text(42),
});
const Concept = z.strictObject({
  name: text(32), object: text(38), purpose: text(78),
  paper: color, ink: color, accent: color,
  page: Page, layout: Layout.omit({ composition: true }),
});
const Part = z.strictObject({
  build: z.enum(["lathe", "fin", "coil", "flute", "lens", "fold", "cage", "gem"]),
  profile: z.string().regex(/^[0-9]{6}$/),
  size: z.string().regex(/^[1-9]{3}$/),
  place: z.string().regex(/^[0-9]{3}$/),
  tilt: z.string().regex(/^[0-9]{3}$/),
  repeat: z.enum(["1", "2", "3", "4", "5", "6", "8", "12", "16", "24"]),
  axis: z.enum(["x", "y", "z"]),
  pigment: z.enum(["accent", "ink", "gold", "silver", "enamel"]),
});
const Assembly = z.strictObject({
  finish: Geometry.shape.finish, twist: Geometry.shape.twist,
  parts: z.array(Part).min(2).max(5),
});
const Build = z.strictObject({
  finish: Geometry.shape.finish, twist: Geometry.shape.twist,
  parts: z.array(z.string().regex(/^(coil|flute|fin|cage|gem|lathe|lens|fold) [0-9]{6} [1-9]{3} [0-9]{3} [0-9]{3} (1|2|3|4|5|6|8|12|16|24) [xyz] (ink|gold|silver|accent|enamel)$/)).min(2).max(5),
});
function unpack(value: unknown) {
  const raw = Build.parse(value);
  return Assembly.parse({ ...raw, parts: raw.parts.map(line => {
    const [build, profile, size, place, tilt, repeat, axis, pigment] = line.split(" ");
    return { build, profile, size, place, tilt, repeat, axis, pigment };
  }) });
}
const Sculpture = z.strictObject({
  motif: Motif,
  layers: Geometry.shape.layers.optional(),
  parts: Assembly.shape.parts.optional(),
  finish: z.enum(["pearl", "alloy", "opal"]),
  symmetry: z.number().int().min(3).max(12),
  twist: z.number().int().min(0).max(9),
  seed: z.number().int().min(0).max(65535),
});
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
      .max(4),
  }),
  page: Page.optional(),
  artLabel: text(56).optional(),
  layout: Layout.optional(),
  motion: Motion.optional(),
  sculpture: Sculpture.optional(),
  surfaces: z.array(Surface).max(3),
  states: z.strictObject({
    A: State.extend({ alternate: text(32), next: z.enum(["B", "C"]) }),
    B: State.extend({ next: z.enum(["A", "C"]) }),
    C: State.extend({ next: z.enum(["A", "B"]) }),
  }),
}).refine(s => s.sculpture ? !s.surfaces.length : !!s.surfaces.length, "Choose one geometry format");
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
const pick = (values: string[]) => values[randomInt(values.length)]!;

const palettes = {
  tide: ["#071e26", "#eef9ee", "#78ead3", "sans"],
  flame: ["#20141c", "#fff0dc", "#ff8963", "black"],
  mineral: ["#f0ede3", "#222223", "#234bad", "serif"],
  orchid: ["#221c34", "#fbf3ff", "#d1a2ff", "italic"],
  solar: ["#17212c", "#fff8e9", "#ffcc65", "mono"],
  moss: ["#e8efdb", "#192c24", "#285e49", "serif"],
} as const;

// One short creative brief. Geometry buffers, layout and interaction stay in trusted code.
const Brief = z.strictObject({
  title: text(38), invitation: text(90),
  left: text(30), right: text(30),
  resultLeft: text(88), resultRight: text(88),
  motif: Motif, finish: Sculpture.shape.finish,
  form: z.string().regex(/^[3-9][0-9]$/),
  palette: z.enum(["tide", "flame", "mineral", "orchid", "solar", "moss"]),
});

export function expandBrief(input: unknown, place: string, index: number): SceneSpec {
  const b = Brief.parse(input);
  const [paper, ink, accent, font] = palettes[b.palette];
  const clean = (s: string) => s.replaceAll("_", " ").trim().replace(/[.,:;]+$/, "").trim();
  const label = (s: string) => clean(s.split(/\s+\/\s+/)[0]!).replace(/^(left|right):\s*/i, "");
  const left = label(b.left), right = label(b.right);
  const distinct = left.toLowerCase() !== right.toLowerCase() && left.length > 1 && right.length > 1;
  return Scene.parse({
    brand: place.replace(/^(a|an|the) /i, "").slice(0, 36),
    title: clean(b.title).replace(/\s*[:–-]?\s*Study \d+$/i, "").trim() || b.title, intro: b.invitation, paper, ink, accent, font,
    tree: { boxes: "RS", brand: "11", title: "12", intro: "13", story: "14", button: "15", art: "2", widgets: [] },
    sculpture: { motif: b.motif, finish: b.finish, symmetry: Number(b.form[0]), twist: Number(b.form[1]), seed: index % 65536 },
    surfaces: [],
    states: {
      A: { message: "Choose a path", action: distinct ? left : "First path", alternate: distinct ? right : "Second path", next: "B", effect: "idle" },
      B: { message: b.resultLeft, action: "Try the other path", next: "C", effect: "bloom" },
      C: { message: b.resultRight, action: "Try the other path", next: "B", effect: "split" },
    },
  });
}

const sentence = z.string().regex(/^[^.!?\n]{5,86}[.!?]$/);
const Copy = Brief.omit({ motif: true, finish: true, form: true, palette: true, title: true })
  .extend({ invitation: sentence, resultLeft: sentence, resultRight: sentence });
export function localScenes(url: string, model: string, transport: HttpTransport,
  artModel = process.env["AEGISAIR_ART_MODEL"], motionModel = process.env["AEGISAIR_MOTION_MODEL"]): SceneGenerator {
  return async (index, signal) => {
    const place = pick(places);
    const theme = "Fictional site for " + place + ". Visitors " + pick(tasks) + ". Mood: " + pick(voices) + ".";
    async function request(name: string, schema: z.ZodType, prompt: string, limit: number) {
      const response = await transport({
        url: new URL("/api/chat", url).toString(), method: "POST",
        headers: { "content-type": "application/json" }, signal, timeoutMs: 60000,
        body: JSON.stringify({
          model: name, stream: false, think: false, format: z.toJSONSchema(schema),
          options: { temperature: 0.93, num_predict: limit, seed: randomInt(2147483647) },
          messages: [{ role: "user", content: theme + " " + prompt + " Study " + index + "." }],
        }),
      });
      if (response.status !== 200) throw new Error("Local generation unavailable.");
      return JSON.parse(JSON.parse(response.body).message.content) as unknown;
    }
    const copy = "Invent a striking short title and specific invitation under 12 words. Two different two-word verb and noun button labels. Each consequence under 10 words, second person. No links or code. Choose a palette inspired by " + pick(Object.keys(palettes)) + ". ";
    if (!artModel || !motionModel) {
      const data = await request(model, Brief, copy + "Choose motif, finish, and two digits for symmetry and twist.", 256);
      return data && typeof data === "object" && "surfaces" in data ? decodeScene(data) : expandBrief(data, place, index);
    }
    const concept = Concept.parse(await request(artModel, Concept,
      "Invent an imaginary independent institution or shop with a memorable short name. Invent one tangible impossible object it offers. Give the object a concrete 2-3 word product name and 7 words for purpose. Use an unexpected, harmonious print palette with highly contrasting paper and ink, saturated accent. Inspiration: " +
      pick(["deep sea machinery", "botanical illustration", "antique scientific instruments", "avant-garde fashion", "a toy workshop", "experimental ceramics", "brutalist architecture", "weather phenomena", "an alien fossil", "kinetic jewellery"]) +
      ". Design a " + pick(["fashion broadsheet", "technical manual", "luxury storefront", "music festival", "field guide", "architectural archive", "radio station"]) +
      ". Create columns by pairing letters. H masthead, T title, A art, C choices. Use each once. Spaces begin new rows. Preferred grid " + pick(["H TA C","HT A C","H AT C","T HA C","H AC T","HA TC","H T AC","HT CA"]) +
      ". Consider a " + pick(Page.shape.frame.options) + " frame and " + pick(Page.shape.backdrop.options) + " backdrop. Signature is a 3-word factual detail. Keep labels short.", 295));
    const direction = concept.name + " offers " + concept.object + ". " + concept.purpose + ". ";
    const [writer, geometry, motion] = await Promise.all([
      request(model, Copy, direction +
        "Write interactive fiction. Invite visitors to try this exact object in under ten words. Never rename it. Write two DIFFERENT button labels (left and right), each a verb and noun. Describe a different surprise after each choice in second person under 10 words. No links or code.", 215)
        .then(v => Copy.safeParse(v)).catch(() => undefined),
      request(artModel, Build, direction +
        "Invent a striking sculptural silhouette for this object. Each part: shape, profile (six radii bottom to top), size (xyz diameters), place (xyz center 555, Y up), tilt (xyz tens degrees), copies, axis, pigment. Main part centered single copy, two or three smaller contrasting attachments. Offset repeated parts from their axis. Consider " + pick(Part.shape.build.options) + " as the main volume, " + pick(Part.shape.build.options) + " for detail. Use negative space and asymmetric proportions.", 270)
        .then(unpack).catch(() => undefined),
      request(motionModel, Motion, direction + "Direct scroll entry and exit. Choose text movement and easing to suit this object.", 80)
        .then(v => Motion.parse(v)).catch(() => undefined),
    ]);
    if (signal.aborted) throw signal.reason;
    if (!writer?.success || !geometry) throw new Error("Incomplete creative brief.");
    const words = writer.data;
    const { page, layout } = concept;
    const site = expandBrief({ ...words, title: concept.object, palette: "tide", motif: "weave", finish: geometry.finish,
      form: "50" }, place, index);
    if (site.title.length < 3) site.title = concept.name;
    if (site.states.A.action === "First path") {
      site.states.A.action = "Activate it";
      site.states.A.alternate = "Leave it alone";
    }
    Object.assign(site, { brand: concept.name, paper: concept.paper, ink: concept.ink, accent: concept.accent,
      artLabel: concept.object, font: layout.type, layout: { ...layout, composition: "spread" }, page });
    if (site.sculpture) {
      site.sculpture.parts = geometry.parts;
      site.sculpture.twist = Number(geometry.twist);
    }
    if (motion) site.motion = motion;
    return Scene.parse(site);
  };
}
