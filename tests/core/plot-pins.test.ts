import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_PLOT_PINS,
  PlotPinStore,
  normalizePlotPins,
  togglePlotPin,
} from "../../src/core/plot-pins.js";
import { demoModels } from "../../src/api/demo.js";
import { renderModelsQuadrant } from "../../src/render/plot.js";

describe("plot pin helpers", () => {
  it("toggles slugs and enforces the pin limit", () => {
    expect(togglePlotPin(["a"], "b")).toEqual(["a", "b"]);
    expect(togglePlotPin(["a", "b"], "a")).toEqual(["b"]);
    const many = Array.from({ length: MAX_PLOT_PINS }, (_, index) => `m-${index}`);
    expect(togglePlotPin(many, "new")).toHaveLength(MAX_PLOT_PINS);
  });

  it("deduplicates pins while preserving order", () => {
    expect(normalizePlotPins(["a", "b", "a", "c"])).toEqual(["a", "b", "c"]);
  });
});

describe("PlotPinStore", () => {
  it("persists pins and presets in the config directory", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-pins-"));
    try {
      const store = new PlotPinStore(dir);
      await store.writePins({
        slugs: ["kestrel-flash", "halcyon-s"],
        yField: "engineering",
        savedAt: "2026-08-21T00:00:00.000Z",
      });
      const pins = await store.readPins();
      expect(pins?.slugs).toEqual(["kestrel-flash", "halcyon-s"]);
      expect(pins?.yField).toBe("engineering");

      await store.writePresets({
        frontier: { slugs: ["kestrel-flash"], y: "intelligence" },
      });
      const presets = await store.readPresets();
      expect(presets.frontier?.slugs).toEqual(["kestrel-flash"]);

      const rawPins = await readFile(path.join(dir, "plot-pins.json"), "utf8");
      expect(rawPins).toContain("kestrel-flash");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("maps axes saved by 0.0.3 to their v5 successors and drops unknown ones", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-pins-"));
    try {
      await writeFile(
        path.join(dir, "plot-presets.json"),
        JSON.stringify({
          coders: { slugs: ["kestrel-flash"], y: "coding", x: "index_run_cost" },
          agents: { slugs: ["halcyon-s"], y: "agentic", x: "output_price" },
          current: { slugs: ["nimbus-omni"], y: "engineering", x: "task_cost" },
          junk: { slugs: ["quarry-mini"], y: "vibes", x: 7 },
          broken: { y: "speed" },
        }),
      );
      await writeFile(
        path.join(dir, "plot-pins.json"),
        JSON.stringify({
          slugs: ["kestrel-flash"],
          yField: "agentic",
          xField: "index_run_cost",
          savedAt: "2026-08-21T00:00:00.000Z",
        }),
      );
      const store = new PlotPinStore(dir);

      expect(await store.readPresets()).toEqual({
        coders: { slugs: ["kestrel-flash"], y: "engineering", x: "task_cost" },
        agents: { slugs: ["halcyon-s"], y: "intelligence", x: "output_price" },
        current: { slugs: ["nimbus-omni"], y: "engineering", x: "task_cost" },
        junk: { slugs: ["quarry-mini"] },
      });
      expect(await store.readPins()).toEqual({
        slugs: ["kestrel-flash"],
        yField: "intelligence",
        xField: "task_cost",
        savedAt: "2026-08-21T00:00:00.000Z",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("renders every preset axis it returns", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-pins-"));
    try {
      await writeFile(
        path.join(dir, "plot-presets.json"),
        JSON.stringify({
          a: { slugs: ["kestrel-flash", "halcyon-s"], y: "coding", x: "index_run_cost" },
          b: { slugs: ["kestrel-flash", "halcyon-s"], y: "agentic" },
          c: { slugs: ["kestrel-flash", "halcyon-s"], y: "nope", x: "nope" },
        }),
      );
      const presets = await new PlotPinStore(dir).readPresets();
      expect(Object.keys(presets)).toEqual(["a", "b", "c"]);
      for (const preset of Object.values(presets)) {
        const { text } = renderModelsQuadrant(demoModels(), {
          pinSlugs: preset.slugs,
          pinFill: false,
          ...(preset.y !== undefined ? { y: preset.y } : {}),
          ...(preset.x !== undefined ? { x: preset.x } : {}),
        });
        expect(text).toContain("n=2/35");
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
