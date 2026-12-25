import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writePrivateFile } from "../../src/core/atomic-write.js";

const posix = process.platform !== "win32";
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-atomic-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("writePrivateFile", () => {
  it("creates missing directories, replaces the file and leaves no temp file", async () => {
    const file = path.join(dir, "config", "config.json");
    await writePrivateFile(file, "one");
    await writePrivateFile(file, "two");
    expect(await readFile(file, "utf8")).toBe("two");
    expect(await readdir(path.dirname(file))).toEqual(["config.json"]);
  });

  it("keeps the target and removes the temp file when the write cannot finish", async () => {
    // A directory in the target's place makes the rename fail on every platform.
    const target = path.join(dir, "taken");
    await mkdir(target);
    await writeFile(path.join(target, "inside"), "kept");
    await expect(writePrivateFile(target, "new")).rejects.toThrow();
    expect(await readdir(dir)).toEqual(["taken"]);
    expect(await readFile(path.join(target, "inside"), "utf8")).toBe("kept");
  });

  it.skipIf(!posix)("makes the file private even when an older one was not", async () => {
    const file = path.join(dir, "config.json");
    await writeFile(file, "old");
    await chmod(file, 0o644);
    await writePrivateFile(file, "new");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it.skipIf(!posix)("writes through a symlink instead of replacing it", async () => {
    const real = path.join(dir, "dotfiles.json");
    const link = path.join(dir, "config.json");
    await writeFile(real, "old");
    await symlink(real, link);
    await writePrivateFile(link, "new");
    expect(await readFile(real, "utf8")).toBe("new");
  });

  it.skipIf(!posix)("creates the file a dangling symlink points to", async () => {
    const link = path.join(dir, "config.json");
    await symlink("dotfiles.json", link);
    await writePrivateFile(link, "new");
    expect(await readFile(path.join(dir, "dotfiles.json"), "utf8")).toBe("new");
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
  });

  // Root may write anywhere, so there the folder refuses nothing.
  it.skipIf(!posix || process.getuid?.() === 0)("writes in place in a read-only folder", async () => {
    const file = path.join(dir, "config.json");
    await writeFile(file, "old and longer");
    await chmod(dir, 0o500);
    try {
      await writePrivateFile(file, "new");
      expect(await readFile(file, "utf8")).toBe("new");
      expect(await readdir(dir)).toEqual(["config.json"]);
    } finally {
      await chmod(dir, 0o700);
    }
  });
});
