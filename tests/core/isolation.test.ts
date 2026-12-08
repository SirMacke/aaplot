import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getConfigPaths } from "../../src/core/config.js";
import { PLOT_PINS_FILE } from "../../src/core/plot-pins.js";
import { loadSavedPlotPins, persistPlotPins } from "../../src/ui/pin-persistence.js";
import { getState, resetState, setState } from "../../src/ui/store.js";

const testRoot = path.join(os.tmpdir(), "aaplot-test-user-dirs");

afterEach(async () => {
  resetState();
  await rm(testRoot, { recursive: true, force: true });
});

describe("test isolation", () => {
  it("resolves the default config and cache dirs under the OS temp dir", async () => {
    const paths = getConfigPaths();
    for (const dir of [paths.config, paths.cache, paths.data]) {
      expect(path.relative(testRoot, dir).startsWith("..")).toBe(false);
    }
    // The real env-paths answer is the user's profile: never the same place.
    const real = await vi.importActual<typeof import("env-paths")>("env-paths");
    const realPaths = real.default("aaplot");
    expect(paths.config).not.toBe(realPaths.config);
    expect(paths.cache).not.toBe(realPaths.cache);
  });

  it("keeps plot pins saved through the default store inside the test dir", async () => {
    setState({ plotPins: ["kestrel-1", "halcyon-s"] });
    await persistPlotPins();
    const saved = JSON.parse(
      await readFile(path.join(getConfigPaths().config, PLOT_PINS_FILE), "utf8"),
    ) as { slugs: string[] };
    expect(saved.slugs).toEqual(["kestrel-1", "halcyon-s"]);

    setState({ plotPins: [] });
    await loadSavedPlotPins();
    expect(getState().plotPins).toEqual(["kestrel-1", "halcyon-s"]);
  });
});
