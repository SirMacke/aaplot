import { describe, expect, it } from "vitest";
import { demoModels } from "../../src/api/demo.js";
import {
  buildCompareRows,
  clampCompareOffset,
  compareLayout,
  formatCompareTable,
  resolveCompareModels,
  winnerFlags,
} from "../../src/core/compare-table.js";
import { valueFloor } from "../../src/core/metrics.js";

const FLOOR = valueFloor(demoModels());

function bySlug(...slugs: string[]) {
  return resolveCompareModels(demoModels(), slugs);
}

describe("resolveCompareModels", () => {
  it("keeps pin order and skips unknown slugs", () => {
    const models = bySlug("nimbus-omni", "missing", "kestrel-1", "nimbus-omni");
    expect(models.map((model) => model.slug)).toEqual(["nimbus-omni", "kestrel-1"]);
  });
});

describe("winnerFlags", () => {
  it("marks the unique highest or lowest value", () => {
    expect(winnerFlags([10, 40, 25], "higher")).toEqual([false, true, false]);
    expect(winnerFlags([3.1, 260, 4.6], "lower")).toEqual([true, false, false]);
  });

  it("stars every tied leader when someone else loses", () => {
    expect(winnerFlags([70, 70, 40], "higher")).toEqual([true, true, false]);
  });

  it("skips highlighting when every comparable value is tied or alone", () => {
    expect(winnerFlags([0.5, 0.5, 0.5], "lower")).toEqual([false, false, false]);
    expect(winnerFlags([77.9], "higher")).toEqual([false]);
    expect(winnerFlags([null, 12], "higher")).toEqual([false, false]);
  });

  it("ignores nulls and identity rows", () => {
    expect(winnerFlags([null, 50, 80], "higher")).toEqual([false, false, true]);
    expect(winnerFlags([1, 2], null)).toEqual([false, false]);
  });
});

describe("buildCompareRows", () => {
  it("highlights the smarter, cheaper, and newer model", () => {
    const rows = buildCompareRows(bySlug("kestrel-1", "lumen-forge-x2"), FLOOR);
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

    expect(byId.creator?.cells.map((cell) => cell.winner)).toEqual([false, false]);
    expect(byId.intel?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    expect(byId.engineering?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    expect(byId.speed?.cells.map((cell) => cell.winner)).toEqual([true, false]);
    expect(byId.task_cost?.cells.map((cell) => cell.winner)).toEqual([true, false]);
    expect(byId.output_price?.cells.map((cell) => cell.winner)).toEqual([true, false]);
    expect(byId.release?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    expect(byId.ttft?.cells.every((cell) => !cell.winner)).toBe(true);
  });

  it("shows a free model's $0 prices and $0 cost per task as free, and gives it no value", () => {
    const rows = buildCompareRows(bySlug("kestrel-1", "bramble-open"), FLOOR);
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

    // $0 in and out is a real price: the cheapest in the row.
    expect(byId.input_price?.cells.map((cell) => cell.text)).toEqual(["$0.3", "free"]);
    expect(byId.input_price?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    expect(byId.output_price?.cells.map((cell) => cell.text)).toEqual(["$0.6", "free"]);
    expect(byId.output_price?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    // A free model's tasks cost $0: the cheapest in the row.
    expect(byId.task_cost?.cells.map((cell) => cell.text)).toEqual(["$0.28", "free"]);
    expect(byId.task_cost?.cells.map((cell) => cell.winner)).toEqual([false, true]);
    // Intelligence ÷ $0 is not a number: no value, whatever the floor.
    expect(byId.value?.cells.map((cell) => cell.text)).toEqual(["219", "—"]);
    const lowFloor = buildCompareRows(bySlug("kestrel-1", "bramble-open"), 0);
    expect(lowFloor.find((row) => row.id === "value")?.cells.map((cell) => cell.text)).toEqual([
      "219",
      "—",
    ]);

    const table = formatCompareTable(bySlug("kestrel-1", "bramble-open"), 60, FLOOR);
    expect(table).toMatch(/In \$\/1M +│ +\$0\.3 +free★/);
    expect(table).not.toMatch(/\$0[★ ]/);
  });

  it("has no end-to-end response time row", () => {
    const rows = buildCompareRows(bySlug("kestrel-1", "lumen-forge-x2"), FLOOR);
    expect(rows.map((row) => row.id)).not.toContain("e2e");
  });

  it("lists intelligence and the six capability indexes, not coding or agentic", () => {
    const rows = buildCompareRows(bySlug("kestrel-1", "lumen-forge-x2"), FLOOR);
    expect(rows.map((row) => row.label).slice(0, 8)).toEqual([
      "Creator",
      "Intel",
      "Eng",
      "Finance",
      "Legal",
      "Health",
      "Strategy",
      "Econ",
    ]);
    const ids = rows.map((row) => row.id);
    expect(ids).not.toContain("code");
    expect(ids).not.toContain("agentic");
    expect(ids).not.toContain("idx_cost");
  });

  it("shows a dash, and no winner, for a capability index a model lacks", () => {
    // lumen-forge-x2 is the demo model at index 10; kestrel-1-max (index 6) has no healthcare score.
    const rows = buildCompareRows(bySlug("kestrel-1-max", "lumen-forge-x2"), FLOOR);
    const health = rows.find((row) => row.id === "healthcare");
    expect(health?.cells.map((cell) => cell.text)).toEqual(["—", "73.4"]);
    expect(health?.cells.every((cell) => !cell.winner)).toBe(true);
  });

  it("gives a value only to models at or above the value floor", () => {
    // kestrel-flash (31.4) is below the demo floor; kestrel-1-max is above it.
    const rows = buildCompareRows(bySlug("kestrel-flash", "kestrel-1-max"), FLOOR);
    const value = rows.find((row) => row.id === "value");
    expect(value?.cells.map((cell) => cell.text)).toEqual(["—", "15"]);
    const cost = rows.find((row) => row.id === "task_cost");
    expect(cost?.cells.map((cell) => cell.text)).toEqual(["$0.072", "$4.8"]);
  });
});

describe("compareLayout", () => {
  it("packs compact columns instead of stretching to the terminal width", () => {
    expect(compareLayout(120, 2)).toEqual({ labelWidth: 10, colWidth: 16, visible: 2 });
    expect(compareLayout(120, 8)).toEqual({ labelWidth: 10, colWidth: 15, visible: 7 });
    expect(compareLayout(80, 8)).toEqual({ labelWidth: 10, colWidth: 16, visible: 4 });
    expect(compareLayout(40, 8)).toEqual({ labelWidth: 10, colWidth: 14, visible: 2 });
    expect(compareLayout(120, 0).visible).toBe(0);
  });
});

describe("clampCompareOffset", () => {
  it("keeps the window inside the pin list", () => {
    expect(clampCompareOffset(0, 6, 4)).toBe(0);
    expect(clampCompareOffset(3, 6, 4)).toBe(2);
    expect(clampCompareOffset(-1, 6, 4)).toBe(0);
    expect(clampCompareOffset(2, 3, 4)).toBe(0);
  });
});

describe("formatCompareTable", () => {
  it("renders side-by-side rows with a ★ on each metric winner", () => {
    const table = formatCompareTable(bySlug("kestrel-1", "lumen-forge-x2"), 120, FLOOR);
    const lines = table.split("\n");
    expect(lines[0]).toContain("kestrel-1");
    expect(lines[0]).toContain("lumen-forge-x2");
    const intel = lines.find((line) => line.startsWith("Intel"));
    expect(intel).toMatch(/Intel\s+│\s*61\.2\s+77\.9★/);
    expect(intel?.length).toBeLessThanOrEqual(10 + 1 + 16 + 16);
    expect(table).toMatch(/Speed\s+│\s*240★\s+95\s/);
    expect(table).toMatch(/\$\/task\s+│\s*\$0\.28★\s+\$11\s/);
    expect(table).toContain("Kestrel Labs");
    expect(table).toContain("Lumen Forge");
  });

  it("right-aligns each slug and creator over the right-aligned values", () => {
    const slugs = ["kestrel-1", "nimbus-omni", "halcyon-pro"];
    const lines = formatCompareTable(bySlug(...slugs), 120, FLOOR).split("\n");
    const header = lines[0] ?? "";
    const row = (label: string): string => lines.find((line) => line.startsWith(label)) ?? "";
    const columnEnds = slugs.map((slug) => header.indexOf(slug) + slug.length);
    // Every value ends where its header ends; the next cell is the ★ column.
    const cells: Array<[string, string[]]> = [
      ["Creator", ["Kestrel Labs", "Nimbus AI", "Halcyon"]],
      ["Intel", ["61.2", "74.2", "70.6"]],
      ["Speed", ["240", "150", "165"]],
      ["Out $/1M", ["$0.6", "$25", "$12.5"]],
      ["Release", ["2026-03-02", "2026-03-30", "2026-02-02"]],
    ];
    for (const [label, values] of cells) {
      const line = row(label);
      values.forEach((value, index) => {
        const end = columnEnds[index] ?? -1;
        expect(line.slice(end - value.length, end), `${label} ${slugs[index]}`).toBe(value);
        expect(line[end - value.length - 1], `${label} ${slugs[index]}`).toBe(" ");
      });
    }
  });

  it("pages extra columns when they do not fit", () => {
    const models = bySlug("kestrel-1", "nimbus-omni", "lumen-forge-x2");
    const first = formatCompareTable(models, 40, FLOOR, 0);
    const second = formatCompareTable(models, 40, FLOOR, 1);
    expect(first).toContain("kestrel-1");
    expect(first).toContain("nimbus-omni");
    expect(first).not.toContain("lumen-forge");
    expect(second).toContain("nimbus-omni");
    expect(second).toContain("lumen-forge");
    expect(second).not.toContain("kestrel-1");
  });
});
