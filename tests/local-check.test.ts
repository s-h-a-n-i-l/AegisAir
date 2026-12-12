import { expect, it } from "vitest";
import { requireLocalModel } from "../src/providers/local-check.js";

it("checks model metadata and rejects remote aliases before prompting", async () => {
  const check = (data: object) => requireLocalModel("http://127.0.0.1:11434", "alias", async call => {
    expect(call.url).toMatch(/\/api\/show$/);
    expect(JSON.parse(call.body!)).toEqual({ model: "alias" });
    return { status: 200, body: JSON.stringify(data) };
  }, 1000);
  await expect(check({ details: {} })).resolves.toBeUndefined();
  await expect(check({ details: {}, remote_host: "https://example.org" })).rejects.toThrow("Cloud");
  await expect(check({ details: {}, remote_model: "remote" })).rejects.toThrow("Cloud");
  await expect(check({})).rejects.toThrow("Cannot confirm");
});
