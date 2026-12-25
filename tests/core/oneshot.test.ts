import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { demoModels } from "../../src/api/demo.js";
import type { ModelTableFilters } from "../../src/core/models-table.js";
import {
  formatCompareJson,
  formatCompareText,
  formatModelsJson,
  formatModelsText,
  formatPlotJson,
  formatPlotText,
  missingCompareSlugs,
  stripAnsi,
  suggestCompareSlugs,
  unknownSlugsMessage,
  type DatasetMeta,
  type PlotOutputOptions,
} from "../../src/core/oneshot.js";

const fixturesDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "oneshot",
);

function golden(name: string, actual: string): void {
  const fixturePath = path.join(fixturesDir, name);
  if (process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(fixturePath, actual);
  }
  expect(actual).toBe(readFileSync(fixturePath, "utf8"));
}

const initialFilters = { query: "", creator: null, minQuality: null, maxCost: null, cheap: false };
const META: DatasetMeta = { source: "demo", indexVersion: 5, updatedAt: null, stale: false };
const MODELS_OPTIONS = { filters: initialFilters, sort: "value", top: null } as const;
const PLOT_OPTIONS: PlotOutputOptions = {
  filters: initialFilters,
  y: "intelligence",
  x: "task_cost",
  sortBy: "intelligence",
  top: 25,
  ascii: false,
  color: false,
  width: 60,
  height: null,
};
const COMPARE_SLUGS = ["kestrel-1", "nimbus-omni", "halcyon-pro"];

describe("aaplot models", () => {
  it("matches the golden text table", () => {
    golden("models.txt", formatModelsText(demoModels(), META, MODELS_OPTIONS));
  });

  it("matches the golden JSON", () => {
    golden("models.json", formatModelsJson(demoModels(), META, MODELS_OPTIONS));
  });

  it("applies filters, sort and --top", () => {
    const parsed = JSON.parse(
      formatModelsJson(demoModels(), META, {
        filters: { ...initialFilters, creator: "kestrel", minQuality: 60 },
        sort: "intel",
        top: 2,
      }),
    ) as { count: number; models: Array<{ slug: string }> };
    expect(parsed.count).toBe(2);
    expect(parsed.models.map((model) => model.slug)).toEqual(["kestrel-1-max", "kestrel-orbit"]);
  });

  it("has v5 JSON keys: capability indexes and cost per task, no coding or agentic", () => {
    const parsed = JSON.parse(
      formatModelsJson(demoModels(), META, { ...MODELS_OPTIONS, sort: "intel", top: 1 }),
    ) as { index_version: number; models: Array<Record<string, unknown>> };
    expect(parsed.index_version).toBe(5);
    expect(parsed.models[0]).toMatchObject({
      slug: "lumen-forge-x2",
      intelligence_index: 77.9,
      engineering_index: 74.1,
      finance_and_accounting_index: 74.4,
      strategy_and_ops_index: 77.9,
      legal_index: 72.9,
      healthcare_and_medical_index: 73.4,
      economics_index: 76.9,
      cost_per_task: 11,
      index_run_cost: 9350,
    });
    expect(parsed.models[0]).not.toHaveProperty("coding_index");
    expect(parsed.models[0]).not.toHaveProperty("agentic_index");
  });

  it("ranks by value among the upper half by intelligence only", () => {
    const parsed = JSON.parse(formatModelsJson(demoModels(), META, MODELS_OPTIONS)) as {
      models: Array<{ slug: string; intelligence_index: number; value: number | null }>;
    };
    const valued = parsed.models.filter((model) => model.value !== null);
    const unvalued = parsed.models.filter((model) => model.value === null);
    expect(valued).toHaveLength(17);
    expect(unvalued).toHaveLength(18);
    const floor = Math.min(...valued.map((model) => model.intelligence_index));
    expect(Math.max(...unvalued.map((model) => model.intelligence_index))).toBeLessThan(floor);
    // Valued models come first, best value first.
    expect(parsed.models.slice(0, 17)).toEqual(valued);
    expect(valued.map((model) => model.value)).toEqual(
      [...valued.map((model) => model.value as number)].sort((a, b) => b - a),
    );
    expect(parsed.models[0]?.slug).toBe("kestrel-1");
  });

  it("keeps a model's value the same when filters hide the rest of the dataset", () => {
    const all = JSON.parse(formatModelsJson(demoModels(), META, MODELS_OPTIONS)) as {
      models: Array<{ slug: string; value: number | null }>;
    };
    const filtered = JSON.parse(
      formatModelsJson(demoModels(), META, {
        ...MODELS_OPTIONS,
        filters: { ...initialFilters, creator: "kestrel" },
      }),
    ) as { models: Array<{ slug: string; value: number | null }> };
    expect(filtered.models.length).toBeGreaterThan(0);
    for (const model of filtered.models) {
      expect(model.value).toBe(all.models.find((entry) => entry.slug === model.slug)?.value);
    }
  });

  it("filters --max-cost and --cheap on cost per task", () => {
    const costs = (filters: ModelTableFilters) =>
      (
        JSON.parse(
          formatModelsJson(demoModels(), META, { ...MODELS_OPTIONS, sort: "cost", filters }),
        ) as { models: Array<{ cost_per_task: number }> }
      ).models.map((model) => model.cost_per_task);
    const capped = costs({ ...initialFilters, maxCost: 0.1 });
    // The free model costs $0 per task, so it passes every cost filter.
    expect(capped).toEqual([0, 0.062, 0.072, 0.092]);
    // Median demo cost per task is $1.45 over the 34 priced models: 17 of them
    // sit at or below it, and so does the free one.
    const cheap = costs({ ...initialFilters, cheap: true });
    expect(cheap).toHaveLength(18);
    expect(Math.max(...cheap)).toBe(1.3);
  });

  it("prints sub-10-cent costs with two significant figures and never a zero value", () => {
    const text = formatModelsText(demoModels(), META, { ...MODELS_OPTIONS, sort: "cost" });
    expect(text).toContain("$0.062");
    expect(text).toContain("$0.072");
    expect(text).toContain("value = intelligence ÷ $/task, upper half by intelligence");
    const header = text.split("\n")[0] ?? "";
    expect(header).toMatch(/intel\s+eng\s+value\s+\$\/task\s+out\$\/1M/);
    const valueEnd = header.indexOf("value") + "value".length;
    for (const line of text.split("\n").slice(1, 35)) {
      const cell = line.slice(0, valueEnd).trim().split(/\s+/).at(-1);
      expect(cell).not.toBe("0");
    }
  });

  it("prints a free model's output price and cost per task as free, and no value", () => {
    const text = formatModelsText(demoModels(), META, {
      ...MODELS_OPTIONS,
      filters: { ...initialFilters, creator: "bramble" },
    });
    const row = text.split("\n").find((line) => line.includes("bramble-open")) ?? "";
    // intel, eng, value, $/task, out$/1M, tok/s
    expect(row).toMatch(/bramble-open +Bramble +24\.8 +17\.5 +— +free +free +140 /);
    expect(text).not.toMatch(/\$0 /);
    // JSON keeps the numbers: price and cost are 0. Intelligence ÷ $0 has no value.
    const parsed = JSON.parse(
      formatModelsJson(demoModels(), META, {
        ...MODELS_OPTIONS,
        filters: { ...initialFilters, creator: "bramble" },
      }),
    ) as { models: Array<Record<string, unknown>> };
    expect(parsed.models.find((model) => model.slug === "bramble-open")).toMatchObject({
      price_1m_input_tokens: 0,
      price_1m_output_tokens: 0,
      cost_per_task: 0,
      index_run_cost: 0,
      value: null,
    });
  });

  it("says so when nothing matches", () => {
    const text = formatModelsText(demoModels(), META, {
      ...MODELS_OPTIONS,
      filters: { ...initialFilters, creator: "nobody" },
    });
    expect(text).toMatch(/^no models match the filters\n/);
    expect(text).toContain("Data: Artificial Analysis");
  });

  it("reports live data freshness in the footer", () => {
    const text = formatModelsText(
      demoModels(),
      { source: "cache", indexVersion: 5, updatedAt: "2026-11-27T10:00:00.000Z", stale: true },
      { ...MODELS_OPTIONS, top: 1 },
    );
    expect(text).toContain("updated 2026-11-27T10:00:00.000Z · stale cache");
  });
});

describe("aaplot plot", () => {
  it("matches the golden braille chart", () => {
    golden("plot.txt", formatPlotText(demoModels(), META, PLOT_OPTIONS));
  });

  it("matches the golden ascii chart", () => {
    golden("plot-ascii.txt", formatPlotText(demoModels(), META, { ...PLOT_OPTIONS, ascii: true }));
  });

  it("matches the golden JSON", () => {
    golden("plot.json", formatPlotJson(demoModels(), META, PLOT_OPTIONS));
  });

  it("prints plotted/total in the stats line, the same counts as the JSON", () => {
    const cases: PlotOutputOptions[] = [
      PLOT_OPTIONS,
      { ...PLOT_OPTIONS, top: 10 },
      { ...PLOT_OPTIONS, filters: { ...initialFilters, creator: "kestrel" } },
      // The free model has no place on a log price axis: 34 of 35 are plotted.
      { ...PLOT_OPTIONS, x: "output_price", top: 40 },
    ];
    const counts = cases.map((options) => {
      const parsed = JSON.parse(formatPlotJson(demoModels(), META, options)) as {
        total: number;
        plotted: number;
        omitted: number;
        points: unknown[];
      };
      expect(parsed.points).toHaveLength(parsed.plotted);
      expect(formatPlotText(demoModels(), META, options)).toContain(
        `n=${parsed.plotted}/${parsed.total}  median`,
      );
      return [parsed.plotted, parsed.total, parsed.omitted];
    });
    expect(counts).toEqual([
      [25, 35, 1],
      [10, 35, 1],
      [6, 6, 0],
      [34, 35, 1],
    ]);
  });

  it("emits no ANSI escapes unless color is on", () => {
    const plain = formatPlotText(demoModels(), META, PLOT_OPTIONS);
    expect(plain).not.toContain("\u001b[");
    const colored = formatPlotText(demoModels(), META, { ...PLOT_OPTIONS, color: true });
    expect(colored).toContain("\u001b[");
    expect(stripAnsi(colored).split("\n").length).toBe(plain.split("\n").length);
  });

  it("fits the whole legend by default", () => {
    expect(formatPlotText(demoModels(), META, PLOT_OPTIONS)).not.toContain("more");
  });

  it("prints every plotted point's legend row when --height is shorter than the legend", () => {
    const options = { ...PLOT_OPTIONS, ascii: true, top: 14, height: 4, width: 44 };
    const text = formatPlotText(demoModels(), META, options);
    const parsed = JSON.parse(formatPlotJson(demoModels(), META, options)) as {
      points: Array<{ slug: string }>;
    };
    expect(parsed.points).toHaveLength(14);
    expect(text).not.toContain("more");
    const lines = text.split("\n");
    const top = lines.findIndex((line) => line.includes("┌"));
    const stats = lines.findIndex((line) => line.startsWith("n=14/35"));
    const legendCol = (lines[top] ?? "").indexOf(" # model");
    // One row per point, in the legend's column, between the header and the stats line.
    const legend = lines.slice(top + 1, stats).map((line) => line.slice(legendCol));
    expect(legend.filter((row) => /^[★ ][A-N] /.test(row))).toHaveLength(14);
    for (const point of parsed.points) {
      expect(legend.some((row) => row.slice(3).startsWith(`${point.slug} `)), point.slug).toBe(true);
    }
    // The canvas keeps its four rows: the legend runs on beside and below the frame.
    const bottom = lines.findIndex((line, index) => index > top && /^\s+[└┴]/.test(line));
    expect(bottom - top - 1).toBe(4);
    expect(lines[bottom]?.slice(legendCol)).toMatch(/^[★ ]E /);
  });

  it("honours axes and --top in JSON", () => {
    const parsed = JSON.parse(
      formatPlotJson(demoModels(), META, {
        ...PLOT_OPTIONS,
        y: "speed",
        x: "output_price",
        top: 4,
      }),
    ) as {
      plotted: number;
      y_label: string;
      x_label: string;
      median_x: number;
      median_y: number;
      points: Array<{ x: number; y: number; quadrant: string; quadrant_id: string }>;
    };
    expect(parsed.plotted).toBe(4);
    expect(parsed.y_label).toBe("speed (tok/s)");
    expect(parsed.x_label).toBe("$/1M output tokens");
    for (const point of parsed.points) {
      expect(point.quadrant).toMatch(/^(cheap|pricey) \+ (fast|slow)$/);
      const side = `${point.x <= parsed.median_x ? "cheap" : "pricey"}_${point.y >= parsed.median_y ? "high" : "low"}`;
      expect(point.quadrant_id).toBe(side);
    }
  });

  it("does not round costs in the plot medians or the compare metrics", () => {
    const tiny = demoModels().map((model) =>
      model.slug === "kestrel-1"
        ? {
            ...model,
            pricing: {
              ...model.pricing,
              price_1m_input_tokens: 0.00004,
              price_1m_output_tokens: 0.00516,
            },
          }
        : model,
    );
    const plot = JSON.parse(
      formatPlotJson(
        tiny.filter((model) => model.slug === "kestrel-1"),
        META,
        { ...PLOT_OPTIONS, x: "output_price" },
      ),
    ) as { median_x: number; points: Array<{ slug: string; x: number }> };
    expect(plot.points).toMatchObject([{ slug: "kestrel-1", x: 0.00516 }]);
    expect(plot.median_x).toBe(0.00516);

    const compare = JSON.parse(formatCompareJson(tiny, META, ["kestrel-1"])) as {
      metrics: Array<{ id: string; values: Record<string, number> }>;
    };
    const valueOf = (id: string) =>
      compare.metrics.find((metric) => metric.id === id)?.values["kestrel-1"];
    expect(valueOf("input_price")).toBe(0.00004);
    expect(valueOf("output_price")).toBe(0.00516);
  });

  it("keeps quadrant_id stable when the Y axis relabels quadrants", () => {
    for (const y of Y_AXES) {
      const parsed = JSON.parse(formatPlotJson(demoModels(), META, { ...PLOT_OPTIONS, y })) as {
        points: Array<{ quadrant_id: string }>;
      };
      for (const point of parsed.points) {
        expect(["cheap_high", "pricey_high", "cheap_low", "pricey_low"]).toContain(
          point.quadrant_id,
        );
      }
    }
  });
});

const Y_AXES = ["intelligence", "engineering", "speed"] as const;
const X_AXES = ["task_cost", "output_price"] as const;
const SWEEP_TOPS = [3, 5, 10, 25];
const SWEEP_HEIGHTS = [null, 6, 8, 12, 16, 20];
const SWEEP_WIDTH = 60;
const LEGEND_GAP_WIDTH = 4;

/** Checks a piped (colourless) plot: no escape remnants, every marker drawn, layout intact. */
function checkPipedPlot(text: string, height: number | null): void {
  expect(text).not.toContain("\u001b");
  expect(text).not.toMatch(/\[[0-9;]*m/);

  const lines = text.split("\n");
  const top = lines.findIndex((line) => line.includes("┌"));
  const bottom = lines.findIndex((line, index) => index > top && /^\s+[└┴]/.test(line));
  expect(top).toBeGreaterThan(-1);
  const start = lines[top]!.indexOf("┌");
  expect(lines[top]!.slice(start)).toMatch(
    // Corners included, the border is as wide as the canvas; "#" heads the marker column.
    new RegExp(`^┌─{${SWEEP_WIDTH - 2}}┐( {${LEGEND_GAP_WIDTH + 1}}# |$)`),
  );
  // An x tick on the first or last column does not replace the corner.
  expect(lines[bottom]!.slice(0, start).trim()).toBe("");
  expect(lines[bottom]!.slice(start, start + SWEEP_WIDTH)).toMatch(/^└[─┴]*┘$/);

  const rows = lines.slice(top + 1, bottom);
  if (height !== null) expect(rows).toHaveLength(height);
  const plotted = Number(/^n=(\d+)\//m.exec(text)?.[1]);
  const canvasLetters: string[] = [];
  const legendLetters: string[] = [];
  const legendCol = start + SWEEP_WIDTH + LEGEND_GAP_WIDTH;
  for (const row of rows) {
    const canvas = row.slice(start, start + SWEEP_WIDTH);
    expect(canvas).not.toContain("★");
    canvasLetters.push(...(canvas.match(/[A-Z]/g) ?? []));
  }
  // The legend runs beside the canvas and, when it is longer, on past the
  // frame down to the stats line.
  const stats = lines.findIndex((line) => line.startsWith("n="));
  for (const row of lines.slice(top + 1, stats)) {
    const rest = row.slice(start + SWEEP_WIDTH);
    if (rest.trim() === "") continue;
    // The legend starts in the same column on every row: nothing shifted it.
    expect(rest.slice(0, LEGEND_GAP_WIDTH)).toBe(" ".repeat(LEGEND_GAP_WIDTH));
    const entry = /^[★ ]([A-Z]) /.exec(row.slice(legendCol));
    expect(entry, row).not.toBeNull();
    legendLetters.push(entry![1]!);
  }
  expect(new Set(canvasLetters).size).toBe(canvasLetters.length);
  expect(canvasLetters).toHaveLength(plotted);
  // Every plotted point has its legend row: nothing is paged away.
  expect([...legendLetters].sort()).toEqual([...canvasLetters].sort());
}

describe("aaplot plot piped output", () => {
  for (const ascii of [false, true]) {
    for (const y of Y_AXES) {
      for (const x of X_AXES) {
        it(`stays intact for ${ascii ? "ascii" : "braille"} ${y} vs ${x} across --top/--height`, () => {
          for (const top of SWEEP_TOPS) {
            for (const height of SWEEP_HEIGHTS) {
              const text = formatPlotText(demoModels(), META, {
                ...PLOT_OPTIONS,
                ascii,
                y,
                x,
                top,
                height,
                width: SWEEP_WIDTH,
              });
              checkPipedPlot(text, height);
            }
          }
        });
      }
    }
  }
});

describe("aaplot compare", () => {
  it("matches the golden text table", () => {
    golden("compare.txt", formatCompareText(demoModels(), META, COMPARE_SLUGS));
  });

  it("matches the golden JSON", () => {
    golden("compare.json", formatCompareJson(demoModels(), META, COMPARE_SLUGS));
  });

  it("lists unknown slugs once", () => {
    expect(missingCompareSlugs(demoModels(), ["kestrel-1", "nope", "nope", "gone"])).toEqual([
      "nope",
      "gone",
    ]);
  });

  it("suggests up to three close slugs: prefix, then substring, then name", () => {
    const models = demoModels();
    // Prefix matches: shortest slug first, then the smartest model.
    expect(suggestCompareSlugs(models, "kestrel-1-m")).toEqual(["kestrel-1-max", "kestrel-1-mid"]);
    expect(suggestCompareSlugs(models, "nimbus")).toEqual([
      "nimbus-omni",
      "nimbus-flow",
      "nimbus-echo",
    ]);
    // Slugs that only contain the text: same order, shortest first.
    expect(suggestCompareSlugs(models, "mini")).toEqual(["quarry-mini", "nimbus-mini-3"]);
    // A slug that starts with the text ranks before a shorter one that only contains it.
    expect(suggestCompareSlugs(models, "lumen-s")).toEqual(["lumen-sprint"]);
    expect(suggestCompareSlugs(models, "b")).toEqual(["bramble-3b", "bramble-xl", "bramble-72b"]);
    // "Halcyon Turbo" has the slug halcyon-t: found by name.
    expect(suggestCompareSlugs(models, "turbo")).toEqual(["halcyon-t"]);
    expect(suggestCompareSlugs(models, "Halcyon-Turbo")).toEqual(["halcyon-t"]);
    expect(suggestCompareSlugs(models, "nope")).toEqual([]);
    expect(suggestCompareSlugs(models, "")).toEqual([]);
    expect(suggestCompareSlugs(models, "e", 2)).toHaveLength(2);
  });

  it("puts each unknown slug's suggestions next to it", () => {
    expect(unknownSlugsMessage(demoModels(), ["nimbus-o", "nope"])).toBe(
      "unknown model slugs: nimbus-o (did you mean nimbus-omni?), nope — list slugs with `aaplot models`",
    );
    expect(unknownSlugsMessage(demoModels(), ["turbo"])).toBe(
      "unknown model slug: turbo (did you mean halcyon-t?) — list slugs with `aaplot models`",
    );
  });

  it("uses v5 metric ids in JSON", () => {
    const parsed = JSON.parse(formatCompareJson(demoModels(), META, COMPARE_SLUGS)) as {
      metrics: Array<{ id: string; label: string; values: Record<string, number | null> }>;
    };
    expect(parsed.metrics.map((metric) => metric.id)).toEqual([
      "intel",
      "engineering",
      "finance",
      "legal",
      "healthcare",
      "strategy",
      "economics",
      "speed",
      "ttft",
      "value",
      "task_cost",
      "input_price",
      "output_price",
      "release",
    ]);
  });
});
