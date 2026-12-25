import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { render } from "ink-testing-library";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConfigPaths } from "../../src/core/config.js";
import { PLOT_PINS_FILE, PLOT_PRESETS_FILE } from "../../src/core/plot-pins.js";
import App from "../../src/ui/app.js";
import {
  loadPlotPresets,
  loadSavedPlotPins,
  persistPlotPins,
  savePlotPreset,
} from "../../src/ui/pin-persistence.js";
import { getState, resetState, setState } from "../../src/ui/store.js";

// tests/setup.ts points this at the OS temp dir. isolation.test.ts uses the same
// place, so these tests get their own.
vi.mock("env-paths", async () => {
  const os = await import("node:os");
  const { join } = await import("node:path");
  const root = join(os.tmpdir(), `aaplot-test-pins-${process.pid}`);
  return { default: () => ({ config: root, cache: root, data: root }) };
});

const dir = getConfigPaths().config;
const pinsFile = path.join(dir, PLOT_PINS_FILE);
const presetsFile = path.join(dir, PLOT_PRESETS_FILE);
const PINS = JSON.stringify({ slugs: ["real-a", "real-b"], savedAt: "2026-01-01T00:00:00.000Z" });
const PRESETS = JSON.stringify({ mine: { slugs: ["real-a"] } });

beforeEach(async () => {
  await mkdir(dir, { recursive: true });
  await writeFile(pinsFile, PINS);
  await writeFile(presetsFile, PRESETS);
});

afterEach(async () => {
  resetState();
  await rm(dir, { recursive: true, force: true });
});

describe("pins and presets in demo mode", () => {
  it("neither loads nor changes the user's files", async () => {
    setState({ demo: true });
    await loadSavedPlotPins();
    expect(getState().plotPins).toEqual([]);

    setState({ plotPins: ["kestrel-1"] });
    await persistPlotPins();
    await savePlotPreset("demo");

    // Saved presets still work until the demo is closed.
    expect(await loadPlotPresets()).toEqual({
      demo: { slugs: ["kestrel-1"], y: "intelligence", x: "task_cost" },
    });
    expect(await readFile(pinsFile, "utf8")).toBe(PINS);
    expect(await readFile(presetsFile, "utf8")).toBe(PRESETS);
  });

  it("leaves the user's pins alone when pins are set and cleared in the app", async () => {
    const app = render(React.createElement(App, { demo: true, widthOverride: 140 }));
    try {
      await vi.waitFor(() => expect(app.lastFrame()).toContain("35/35"), { timeout: 5000 });
      expect(getState().plotPins).toEqual([]);
      app.stdin.write("p");
      await vi.waitFor(() => expect(getState().plotPins).toHaveLength(1));
      app.stdin.write("C");
      await vi.waitFor(() => expect(getState().plotPins).toEqual([]));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(await readFile(pinsFile, "utf8")).toBe(PINS);
    } finally {
      app.unmount();
    }
  });
});

describe("pins outside demo mode", () => {
  it("shows a failed save instead of rejecting", async () => {
    // A directory in the file's place makes the save fail on every platform.
    await rm(pinsFile);
    await mkdir(path.join(pinsFile, "taken"), { recursive: true });
    await rm(presetsFile);
    await mkdir(path.join(presetsFile, "taken"), { recursive: true });

    await persistPlotPins();
    expect(getState().error).toMatch(/^could not save: /);
    setState({ error: null });
    await savePlotPreset("mine");
    expect(getState().error).toMatch(/^could not save: /);
  });

  it("keeps the last of several quick changes", async () => {
    const writes: Promise<void>[] = [];
    for (let count = 1; count <= 20; count++) {
      setState({ plotPins: Array.from({ length: count }, (_, index) => `m-${index}`) });
      writes.push(persistPlotPins());
    }
    await Promise.all(writes);
    const saved = JSON.parse(await readFile(pinsFile, "utf8")) as { slugs: string[] };
    expect(saved.slugs).toHaveLength(20);
    expect((await readdir(dir)).sort()).toEqual([PLOT_PINS_FILE, PLOT_PRESETS_FILE]);
  });
});
