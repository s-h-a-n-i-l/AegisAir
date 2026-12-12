import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startDashboard } from "../dist/dashboard/server.js";
import { localScenes } from "../dist/dashboard/scenes.js";
import { createLoopbackTransport } from "../dist/transport/http.js";
import { emptyStats } from "../dist/agent/events.js";

test.use({
  channel: process.env.CHROME_CHANNEL || undefined,
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
});

test("scroll through local studies, inspect telemetry and pause motion", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const root = await mkdtemp(path.join(tmpdir(), "aegis-gallery-"));
  const url = process.env.TEST_OLLAMA;
  const model = "qwen3.5:2b";
  const forms = ["rotor", "vault", "relay", "lattice", "helix", "prism"] as const;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const server = await startDashboard(
    {
      workspaceRoot: root,
      posture: "strict-airgap",
      profile: "laptop-lite",
      localModel: model,
      oracleModel: null,
      stats: emptyStats(),
      generateScene: url
        ? localScenes(url, model, createLoopbackTransport(url))
        : async (index) => ({
            form: forms[index % 6]!,
            detail: (["satellites", "calipers", "ribbons", "bare"] as const)[index % 4]!,
            motion: (["pendulum", "spin", "pulse", "precession"] as const)[index % 4]!,
            finish: "cobalt",
            title: "Air Lock",
            count: 14,
            twist: 45,
            caption: "A rotating seal protects a silent core.",
          }),
    },
    { port: 0 },
  );
  try {
    const origin = "http://127.0.0.1:" + server.port;
    page.on("request", (req) => {
      if (!req.url().startsWith(origin + "/")) errors.push(req.url());
    });
    await page.goto(origin);
    await expect(page.locator("#source")).toHaveText("Generated locally", { timeout: 50_000 });
    await expect(page.locator("#world")).toBeVisible();
    await expect(page.locator("#posture")).toHaveText("strict-airgap");
    await page.screenshot({ path: testInfo.outputPath("desktop.png") });
    await page.mouse.wheel(0, 150);
    await expect(page.locator("#number")).toHaveText("0002");
    await expect(page.locator("#source")).toHaveText("Generated locally", { timeout: 50_000 });
    await page.locator("#pause").click();
    for (let i = 3; i <= 7; i++) {
      await page.keyboard.press("ArrowDown");
      await expect(page.locator("#number")).toHaveText(String(i).padStart(4, "0"));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press("Home");
    await expect(page.locator("#number")).toHaveText("0001");
    await page.screenshot({ path: testInfo.outputPath("mobile.png") });
    await page.locator("#inspect").click();
    await expect(page.frameLocator("iframe").locator("#posture")).toContainText(/strict/i);
    await page.locator("#close").click();
    await expect(page.locator("dialog")).not.toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});
