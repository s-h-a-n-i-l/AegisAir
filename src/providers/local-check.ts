import type { HttpTransport } from "../transport/http.js";

/** Check the actual model, including aliases, before sending any user content. */
export async function requireLocalModel(
  url: string, model: string, transport: HttpTransport, timeoutMs: number,
): Promise<void> {
  const response = await transport({
    url: new URL("/api/show", url).toString(),
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model }),
    signal: AbortSignal.timeout(timeoutMs),
    timeoutMs,
  });
  if (response.status !== 200) throw new Error("Local model unavailable. Run pnpm setup:local with the selected profile.");
  const info = JSON.parse(response.body);
  if (!info || typeof info !== "object" || !info.details || info.remote_model || info.remote_host ||
      /(?:^|[-:])cloud(?:$|:)/i.test(model)) {
    throw new Error("Cannot confirm a local Ollama model. Cloud routes are disabled.");
  }
}
