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
    const { text } = renderModelsQuadrant(demoModels(), { top: 10, width: 60, height: 14 });
    expect(text).toContain("cheap + smart");
    expect(text).toContain("pricey + smart");
    expect(text).toContain("cheap + weaker");
    expect(text).toContain("pricey + weaker");
    expect(text).toContain("median cost per task (USD):");
  });

  it("counts the models it was given as the total in the stats line", () => {
    const models = demoModels();
    const top = renderModelsQuadrant(models, { top: 25, sortBy: "intelligence" });
    expect(top.text).toContain("n=25/35  median");
    const pinned = renderModelsQuadrant(models, {
      pinSlugs: ["kestrel-1", "halcyon-s"],
      pinFill: false,
    });
    expect(pinned.text).toContain("n=2/35  median");
  });

  it("supports the speed y-axis", () => {
    const { text } = renderModelsQuadrant(demoModels(), { y: "speed", top: 10, width: 40, height: 12 });
    expect(text).toContain("speed (tok/s)");
    expect(text).toContain("cheap + fast");
  });

  it("supports the engineering y-axis", () => {
    const options = { y: "engineering", top: 10, width: 60, height: 12 } as const;
    const { text } = renderModelsQuadrant(demoModels(), options);
    expect(text).toContain("Engineering Index vs cost per task (USD)");
    expect(text).toContain("median Engineering Index: 59.5");
    expect(text).toContain("cheap + strong");
    expect(text).toContain("pricey + strong");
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

  it("pages the legend by default and prints all of it with fullLegend", () => {
    const options = { top: 25, width: 40, height: 12, ascii: true, ansi: false };
    const paged = renderModelsQuadrant(demoModels(), options).text;
    expect(paged).toContain("… ↓15 more");
    const full = renderModelsQuadrant(demoModels(), { ...options, fullLegend: true }).text;
    expect(full).not.toContain("more");
    const lines = full.split("\n");
    const legendCol = (lines.find((line) => line.includes("┌")) ?? "").indexOf(" # model");
    const rows = lines.filter((line) => /^[★ ][A-Y] /.test(line.slice(legendCol)));
    expect(rows).toHaveLength(25);
    // The canvas is the same; only the legend grows.
    expect(canvasRows(full, 40, 12)).toEqual(canvasRows(paged, 40, 12));
    expect(lines.at(-1)).toMatch(/^n=25\/35 /);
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
    // The free demo model costs $0 per task, which has no place on a log axis.
    expect(info.omitted).toBe(1);

    // No cost per task, and a $0.00 cost on a model that charges for tokens,
    // both stay off the plot.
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

  it("prints n=plotted/total, with total defaulting to the points given", () => {
    const points = [
      { label: "a", x: 1, y: 10 },
      { label: "b", x: 2, y: 20 },
      { label: "c", x: 4, y: 30 },
    ];
    expect(renderQuadrant(points)).toContain("n=3/3  median");
    expect(renderQuadrant(points, { total: 12 })).toContain("n=3/12  median");
    // A point that cannot be placed (x of 0 on a log axis) is not counted as plotted.
    expect(renderQuadrant([...points, { label: "d", x: 0, y: 5 }])).toContain("n=3/4  median");
  });

  it("returns a placeholder when nothing is plottable", () => {
    expect(renderQuadrant([], {})).toBe("(no plottable points)");
  });
});

/** The canvas of a rendered plot: one string of `width` cells per row. */
function canvasRows(text: string, width: number, height: number): string[] {
  const lines = text.split("\n");
  const top = lines.findIndex((line) => line.includes("┌"));
  // Rows have no side borders: cell 0 sits under the top border's corner.
  const start = (lines[top] ?? "").indexOf("┌");
  return lines
    .slice(top + 1, top + 1 + height)
    .map((line) => line.slice(start, start + width).padEnd(width));
}

function isMedianLineCell(char: string): boolean {
  if (char === "|" || char === "+") return true;
  const dots = char.charCodeAt(0) - 0x2800;
  if (dots < 0 || dots > 0xff) return false;
  return (dots & 0x47) === 0x47 || (dots & 0xb8) === 0xb8;
}

/** Column of the vertical median line: the one most rows draw it in. */
function medianColumn(rows: string[], width: number): number {
  let best = 0;
  let bestCount = -1;
  for (let col = 0; col < width; col++) {
    const count = rows.slice(1, -1).filter((row) => isMedianLineCell(row[col] ?? " ")).length;
    if (count > bestCount) {
      best = col;
      bestCount = count;
    }
  }
  return best;
}

interface CornerLabelProblems {
  /** Labels found in the two rows, so a sweep cannot pass by drawing none. */
  labels: number;
  nearMarker: string[];
  wrongSide: string[];
  hiddenMedian: string[];
}

/** Checks the top and bottom canvas rows of one render against the corner-label rules. */
function cornerLabelProblems(
  points: Parameters<typeof renderQuadrantDetailed>[0],
  options: NonNullable<Parameters<typeof renderQuadrantDetailed>[1]> & {
    width: number;
    height: number;
    cornerLabels: readonly [string, string, string, string];
  },
  tag: string,
): CornerLabelProblems {
  const problems: CornerLabelProblems = {
    labels: 0,
    nearMarker: [],
    wrongSide: [],
    hiddenMedian: [],
  };
  const result = renderQuadrantDetailed(points, { ...options, ansi: false });
  const rows = canvasRows(result.text, options.width, options.height);
  const medianCol = medianColumn(rows, options.width);
  const [tl, tr, bl, br] = options.cornerLabels;
  for (const [rowIndex, left, right] of [
    [0, tl, tr],
    [options.height - 1, bl, br],
  ] as const) {
    const row = rows[rowIndex] ?? "";
    const markerCols = new Set(
      result.placed.filter((marker) => marker.row === rowIndex).map((marker) => marker.col),
    );
    const where = `${tag} row ${rowIndex}: "${row}"`;
    if (!isMedianLineCell(row[medianCol] ?? " ") && !markerCols.has(medianCol)) {
      problems.hiddenMedian.push(where);
    }
    for (const [label, side] of [
      [left, "left"],
      [right, "right"],
    ] as const) {
      const at = row.indexOf(label);
      if (at < 0) continue;
      const end = at + label.length;
      problems.labels++;
      // A label may end right at the median line, never on or past it.
      const onItsSide = side === "left" ? end <= medianCol : at > medianCol;
      if (!onItsSide) problems.wrongSide.push(where);
      for (let col = at - 1; col <= end; col++) {
        if (markerCols.has(col)) {
          problems.nearMarker.push(where);
          break;
        }
      }
    }
  }
  return problems;
}

describe("corner labels", () => {
  it("stay a cell clear of markers, on their side of the median line, and never hide it", () => {
    const models = demoModels();
    const all: CornerLabelProblems = {
      labels: 0,
      nearMarker: [],
      wrongSide: [],
      hiddenMedian: [],
    };
    let renders = 0;
    for (const y of ["intelligence", "engineering", "speed"] as const) {
      for (const x of ["task_cost", "output_price"] as const) {
        for (const top of [5, 10, 25, 35]) {
          const info = modelsToPoints(models, { y, x, top, sortBy: "intelligence" });
          for (const ascii of [true, false]) {
            for (const height of [8, 12, 16, 24]) {
              for (let width = 40; width <= 72; width++) {
                const found = cornerLabelProblems(
                  info.points,
                  { width, height, ascii, cornerLabels: info.cornerLabels },
                  `${y}/${x} top ${top} ${ascii ? "ascii" : "braille"} ${width}x${height}`,
                );
                all.labels += found.labels;
                all.nearMarker.push(...found.nearMarker);
                all.wrongSide.push(...found.wrongSide);
                all.hiddenMedian.push(...found.hiddenMedian);
                renders++;
              }
            }
          }
        }
      }
    }
    expect(renders).toBe(3 * 2 * 4 * 2 * 4 * 33);
    // About 95% of the four labels per render find a free span.
    expect(all.labels).toBeGreaterThan(20_000);
    expect(all.nearMarker).toEqual([]);
    expect(all.wrongSide).toEqual([]);
    expect(all.hiddenMedian).toEqual([]);
  });

  it("slides a label away from a marker and leaves a blank cell between them", () => {
    const info = modelsToPoints(demoModels(), { y: "engineering", top: 10 });
    const rows = canvasRows(
      renderQuadrant(info.points, {
        width: 40,
        height: 12,
        ascii: true,
        ansi: false,
        cornerLabels: info.cornerLabels,
      }),
      40,
      12,
    );
    // Marker B sits where the unslid label would run; it used to read "Bcheap + weaker".
    expect(rows[11]).toMatch(/^ +B cheap \+ weaker +\| +$/);
  });

  it("lets a label end right at the median line", () => {
    const info = modelsToPoints(demoModels(), { top: 5, sortBy: "intelligence" });
    const rows = canvasRows(
      renderQuadrant(info.points, {
        width: 40,
        height: 8,
        ascii: true,
        ansi: false,
        cornerLabels: info.cornerLabels,
      }),
      40,
      8,
    );
    // The line is data, but not a word to run into: only markers need the blank cell.
    expect(rows[0]).toBe("  cheap + smart|       pricey + smart A ");
    // Marker E takes column 1; slid past it, "cheap + weaker" would cross the line.
    expect(rows[7]).toBe(" E             |       pricey + weaker  ");
  });

  it("leaves a label out when its quadrant is too narrow for it", () => {
    const info = modelsToPoints(demoModels(), { y: "engineering", top: 10 });
    const text = renderQuadrant(info.points, {
      width: 40,
      height: 12,
      ascii: true,
      ansi: false,
      cornerLabels: info.cornerLabels,
    });
    const rows = canvasRows(text, 40, 12);
    // Eleven cells right of the median line: "pricey + strong" would have to cover the line.
    expect(text).toContain("cheap + strong");
    expect(text).not.toContain("pricey + strong");
    expect(text).not.toContain("pricey + weaker");
    expect(rows[0]).toMatch(/^ {2}cheap \+ strong +\| +J +$/);
  });

  it("leaves the labels out of a row the horizontal median line runs through", () => {
    // Five of six points share the top (or bottom) y, so the median is that y
    // and the line falls in the first (or last) canvas row.
    const spread = [0.1, 0.3, 1, 3, 10];
    const top = [
      ...spread.map((x, index) => ({ label: `top-${index}`, x, y: 10 })),
      { label: "low", x: 1, y: 1 },
    ];
    const bottom = [
      ...spread.map((x, index) => ({ label: `bottom-${index}`, x, y: 10 })),
      { label: "high", x: 1, y: 90 },
    ];
    const labels = ["upper left", "upper right", "lower left", "lower right"] as const;
    for (const ascii of [true, false]) {
      for (const [points, lineRow, labelRow, gone, kept] of [
        [top, 0, 7, ["upper left", "upper right"], ["lower left", "lower right"]],
        [bottom, 7, 0, ["lower left", "lower right"], ["upper left", "upper right"]],
      ] as const) {
        const text = renderQuadrant([...points], {
          width: 60,
          height: 8,
          ascii,
          ansi: false,
          cornerLabels: labels,
        });
        const rows = canvasRows(text, 60, 8);
        const tag = `${ascii ? "ascii" : "braille"} line in row ${lineRow}`;
        // The line's row holds the line and markers, nothing else.
        expect(rows[lineRow], tag).toMatch(ascii ? /^[-+A-Z]+$/ : /^[⠁-⣿A-Z]+$/);
        for (const label of gone) expect(text, tag).not.toContain(label);
        for (const label of kept) expect(rows[labelRow], tag).toContain(label);
      }
    }
  });

  it("writes a label whole or not at all, however long the labels are", () => {
    // The pre-v5 labels were up to 21 characters: at 40-44 cells the right
    // one started inside the left one and overwrote its tail.
    const labels = [
      "cheap + strong coder",
      "pricey + strong coder",
      "cheap + weaker coder",
      "pricey + weaker coder",
    ] as const;
    const info = modelsToPoints(demoModels(), { top: 10, sortBy: "intelligence" });
    for (let width = 40; width <= 44; width++) {
      const rows = canvasRows(
        renderQuadrant(info.points, {
          width,
          height: 12,
          ascii: true,
          ansi: false,
          cornerLabels: labels,
        }),
        width,
        12,
      );
      for (const [row, left, right] of [
        [rows[0] ?? "", labels[0], labels[1]],
        [rows[11] ?? "", labels[2], labels[3]],
      ] as const) {
        const rest = row.replace(left, "").replace(right, "");
        expect(rest, `width ${width}: "${row}"`).not.toMatch(/cheap|pricey|coder/);
      }
    }
  });
});

describe("markers", () => {
  it("gives every point a one-cell marker, also past the 61 unique ones", () => {
    const points = Array.from({ length: 70 }, (_unused, index) => ({
      label: `model-${index + 1}`,
      x: 0.1 * 1.1 ** index,
      y: 20 + ((index * 37) % 60),
    }));
    const width = 60;
    const height = 72;
    const result = renderQuadrantDetailed(points, { width, height, ascii: true, ansi: false });
    expect(result.placed).toHaveLength(70);
    for (const marker of result.placed) expect(marker.letter).toHaveLength(1);
    // A-Z, a-z and 1-9 are unique; the points after them share one marker.
    const letters = result.placed.map((marker) => marker.letter);
    expect(new Set(letters.slice(0, 61)).size).toBe(61);
    expect(letters[60]).toBe("9");
    expect(new Set(letters.slice(61))).toEqual(new Set(["*"]));

    // No row is wider than the canvas, so the legend starts in the same column
    // on every row: gap, star or blank, the one-cell marker, a space, the label.
    const lines = result.text.split("\n");
    const top = lines.findIndex((line) => line.includes("┌"));
    const start = (lines[top] ?? "").indexOf("┌");
    const legendRows = lines
      .slice(top + 1, top + 1 + height)
      .map((line) => line.slice(start + width))
      .filter((legend) => legend !== "");
    expect(legendRows).toHaveLength(70);
    for (const legend of legendRows) expect(legend).toMatch(/^ {4}[★ ]\S model-\d+ /);
  });
});

describe("crowded points", () => {
  /** Plot and legend agree when every listed marker is on the canvas, in its cell. */
  function expectEveryMarkerDrawn(
    result: ReturnType<typeof renderQuadrantDetailed>,
    width: number,
    height: number,
  ): void {
    const rows = canvasRows(result.text, width, height);
    for (const marker of result.placed) {
      expect(rows[marker.row]?.[marker.col], marker.point.label).toBe(marker.letter);
    }
  }

  it("draws a point with no free cell nearby as a shared marker on its own cell", () => {
    // Eleven points on one spot: nine fill the cell and its eight neighbours.
    const cluster = Array.from({ length: 11 }, (_unused, index) => ({
      label: `c-${index + 1}`,
      x: 1,
      y: 50,
    }));
    const points = [{ label: "low", x: 0.1, y: 10 }, ...cluster, { label: "high", x: 10, y: 90 }];
    const result = renderQuadrantDetailed(points, {
      width: 40,
      height: 20,
      ascii: true,
      ansi: false,
    });
    expectEveryMarkerDrawn(result, 40, 20);
    // The tenth and eleventh land on the cluster's own cell, which c-1 holds:
    // the cell turns into "*" and all three are listed under it.
    const shared = result.placed.filter((marker) => marker.letter === "*");
    expect(shared.map((marker) => marker.point.label)).toEqual(["c-1", "c-10", "c-11"]);
    expect(new Set(shared.map((marker) => `${marker.row}:${marker.col}`)).size).toBe(1);
    for (const label of ["c-1", "c-10", "c-11"]) {
      expect(result.text).toContain(` * ${label} `);
    }
    expect(result.plotted).toBe(13);
    expect(result.text).toContain("n=13/13  median");
  });

  it("keeps plot, legend and counts in step on a canvas too small for its points", () => {
    const info = modelsToPoints(demoModels(), {
      top: 35,
      x: "output_price",
      sortBy: "intelligence",
    });
    expect(info.plotted).toBe(34);
    const result = renderQuadrantDetailed(info.points, {
      width: 12,
      height: 3,
      ascii: true,
      ansi: false,
      total: info.total,
    });
    expect(result.placed).toHaveLength(info.plotted);
    expectEveryMarkerDrawn(result, 12, 3);
    expect(result.placed.some((marker) => marker.letter === "*")).toBe(true);
    expect(result.text).toContain("n=34/35  median");
  });
});

describe("frame and legend header", () => {
  const width = 50;
  const height = 12;
  const { text } = renderModelsQuadrant(demoModels(), {
    top: 10,
    sortBy: "intelligence",
    width,
    height,
    ascii: true,
    ansi: false,
  });
  const lines = text.split("\n");
  const top = lines.find((line) => line.includes("┌")) ?? "";
  const bottom = lines.find((line) => line.includes("└")) ?? "";
  const start = top.indexOf("┌");

  it("draws the top border as wide as the canvas and the bottom border", () => {
    expect(top.indexOf("┐") - start + 1).toBe(width);
    expect(bottom.indexOf("└")).toBe(start);
    expect(bottom.indexOf("┘")).toBe(top.indexOf("┐"));
    for (const row of canvasRows(text, width, height)) expect(row).toHaveLength(width);
  });

  it("keeps the bottom corners when an x tick lands on the first or last column", () => {
    const frameOf = (x: "task_cost" | "output_price", topN: number, plotWidth: number) => {
      const rendered = renderModelsQuadrant(demoModels(), {
        x,
        top: topN,
        sortBy: "intelligence",
        width: plotWidth,
        height: 6,
        ascii: true,
        ansi: false,
      }).text.split("\n");
      const border = rendered.findIndex((line) => /^\s+[└┴]/.test(line));
      const at = (rendered.find((line) => line.includes("┌")) ?? "").indexOf("┌");
      return {
        border: (rendered[border] ?? "").slice(at, at + plotWidth),
        labels: (rendered[border + 1] ?? "").slice(at),
      };
    };
    // Here the $5 tick is on column 0: its label starts under the corner.
    const onCorner = frameOf("output_price", 10, 40);
    expect(onCorner.labels).toMatch(/^\$5 /);
    expect(onCorner.border).toMatch(/^└[─┴]*┘$/);
    for (const x of ["task_cost", "output_price"] as const) {
      for (const topN of [5, 10, 25, 35]) {
        for (let plotWidth = 20; plotWidth <= 72; plotWidth += 2) {
          expect(frameOf(x, topN, plotWidth).border, `${x} top ${topN} width ${plotWidth}`).toMatch(
            /^└[─┴]*┘$/,
          );
        }
      }
    }
  });

  it("lines the legend header up with the legend columns", () => {
    const header = top.slice(start + width);
    const row = (lines[lines.indexOf(top) + 1] ?? "").slice(start + width);
    // Four blanks, then: star or blank, marker, blank, model, x, y.
    expect(row).toMatch(/^ {4}★A lumen-forge-x2 +\$11 +77\.9$/);
    expect(header.indexOf("#")).toBe(row.indexOf("A"));
    expect(header.indexOf("model")).toBe(row.indexOf("lumen-forge-x2"));
    expect(header.indexOf("x") + 1).toBe(row.indexOf("$11") + 3);
    // The sort arrow is part of the right-aligned header text.
    expect(header.endsWith("y↓")).toBe(true);
    expect(header).toHaveLength(row.length);
  });
});

describe("x ticks on a narrow range", () => {
  const width = 60;
  const stripAnsi = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

  const render = (xs: number[]): string =>
    stripAnsi(
      renderQuadrant(
        xs.map((x, index) => ({ label: `m${index}`, x, y: 10 + index })),
        { width, height: 8 },
      ),
    );

  /** The labels on the line under the bottom border. */
  function tickLabelLine(text: string): string[] {
    const lines = text.split("\n");
    const borderIndex = lines.findIndex((line) => /^\s+└/.test(line));
    return (lines[borderIndex + 1] ?? "").match(/\$[0-9.]+/g) ?? [];
  }

  const xTickLabels = (xs: number[]): string[] => tickLabelLine(render(xs));

  /** Each x tick as the column of its `┴` and the label printed under it. */
  function xTicks(xs: number[]): Array<{ col: number; value: number }> {
    const lines = render(xs).split("\n");
    const borderIndex = lines.findIndex((line) => /^\s+└/.test(line));
    const at = (lines[borderIndex] ?? "").indexOf("└");
    const border = (lines[borderIndex] ?? "").slice(at, at + width);
    const cols = [...border].flatMap((char, col) => (char === "┴" ? [col] : []));
    const labels = xTickLabels(xs);
    expect(labels).toHaveLength(cols.length);
    return cols.map((col, index) => ({ col, value: Number((labels[index] ?? "").slice(1)) }));
  }

  /** Where `value` really is on the log axis, in cells. */
  function trueCol(value: number, xs: number[]): number {
    const logs = xs.map((x) => Math.log10(x));
    const pad = (Math.max(...logs) - Math.min(...logs)) * 0.04;
    const low = Math.min(...logs) - pad;
    const high = Math.max(...logs) + pad;
    return ((Math.log10(value) - low) / (high - low)) * (width - 1);
  }

  it.each([
    { xs: [2.3, 2.35, 2.4] },
    { xs: [3, 3.5, 4.2] },
    { xs: [0.0511, 0.0514, 0.0519] },
    { xs: [0.8, 1.4] },
    // Whole-number steps: the label keeps the zeros of $10, $40 and $1400.
    { xs: [7.2, 9.3, 11] },
    { xs: [25, 40, 60] },
    { xs: [1200, 1500, 1900] },
    { xs: [120000, 150000, 190000] },
    { xs: [1.2e9, 1.9e9] },
    // Small steps, and a tick whose label would run past the right edge.
    { xs: [0.00012, 0.00015, 0.00019] },
    { xs: [0.0000031, 0.0000036, 0.0000042] },
    { xs: [0.0001, 0.0002] },
    { xs: [0.001, 0.002] },
  ])("has at least two ticks, each under its own value, for $xs", ({ xs }) => {
    const ticks = xTicks(xs);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    for (const tick of ticks) {
      expect(Math.abs(tick.col - trueCol(tick.value, xs)), `$${tick.value}`).toBeLessThanOrEqual(1);
    }
  });

  it.each([
    { xs: [7.2, 9.3, 11], labels: ["$8", "$9", "$10", "$11"] },
    { xs: [25, 40, 60], labels: ["$30", "$40", "$50", "$60"] },
    { xs: [1200, 1500, 1900], labels: ["$1200", "$1400", "$1600", "$1800"] },
    { xs: [2.5, 3.2, 3.8], labels: ["$2.5", "$3", "$3.5"] },
    { xs: [0.0001, 0.0002], labels: ["$0.0001", "$0.0002"] },
  ])("prints $labels for $xs", ({ xs, labels }) => {
    expect(xTickLabels(xs)).toEqual(labels);
  });

  it("prints whole prices in full for the top of the demo data", () => {
    const text = (x: "task_cost" | "output_price") =>
      renderModelsQuadrant(demoModels(), { top: 3, sortBy: "intelligence", x, ansi: false }).text;
    expect(tickLabelLine(text("task_cost"))).toEqual(["$7", "$8", "$9", "$10", "$11"]);
    expect(tickLabelLine(text("output_price"))).toEqual(["$30", "$40", "$50", "$60"]);
  });

  it("labels both axes for a single point", () => {
    const lines = renderQuadrant([{ label: "only", x: 0.3, y: 42 }], { width, height: 8 }).split("\n");
    const borderIndex = lines.findIndex((line) => /^\s+└/.test(line));
    expect(lines[borderIndex + 1]).toContain("$0.3");
    expect(lines.some((line) => /^\s*42 /.test(line))).toBe(true);
  });
});

describe("legend model names", () => {
  const points = [1, 2, 3].map((n) => ({
    label: `gemini-synthetic-variant-${n}`,
    x: n,
    y: 10 * n,
  }));
  const names = (text: string): string[] =>
    text.split("\n").flatMap((line) => /[A-C] (gemini\S*)/.exec(line)?.[1] ?? []);

  it("widens the model column so slugs with a long common start stay apart", () => {
    const text = renderQuadrant(points, { width: 40, height: 8, ansi: false });
    expect(names(text).sort()).toEqual(points.map((point) => point.label));
    // The header and the value columns move with the model column.
    const lines = text.split("\n");
    const header = lines.find((line) => line.includes("# model")) ?? "";
    const row = lines.find((line) => line.includes("gemini-synthetic-variant-3")) ?? "";
    expect(header).toHaveLength(row.length);
  });

  it("keeps to maxWidth and marks a cut name with an ellipsis", () => {
    const wide = renderQuadrant(points, { width: 40, height: 8, ansi: false, maxWidth: 100 });
    expect(names(wide).sort()).toEqual(points.map((point) => point.label));
    const tight = renderQuadrant(points, { width: 40, height: 8, ansi: false, maxWidth: 86 });
    for (const line of tight.split("\n")) expect(line.length).toBeLessThanOrEqual(86);
    expect(names(tight)).toHaveLength(3);
    for (const name of names(tight)) expect(name).toMatch(/^gemini-synthetic-v.*…$/);
    // Never narrower than the 15 cells it always had.
    const none = renderQuadrant(points, { width: 40, height: 8, ansi: false, maxWidth: 20 });
    expect(names(none)).toEqual(["gemini-synthet…", "gemini-synthet…", "gemini-synthet…"]);
  });
});

describe("corner labels in colour", () => {
  it("shows the same labels as the plain render, faint", () => {
    const options = { top: 25, width: 60, height: 22 } as const;
    const colour = renderModelsQuadrant(demoModels(), { ...options, colorize: true }).text;
    const plain = renderModelsQuadrant(demoModels(), { ...options, ansi: false }).text;
    expect(colour.replace(/\x1b\[[0-9;]*m/g, "")).toBe(plain);
    expect(plain).toContain("cheap + smart");
    expect(colour).toContain("\x1b[2mcheap + smart\x1b[22m");
  });
});
