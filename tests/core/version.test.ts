import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { packageVersion } from "../../src/core/version.js";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-version-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function writeManifest(folder: string, manifest: Record<string, unknown>): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "package.json"), JSON.stringify(manifest));
}

describe("packageVersion", () => {
  it("reads the version from aaplot's own package.json", async () => {
    const manifest = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as {
      version: string;
    };
    expect(packageVersion()).toBe(manifest.version);
    expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("finds package.json from the built entry and from a bundler chunk", async () => {
    // The layout of an installed copy: <prefix>/node_modules/aaplot/dist/...
    const installed = path.join(dir, "node_modules", "aaplot");
    await writeManifest(installed, { name: "aaplot", version: "9.8.7" });
    const entry = pathToFileURL(path.join(installed, "dist", "bin", "aaplot.js")).href;
    const chunk = pathToFileURL(path.join(installed, "dist", "chunk-ABC123.js")).href;
    expect(packageVersion(entry)).toBe("9.8.7");
    expect(packageVersion(chunk)).toBe("9.8.7");
  });

  it("skips a package.json that is not aaplot's", async () => {
    await writeManifest(dir, { name: "aaplot", version: "1.2.3" });
    await writeManifest(path.join(dir, "dist"), { name: "something-else", version: "0.0.1" });
    // A broken manifest on the way up is skipped too.
    await mkdir(path.join(dir, "dist", "bin"), { recursive: true });
    await writeFile(path.join(dir, "dist", "bin", "package.json"), "not json at all");
    const from = pathToFileURL(path.join(dir, "dist", "bin", "aaplot.js")).href;
    expect(packageVersion(from)).toBe("1.2.3");
  });

  it("returns null when no aaplot package.json is above the file", async () => {
    await writeManifest(dir, { name: "something-else", version: "0.0.1" });
    const from = pathToFileURL(path.join(dir, "dist", "bin", "aaplot.js")).href;
    expect(packageVersion(from)).toBeNull();
  });
});
