import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { demoModels } from "../../src/api/demo.js";
import { median, valueFloor } from "../../src/core/metrics.js";
import {
  modelsToPoints,
  quadrantStats,
  renderModelsQuadrant,
  renderQuadrant,
  renderQuadrantDetailed,
} from "../../src/render/plot.js";
import type { FreeModel } from "../../src/api/schemas.js";

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

const BRAILLE_FIXTURE = path.join(fixturesDir, "plot-quadrant-braille.txt");
const ASCII_FIXTURE = path.join(fixturesDir, "plot-quadrant-ascii.txt");

function golden(fixturePath: string, actual: string): void {
  if (process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(fixturePath, actual);
  }
  expect(actual).toBe(readFileSync(fixturePath, "utf8"));
}

function withTaskCost(model: FreeModel, cost: number | null): FreeModel {
  return {
    ...model,
    slug: `${model.slug}-cost-${cost}`,
    artificial_analysis_intelligence_index_cost: {
      ...model.artificial_analysis_intelligence_index_cost,
      cost_per_task: { total_cost: cost },
    },
  };
}

describe("renderModelsQuadrant", () => {
  it("matches the golden braille output for the demo dataset", () => {
    const { text } = renderModelsQuadrant(demoModels(), {
      width: 60,
      height: 24,
      top: 25,
      sortBy: "intelligence",
    });
    golden(BRAILLE_FIXTURE, text);
  });

  it("matches the golden ascii output for the demo dataset", () => {
    const { text } = renderModelsQuadrant(demoModels(), {
      width: 60,
      height: 24,
      top: 25,
      sortBy: "intelligence",
      ascii: true,
    });
    golden(ASCII_FIXTURE, text);
  });

  it("uses only ascii characters in ascii mode", () => {
    const { text } = renderModelsQuadrant(demoModels(), { ascii: true, top: 10, width: 40, height: 12 });
    expect(text).not.toMatch(/[\u2800-\u28ff]/);
    expect(text).toMatch(/[A-Z]/);
  });

  it("uses braille characters in braille mode", () => {
    const { text } = renderModelsQuadrant(demoModels(), { top: 10, width: 40, height: 12 });
    expect(text).toMatch(/[\u2800-\u28ff]/);
  });

  it("renders corner labels and a stats line", () => {
    const { text } = renderModelsQuadrant(demoModels(), { top: 10, width: 50, height: 14 });
    expect(text).toContain("cheap + smart");
    expect(text).toContain("pricey + smart");
    expect(text).toContain("cheap + weaker");
    expect(text).toContain("pricey + weaker");
    expect(text).toContain("median cost per task (USD):");
  });

  it("supports the speed y-axis", () => {
    const { text } = renderModelsQuadrant(demoModels(), { y: "speed", top: 10, width: 40, height: 12 });
    expect(text).toContain("speed (tok/s)");
    expect(text).toContain("cheap + fast");
  });

  it("supports the engineering y-axis", () => {
    const options = { y: "engineering", top: 10, width: 40, height: 12 } as const;
    const { text } = renderModelsQuadrant(demoModels(), options);
    expect(text).toContain("Engineering Index vs cost per task (USD)");
    expect(text).toContain("median Engineering Index: 59.5");
    expect(text).toContain("cheap + strong");
    expect(text).toContain("pricey + strong");
    // Both labels of a row fit side by side on the narrowest canvas (40 cells).
    const corners = modelsToPoints(demoModels(), options).cornerLabels;
    expect(corners).toEqual([
      "cheap + strong",
      "pricey + strong",
      "cheap + weaker",
      "pricey + weaker",
    ]);
    for (const label of corners) expect(label.length).toBeLessThanOrEqual(18);
  });

  it("plots cost per task on the X axis by default", () => {
    const { text } = renderModelsQuadrant(demoModels(), { top: 10, width: 40, height: 12 });
    expect(text).toContain("cost per task (USD)");
    expect(text).toMatch(/\$[0-9]/);
    expect(text).toBe(
      renderModelsQuadrant(demoModels(), { x: "task_cost", top: 10, width: 40, height: 12 }).text,
    );
  });

  it("labels sub-10-cent costs with two significant figures", () => {
    const cheapest = [...demoModels()]
      .sort(
        (a, b) =>
          (a.artificial_analysis_intelligence_index_cost.cost_per_task?.total_cost ?? 0) -
          (b.artificial_analysis_intelligence_index_cost.cost_per_task?.total_cost ?? 0),
      )
      .slice(0, 6);
    const { text } = renderModelsQuadrant(cheapest, { width: 60, height: 14 });
    expect(text).toContain("$0.062");
    expect(text).toContain("$0.072");
  });

  it("renders denser log-scale X tick labels", () => {
    const { text } = renderModelsQuadrant(demoModels(), {
      x: "task_cost",
      top: 25,
      width: 60,
      height: 14,
    });
    const dollarTicks = text.match(/\$[0-9]/g) ?? [];
    expect(dollarTicks.length).toBeGreaterThan(2);
  });

  it("scrolls the legend with offset and changes sort order", () => {
    const first = renderModelsQuadrant(demoModels(), {
      top: 25,
      width: 40,
      height: 12,
      legendOffset: 0,
      legendSort: "y",
    });
    const scrolled = renderModelsQuadrant(demoModels(), {
      top: 25,
      width: 40,
      height: 12,
      legendOffset: 5,
      legendSort: "model",
      legendSortAsc: true,
    });
    expect(first.text).not.toBe(scrolled.text);
    expect(scrolled.legend.offset).toBe(5);
    expect(scrolled.legend.sort).toBe("model");
    expect(scrolled.legend.sortAsc).toBe(true);
    expect(scrolled.text).toContain("↑5 · ↓10 more");
  });

  it("highlights outstanding models in the legend", () => {
    const { text } = renderModelsQuadrant(demoModels(), {
      top: 10,
      width: 40,
      height: 12,
      colorize: true,
    });
    expect(text).toContain("★");
    expect(text).toContain("outstanding");
  });

  it("colorizes markers by creator when enabled", () => {
    const { text } = renderModelsQuadrant(demoModels(), {
      top: 5,
      width: 40,
      height: 12,
      colorize: true,
    });
    expect(text).toMatch(/\x1b\[1;38;(5;|2;)/);
    expect(text).toContain("\x1b[0m");
  });
});

describe("modelsToPoints", () => {
  it("selects the top N by the requested sort and counts omitted models", () => {
    const models = demoModels();
    const info = modelsToPoints(models, { top: 25, sortBy: "intelligence" });
    expect(info.total).toBe(35);
    expect(info.plotted).toBe(25);
    // The free demo model has no cost per task, so it cannot be placed.
    expect(info.omitted).toBe(1);

    // No cost per task, and the API's $0.00 placeholder, both stay off the plot.
    const broken = [
      ...models,
      withTaskCost(models[0] as FreeModel, null),
      withTaskCost(models[0] as FreeModel, 0),
    ];
    const brokenInfo = modelsToPoints(broken, { top: 40, sortBy: "intelligence" });
    expect(brokenInfo.omitted).toBe(3);
    expect(brokenInfo.plotted).toBe(34);
  });

  it("puts models below the value floor after the valued ones when sorting by value", () => {
    const info = modelsToPoints(demoModels(), { top: 34 });
    const intelligence = info.points.map((point) => point.y);
    // 17 of the 34 demo models with a cost are at or above the median intelligence.
    expect(Math.min(...intelligence.slice(0, 17))).toBeGreaterThan(
      Math.max(...intelligence.slice(17)),
    );
    expect(info.points[0]?.label).toBe("kestrel-1");

    // A filtered subset ranks by the whole dataset's floor when it is passed in:
    // of these three only kestrel-1-max is in the dataset's upper half.
    const subset = demoModels().filter((model) =>
      ["kestrel-flash", "kestrel-1-max", "bramble-3b"].includes(model.slug),
    );
    const floor = valueFloor(demoModels());
    expect(modelsToPoints(subset, { valueFloor: floor }).points[0]?.label).toBe("kestrel-1-max");
    expect(modelsToPoints(subset).points[0]?.label).toBe("bramble-3b");
  });

  it("sorts by the value metric by default", () => {
    const info = modelsToPoints(demoModels(), { top: 5 });
    expect(info.points.length).toBe(5);
    const prices = info.points.map((point) => point.x);
    const maxPrice = Math.max(...prices);
    expect(maxPrice).toBeLessThan(2);
  });

  it("keeps point labels unique", () => {
    const info = modelsToPoints(demoModels(), { top: 25 });
    const labels = new Set(info.points.map((point) => point.label));
    expect(labels.size).toBe(25);
  });

  it("selects pinned models before auto-filling the remainder", () => {
    const models = demoModels();
    const pinned = modelsToPoints(models, {
      top: 5,
      sortBy: "intelligence",
      pinSlugs: ["kestrel-flash", "halcyon-s"],
      pinFill: true,
    });
    expect(pinned.points.map((point) => point.label).slice(0, 2)).toEqual([
      "kestrel-flash",
      "halcyon-s",
    ]);
    expect(pinned.plotted).toBe(5);
  });

  it("plots only pinned models when fill is disabled", () => {
    const models = demoModels();
    const pinnedOnly = modelsToPoints(models, {
      top: 25,
      pinSlugs: ["kestrel-flash", "halcyon-s"],
      pinFill: false,
    });
    expect(pinnedOnly.points.map((point) => point.label)).toEqual(["kestrel-flash", "halcyon-s"]);
  });

  it("carries creator names for plot coloring", () => {
    const info = modelsToPoints(demoModels(), { top: 3 });
    expect(info.points.every((point) => typeof point.creator === "string")).toBe(true);
  });
});

describe("renderQuadrant", () => {
  it("computes medians over the plotted points", () => {
    const points = demoModels()
      .map((model) => ({
        label: model.slug,
        x: model.pricing.price_1m_output_tokens ?? 0,
        y: model.evaluations.artificial_analysis_intelligence_index ?? 0,
      }))
      .slice(0, 10);
    const stats = quadrantStats(points, { logX: true });
    expect(stats.medianX).toBe(median(points.map((point) => point.x)));
    expect(stats.medianY).toBe(median(points.map((point) => point.y)));
  });

  it("places one marker per point", () => {
    const points = demoModels().slice(0, 12).map((model) => ({
      label: model.slug,
      x: model.pricing.price_1m_output_tokens ?? 0,
      y: model.evaluations.artificial_analysis_intelligence_index ?? 0,
    }));
    const result = renderQuadrantDetailed(points, { width: 50, height: 16 });
    expect(result.placed).toHaveLength(12);
    expect(result.plotted).toBe(12);
  });

  it("returns a placeholder when nothing is plottable", () => {
    expect(renderQuadrant([], {})).toBe("(no plottable points)");
  });
});
