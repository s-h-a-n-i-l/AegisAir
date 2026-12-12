import { z } from "zod";
import type { HttpTransport } from "../transport/http.js";

const Scene = z.strictObject({
  form: z.enum(["rotor", "vault", "relay", "lattice", "helix", "prism"]),
  finish: z.enum(["cobalt", "ember", "jade", "plum", "gold", "graphite"]),
  motion: z.enum(["spin", "pendulum", "precession", "pulse"]),
  detail: z.enum(["satellites", "ribbons", "calipers", "bare"]),
  title: z.string().trim().min(2).max(32),
  caption: z.string().trim().min(4).max(145),
  count: z.int().min(5).max(23),
  twist: z.int().min(0).max(90),
});
export type SceneSpec = z.infer<typeof Scene>;
export type SceneGenerator = (index: number, signal: AbortSignal) => Promise<SceneSpec>;

const themes = [
  "isolation",
  "selective disclosure",
  "consent",
  "local memory",
  "verification",
  "one-way flow",
  "trust",
  "redaction",
  "human review",
  "encryption",
  "privacy",
  "audit trails",
];

// Only an integer crosses from the browser. This channel has no agent history,
// workspace, tools, oracle, or model-authored JavaScript.
export function localScenes(url: string, model: string, transport: HttpTransport): SceneGenerator {
  return async (index, signal) => {
    const response = await transport({
      url: new URL("/api/chat", url).toString(),
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      timeoutMs: 45_000,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: z.toJSONSchema(Scene),
        options: { temperature: 0.95, num_predict: 180, seed: index % 2147483647 },
        messages: [
          {
            role: "user",
            content:
              "Choose parameters for an abstract kinetic sculpture inspired by the privacy principle of " +
              themes[index % themes.length] +
              ". Give it a two-word title. Caption: write a complete 8-word maxim about the privacy principle itself. Never describe the artwork or its appearance. " +
              "Choose 5 to 23 parts and 0 to 90 degrees of twist. Vary your design. Study " +
              index +
              ".",
          },
        ],
      }),
    });
    if (response.status !== 200) throw new Error("Local generation unavailable.");
    return Scene.parse(JSON.parse(JSON.parse(response.body).message.content));
  };
}
