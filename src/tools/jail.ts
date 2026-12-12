import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

export class PathEscapeError extends Error {
  constructor() {
    super("Path escapes the workspace.");
    this.name = "PathEscapeError";
  }
}

export class DeniedPathError extends Error {
  constructor() {
    super("Path is private.");
    this.name = "DeniedPathError";
  }
}

export class EditMismatchError extends Error {
  constructor() {
    super("Edit did not match exactly once.");
    this.name = "EditMismatchError";
  }
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** Tool inputs refer to existing, non-linked workspace objects. */
export class WorkspaceJail {
  private constructor(readonly root: string) {}

  static async open(root: string): Promise<WorkspaceJail> {
    const resolved = await realpath(root);
    const info = await lstat(resolved);
    if (!info.isDirectory()) throw new PathEscapeError();
    return new WorkspaceJail(resolved);
  }

  async resolve(candidate: string): Promise<string> {
    if (candidate.includes("\0")) throw new PathEscapeError();
    const joined = path.resolve(this.root, candidate);
    if (!isInside(this.root, joined)) throw new PathEscapeError();
    let current = this.root;
    for (const part of path.relative(this.root, joined).split(path.sep)) {
      current = path.join(current, part);
      const info = await lstat(current);
      if (!info.isDirectory() && !(info.isFile() && info.nlink === 1)) throw new PathEscapeError();
    }
    const real = await realpath(current);
    if (!isInside(this.root, real)) throw new PathEscapeError();
    return real;
  }
}

export async function openWorkspace(root: string): Promise<WorkspaceJail> {
  return WorkspaceJail.open(root);
}
