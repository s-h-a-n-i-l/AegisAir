import { mkdir, readFile, unlink, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dispatchTool, openWorkspace } from "../src/tools/registry.js";
import type { ShellRunner } from "../src/tools/shell.js";
import { tempDir } from "./helpers.js";

const signal = new AbortController().signal;

async function workspace() {
  const root = await tempDir("aegis-tools-");
  const jail = await openWorkspace(root);
  const ctx = {
    jail,
    available: new Set(["list_files", "read_file", "edit_file", "run_shell", "read_csv_summary"]),
    timeoutMs: 1000,
    signal,
    isolationAvailable: false,
  };
  return { root, ctx };
}

describe("workspace jail", () => {
  it("rejects parent traversal and a junction that leaves the workspace", async () => {
    const { root, ctx } = await workspace();
    await writeFile(path.join(root, "inside.txt"), "inside\n", "utf8");
    const outside = await tempDir("aegis-outside-");
    await writeFile(path.join(outside, "secret.txt"), "outside\n", "utf8");
    const link = path.join(root, "link");
    await symlink(outside, link, "junction");

    const parent = await dispatchTool(
      { id: "p", name: "read_file", input: { path: "../secret.txt" } },
      ctx,
    );
    expect(parent.ok).toBe(false);
    if (!parent.ok) expect(parent.code).toBe("denied");

    const escaped = await dispatchTool(
      { id: "j", name: "read_file", input: { path: "link/secret.txt" } },
      ctx,
    );
    expect(escaped.ok).toBe(false);
    if (!escaped.ok) expect(escaped.code).toBe("denied");

    const listed = await dispatchTool({ id: "l", name: "list_files", input: { path: "." } }, ctx);
    expect(listed.ok).toBe(true);
    if (listed.ok && listed.result.name === "list_files") {
      expect(listed.result.output.paths).toContain("inside.txt");
      expect(listed.result.output.paths.join("\n")).not.toContain("secret.txt");
    }
    await unlink(link);
  });

  it("leaves a file unchanged unless the old text matches once", async () => {
    const { root, ctx } = await workspace();
    const file = path.join(root, "note.txt");
    const original = "alpha\nalpha\n";
    await writeFile(file, original, "utf8");

    const many = await dispatchTool(
      { id: "m", name: "edit_file", input: { path: "note.txt", oldText: "alpha", newText: "beta" } },
      ctx,
    );
    expect(many.ok).toBe(false);
    if (!many.ok) expect(many.code).toBe("execution_failed");
    expect(await readFile(file, "utf8")).toBe(original);

    const none = await dispatchTool(
      { id: "n", name: "edit_file", input: { path: "note.txt", oldText: "missing", newText: "beta" } },
      ctx,
    );
    expect(none.ok).toBe(false);
    expect(await readFile(file, "utf8")).toBe(original);

    const once = await dispatchTool(
      { id: "o", name: "edit_file", input: { path: "note.txt", oldText: "alpha\nalpha\n", newText: "beta\n" } },
      ctx,
    );
    expect(once.ok).toBe(true);
    expect(await readFile(file, "utf8")).toBe("beta\n");
  });

  it("hides gitignored paths and sensitive files", async () => {
    const { root, ctx } = await workspace();
    await writeFile(path.join(root, ".gitignore"), "secret.txt\nbuild/\n", "utf8");
    await writeFile(path.join(root, "visible.txt"), "visible\n", "utf8");
    await writeFile(path.join(root, "secret.txt"), "hidden\n", "utf8");
    await writeFile(path.join(root, ".env"), "TOKEN=1\n", "utf8");
    await mkdir(path.join(root, "build"));
    await writeFile(path.join(root, "build", "hidden.txt"), "hidden\n", "utf8");

    const listed = await dispatchTool({ id: "l", name: "list_files", input: { path: "." } }, ctx);
    expect(listed.ok).toBe(true);
    if (listed.ok && listed.result.name === "list_files") {
      const paths = listed.result.output.paths;
      expect(paths).toContain("visible.txt");
      expect(paths).not.toContain("secret.txt");
      expect(paths).not.toContain(".env");
      expect(paths.some((item) => item.includes("hidden.txt"))).toBe(false);
    }

    const env = await dispatchTool({ id: "e", name: "read_file", input: { path: ".env" } }, ctx);
    expect(env.ok).toBe(false);
    if (!env.ok) expect(env.code).toBe("denied");
  });

  it("summarizes quoted CSV rows and missing cells", async () => {
    const { root, ctx } = await workspace();
    await writeFile(
      path.join(root, "people.csv"),
      "name,note\n\"Ada, Jr.\",\"hello \"\"world\"\"\"\n,missing\n",
      "utf8",
    );
    const result = await dispatchTool(
      { id: "c", name: "read_csv_summary", input: { path: "people.csv" } },
      ctx,
    );
    expect(result).toEqual({
      ok: true,
      result: {
        id: "c",
        name: "read_csv_summary",
        output: {
          rowCount: 2,
          columns: [
            { name: "name", missingCount: 1 },
            { name: "note", missingCount: 0 },
          ],
        },
      },
    });
  });

  it("denies a shell without isolation and times out a hanging runner", async () => {
    const { ctx } = await workspace();
    const denied = await dispatchTool(
      { id: "s", name: "run_shell", input: { command: "echo hi" } },
      ctx,
    );
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.message).toContain("isolation");

    const hanging: ShellRunner = () => new Promise(() => undefined);
    const timed = await dispatchTool(
      { id: "t", name: "run_shell", input: { command: "echo hi", timeoutMs: 30 } },
      { ...ctx, shellRunner: hanging, timeoutMs: 30 },
    );
    expect(timed.ok).toBe(false);
    if (!timed.ok) expect(timed.code).toBe("timeout");
  });

  it("does not run a mutating command or a command that names a secret file", async () => {
    const { ctx } = await workspace();
    let calls = 0;
    const runner: ShellRunner = async () => {
      calls += 1;
      return { exitCode: 0, stdout: "", stderr: "" };
    };
    const mutating = await dispatchTool(
      { id: "m", name: "run_shell", input: { command: "rm build" } },
      { ...ctx, shellRunner: runner, isolationAvailable: true },
    );
    expect(mutating.ok).toBe(false);
    if (!mutating.ok) expect(mutating.code).toBe("denied");

    const secret = await dispatchTool(
      { id: "e", name: "run_shell", input: { command: "type .env" } },
      { ...ctx, shellRunner: runner, isolationAvailable: true },
    );
    expect(secret.ok).toBe(false);
    if (!secret.ok) expect(secret.code).toBe("denied");
    expect(calls).toBe(0);
  });
});

describe("reviewed file creation", () => {
  it("requires approval when configured, preserves existing files and protects private paths", async () => {
    const { root, ctx } = await workspace();
    ctx.available.add("create_file");
    const create = (path: string, content: string, approve = true) => dispatchTool({
      id: "create", name: "create_file", input: { path, content },
    }, { ...ctx, approveAction: async () => approve });
    expect(await create("hello.ts", "declined", false)).toMatchObject({ ok: false, code: "denied" });
    expect(await create("hello.ts", "approved")).toMatchObject({ ok: true });
    expect(await create("hello.ts", "overwrite")).toMatchObject({ ok: false });
    expect(await readFile(path.join(root, "hello.ts"), "utf8")).toBe("approved");
    for (const file of [".env", ".airgap-deny", "../outside.ts", ".git/config"]) {
      expect((await create(file, "private")).ok).toBe(false);
    }
  });
});
