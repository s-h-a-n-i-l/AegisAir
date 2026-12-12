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

test("scroll, interact with fictional sites and verify locally generated content", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const root = await mkdtemp(path.join(tmpdir(), "aegis-gallery-"));
  const url = process.env.TEST_OLLAMA;
  const model = "qwen3.5:2b";
  let sequence = 0;
  const layouts = [
    "panorama",
    "catalog",
    "poster",
    "console",
    "ticket",
    "journal",
    "desktop",
    "directory",
  ] as const;
  const controls = [
    "tabs",
    "keys",
    "switches",
    "map",
    "steps",
    "chat",
    "accordion",
    "dial",
    "poll",
    "shuffle",
  ] as const;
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
        : async () => ({
            layout: layouts[sequence++ % layouts.length]!,
            palette: "lagoon",
            type: "news",
            image: "eclipse",
            control: controls[(sequence - 1) % controls.length]!,
            ornament: "signal",
            brand: "Imaginary " + sequence,
            title: "Night shift",
            intro: "<script>alert(1)</script>",
            items: [
              { label: "Sunrise", result: "Open the sky" },
              { label: "Sunset", result: "Close the sky" },
            ],
          }),
    },
    { port: 0 },
  );
  try {
    const origin = "http://127.0.0.1:" + server.port;
    page.on("request", (req) => {
      if (!req.url().startsWith(origin + "/")) errors.push(req.url());
    });
    page.setDefaultTimeout(8000);
    await page.goto(origin);
    const live = page.locator('section[data-origin="live"]');
    await expect(live.first()).toBeAttached({ timeout: 60_000 });
    await expect(live.nth(1)).toBeAttached({ timeout: 55_000 });
    const first = live.first();
    await first.evaluate((e) => e.scrollIntoView());
    await page.screenshot({ path: testInfo.outputPath("desktop.png") });
    if (!url) {
      await expect(first.locator(".intro")).toHaveText("<script>alert(1)</script>");
      await first.locator(".option").last().click();
      await expect(first.locator("output")).toHaveText("Close the sky");
      for (let i = 1; i <= 54; i++) {
        const site = page.getByRole("region", { name: "Imaginary " + i, exact: true });
        await expect(site).toBeAttached();
        await site.evaluate((e) => e.scrollIntoView());
        if (i === 4) await site.locator(".art .option").last().click();
        if (i === 6) await site.locator(".option").last().click();
        if (i === 9) await site.locator(".option").last().click();
        if (i === 20) await site.locator(".scratch").click();
      }
      expect(await page.locator("section").count()).toBeLessThanOrEqual(50);
      expect(await page.locator("canvas[width='1000']").count()).toBeLessThan(20);
    }
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(2);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: testInfo.outputPath("mobile.png") });
    await page.locator("#menu").click();
    await page.locator("#motion").click();
    await expect(page.locator("body")).toHaveClass("still");
    await expect(page.locator("nav a")).toHaveAttribute("href", "/inspector");
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});
