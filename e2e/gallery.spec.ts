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
  const methods = ["skin", "fold", "sweep", "revolve", "hull", "ribbon"] as const;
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
            brand: "Imaginary " + ++sequence,
            title: "Night shift",
            intro: "<script>alert(1)</script>",
            paper: "#fffeee",
            ink: "#111111",
            accent: "#6644cc",
            font: "sans",
            tree: {
              boxes: "RSP",
              brand: "11",
              title: "12",
              intro: "13",
              art: "2",
              story: "141",
              button: "142",
              widgets: [{ kind: "back", at: "143" }],
            },
            surfaces: [
              {
                method: methods[sequence % methods.length]!,
                points: "120 730 448 500 979 679",
                motion: "03745",
                color: "#6644cc",
                finish: "satin",
                axis: "y",
                copies: "2",
              },
            ],
            states: {
              A: { message: "Welcome", action: "Sunset", alternate: "Morning", next: "C", effect: "split" },
              B: { message: "Morning", action: "Reset", next: "A", effect: "twirl" },
              C: { message: "Close the sky", action: "Sunrise", next: "B", effect: "invert" },
            },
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
    await expect(live.first()).toBeAttached({ timeout: 90_000 });
    const first = live.first();
    await first.evaluate((e) => e.scrollIntoView());
    const canvas = first.locator("canvas");
    await canvas.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(canvas).toHaveAttribute("width", "768");
    // The observer allocates the canvas before Three.js draws its first frame.
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
      const pixels = el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) count++;
      return count;
    })).toBeGreaterThan(500);
    if (url && process.env.AEGISAIR_ART_MODEL && process.env.AEGISAIR_MOTION_MODEL) {
      await expect(first).toHaveAttribute("data-layout", "authored");
      await expect(first.locator(".band")).not.toHaveCount(0);
      for (const selector of [".brand", ".heading", ".decision", ".art"]) {
        const block = first.locator(selector);
        await expect(block).toHaveCount(1);
        const rect = await block.boundingBox();
        expect(rect!.width).toBeGreaterThan(100);
        expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
      }
      await expect(page.locator('section[data-origin="reserve"]')).toHaveCount(0);
    }
    await page.screenshot({ path: testInfo.outputPath("desktop.png") });
    await first.locator(".action").click();
    await expect(first).not.toHaveAttribute("data-state", "A");
    if (!url) {
      await expect(first.locator(".intro")).toHaveText("<script>alert(1)</script>");
      await expect(first.locator("output")).toHaveText("Close the sky");
      await first.locator(".back").click();
      await expect(first.locator("output")).toHaveText("Welcome");
      await first.locator(".alternate").click();
      await expect(first.locator("output")).toHaveText("Morning");
      await first.locator(".alternate").click();
      await expect(first.locator("output")).toHaveText("Welcome");
      for (let i = 1; i <= 54; i++) {
        const site = page.getByRole("region", { name: "Imaginary " + i, exact: true });
        await expect(site).toBeAttached();
        await site.evaluate((e) => e.scrollIntoView());
      }
      expect(await page.locator("section").count()).toBeLessThanOrEqual(50);
      expect(await page.locator("canvas[width='768']").count()).toBeLessThan(10);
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

test("all six compositions fit wide and narrow screens with long copy", async ({ page }) => {
  const root = await mkdtemp(path.join(tmpdir(), "aegis-layout-"));
  const server = await startDashboard({
    workspaceRoot: root, posture: "strict-airgap", profile: "laptop-lite",
    localModel: "local", oracleModel: null, stats: emptyStats(),
  }, { port: 0 });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("http://127.0.0.1:" + server.port);
    const first = page.locator("section").first();
    await first.locator("h2").evaluate(el => { el.textContent = "The extraordinary midnight observatory"; });
    for (const width of [390, 900, 1440]) {
      await page.setViewportSize({ width, height: 840 });
      const failures = await first.evaluate(el => {
        const failed = [];
        for (const layout of ["spread", "gallery", "poster", "index", "journal", "stage"]) {
          el.setAttribute("data-layout", layout);
          const parts = Array.from(el.querySelectorAll(".actions,.heading,.art,.intro,.brand"), node => node.getBoundingClientRect());
          if (parts.some((a, i) => a.width < 1 || a.left < -1 || a.right > innerWidth + 1 ||
            parts.slice(i+1).some(b => Math.min(a.right,b.right) - Math.max(a.left,b.left) > 1 &&
              Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > 1))) failed.push(layout);
        }
        return failed;
      });
      expect(failures, String(width)).toEqual([]);
    }
  } finally {
    await page.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});
