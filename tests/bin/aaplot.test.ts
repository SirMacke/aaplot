import { spawn, type ChildProcessByStdio } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { build } from "tsup";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The entry file runs on import, so these tests build it and run it as a real
// process. The build goes under node_modules, where the bin finds its
// dependencies, because `npm test` runs before `npm run build` in CI.
const root = fileURLToPath(new URL("../../", import.meta.url));
const outDir = path.join(root, "node_modules", ".cache", "aaplot-bin-test");
const bin = path.join(outDir, "bin", "aaplot.js");

beforeAll(async () => {
  await build({ outDir, silent: true, sourcemap: false });
}, 60_000);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

function start(args: string[]): ChildProcessByStdio<null, Readable, Readable> {
  return spawn(process.execPath, [bin, ...args], { stdio: ["ignore", "pipe", "pipe"] });
}

async function finish(
  child: ChildProcessByStdio<null, Readable, Readable>,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  return { code, stdout, stderr };
}

describe("aaplot bin", () => {
  it("prints one-shot output to a pipe", async () => {
    const { code, stdout, stderr } = await finish(start(["models", "--demo", "--json"]));
    expect(stderr).toBe("");
    expect(JSON.parse(stdout)).toMatchObject({ source: "demo" });
    expect(code).toBe(0);
  }, 30_000);

  it("exits quietly when the reader closes the pipe", async () => {
    const child = start(["models", "--demo", "--json"]);
    // Closed long before the child has started up and writes.
    child.stdout.destroy();
    const { code, stderr } = await finish(child);
    expect(stderr).toBe("");
    expect(code).toBe(0);
  }, 30_000);

  it("refuses to start the TUI without a terminal", async () => {
    const { code, stdout, stderr } = await finish(start(["--demo"]));
    expect(stdout).toBe("");
    expect(stderr).toBe(
      "aaplot: the TUI needs a terminal; in scripts use aaplot models, plot or compare\n",
    );
    expect(code).toBe(2);
  }, 30_000);
});
