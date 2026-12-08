import { describe, expect, it } from "vitest";
import { demoModels } from "../../src/api/demo.js";
import {
  MODEL_COLUMN_HEADERS,
  MODEL_COL_WIDTH,
  MODEL_SORT_FIELDS,
  activeFilterLabels,
  filterModels,
  formatColumnHeader,
  formatCurrency,
  formatNumber,
  formatPrice,
  formatSortStatus,
  formatValue,
  modelTableLayout,
  prepareModelTable,
  sortModels,
  type ModelTableFilters,
} from "../../src/core/models-table.js";
import { costPerTask, indexRunCost, modelValue, valueFloor } from "../../src/core/metrics.js";
import type { FreeModel } from "../../src/api/schemas.js";

function withCosts(model: FreeModel, taskCost: number | null, totalCost: number | null): FreeModel {
  return {
    ...model,
    slug: `${model.slug}-cost-${taskCost}`,
    artificial_analysis_intelligence_index_cost: {
      total_cost: totalCost,
      cost_per_task: { total_cost: taskCost },
    },
  };
}

const BASE_FILTERS: ModelTableFilters = {
  query: "",
  creator: null,
  minQuality: null,
  maxCost: null,
  cheap: false,
};

describe("filterModels", () => {
  it("filters by creator, quality, cost, cheap, and search query", () => {
    const models = demoModels();

    expect(filterModels(models, { ...BASE_FILTERS, creator: "Kestrel" })).toHaveLength(6);
    expect(filterModels(models, { ...BASE_FILTERS, minQuality: 70 }).every((model) => {
      const intel = model.evaluations.artificial_analysis_intelligence_index;
      return intel !== null && intel >= 70;
    })).toBe(true);
    const capped = filterModels(models, { ...BASE_FILTERS, maxCost: 0.5 });
    // Twelve priced models at or under $0.50, and the free one.
    expect(capped).toHaveLength(13);
    expect(capped.every((model) => {
      const cost = costPerTask(model);
      return cost !== null && cost <= 0.5;
    })).toBe(true);
    expect(filterModels(models, { ...BASE_FILTERS, query: "flash" })).toEqual([
      expect.objectContaining({ slug: "kestrel-flash" }),
    ]);
    const cheap = filterModels(models, { ...BASE_FILTERS, cheap: true });
    expect(cheap.length).toBeGreaterThan(0);
    expect(cheap.length).toBeLessThan(models.length);
  });

  it("treats --cheap as at or below the median cost per task", () => {
    const models = demoModels();
    // The median of the 34 costs above $0: the plot's median line.
    const costs = models
      .map(costPerTask)
      .filter((cost): cost is number => cost !== null && cost > 0);
    const sorted = [...costs].sort((a, b) => a - b);
    const medianCost = ((sorted[16] ?? 0) + (sorted[17] ?? 0)) / 2;
    expect(medianCost).toBeCloseTo(1.45, 10);
    const cheap = filterModels(models, { ...BASE_FILTERS, cheap: true });
    // Seventeen priced models and the free one.
    expect(cheap).toHaveLength(18);
    expect(cheap.every((model) => (costPerTask(model) ?? Infinity) <= medianCost)).toBe(true);
  });

  it("keeps free models in --max-cost and --cheap, and drops models without a cost", () => {
    const [first] = demoModels();
    const models = [
      ...demoModels(),
      withCosts(first as FreeModel, null, null),
      withCosts(first as FreeModel, 0, 0),
    ];
    // The 34 priced demo models and the free one; not the two without a cost.
    const capped = filterModels(models, { ...BASE_FILTERS, maxCost: 1_000_000 });
    expect(capped).toHaveLength(35);
    expect(capped.map((model) => model.slug)).toContain("bramble-open");
    expect(
      filterModels(models, { ...BASE_FILTERS, maxCost: 0.01 }).map((model) => model.slug),
    ).toEqual(["bramble-open"]);
    // The median is taken over the costs above $0, so a free model does not move it.
    const cheap = filterModels(models, { ...BASE_FILTERS, cheap: true });
    expect(cheap).toHaveLength(18);
    expect(cheap.map((model) => model.slug)).toContain("bramble-open");
  });
});

describe("costPerTask", () => {
  it("reads cost_per_task.total_cost: $0 for a free model, null when missing", () => {
    const [first] = demoModels() as [FreeModel];
    expect(costPerTask(first)).toBe(0.28);
    expect(indexRunCost(first)).toBe(407);
    expect(costPerTask(withCosts(first, null, 407))).toBeNull();
    // A free model (both token prices $0) really costs $0 per task.
    const free = demoModels().find((model) => model.slug === "bramble-open") as FreeModel;
    expect(costPerTask(free)).toBe(0);
    expect(indexRunCost(free)).toBe(0);
    expect(costPerTask(withCosts(free, null, null))).toBeNull();
    // A $0.00 cost on a model that charges for tokens cannot be right: no cost.
    expect(costPerTask(withCosts(first, 0, 0))).toBeNull();
    expect(indexRunCost(withCosts(first, 0, 0))).toBeNull();
    // Entries cached before cost per task was read can lack the object.
    const legacy = {
      ...first,
      artificial_analysis_intelligence_index_cost: { total_cost: 407, cost_per_task: undefined },
    };
    expect(costPerTask(legacy)).toBeNull();
  });
});

describe("modelValue", () => {
  const models = demoModels();
  const floor = valueFloor(models);
  const bySlug = (slug: string) => models.find((model) => model.slug === slug) as FreeModel;

  it("sets the floor at the median intelligence of models with a cost", () => {
    expect(floor).toBe(60.8);
    const [first] = models as [FreeModel];
    // Models without a cost do not move the floor.
    const unpriced = { ...withCosts(first, null, null), evaluations: { ...first.evaluations } };
    unpriced.evaluations.artificial_analysis_intelligence_index = 99;
    expect(valueFloor([...models, unpriced, withCosts(first, 0, 0)])).toBe(60.8);
    expect(valueFloor([])).toBeNull();
  });

  it("gives a free model no value and keeps it out of the floor", () => {
    const free = bySlug("bramble-open");
    const smartFree = { ...free, slug: "smart-free", evaluations: { ...free.evaluations } };
    smartFree.evaluations.artificial_analysis_intelligence_index = 99;
    expect(costPerTask(smartFree)).toBe(0);
    // Intelligence ÷ $0 is not a number.
    expect(modelValue(smartFree, floor)).toBeNull();
    expect(modelValue(smartFree, 0)).toBeNull();
    expect(valueFloor([...models, smartFree])).toBe(60.8);
  });

  it("is intelligence divided by cost per task at or above the floor, else null", () => {
    expect(modelValue(bySlug("kestrel-1-max"), floor)).toBeCloseTo(71.8 / 4.8, 10);
    // 61.2 is just above the floor, 60.4 just below it.
    expect(modelValue(bySlug("kestrel-1"), floor)).toBeCloseTo(61.2 / 0.28, 10);
    expect(modelValue(bySlug("lumen-titan-2"), floor)).toBeNull();
    expect(modelValue(bySlug("halcyon-s"), floor)).toBeNull();
    expect(modelValue(bySlug("kestrel-1-max"), null)).toBeNull();
    expect(modelValue(withCosts(bySlug("kestrel-1-max"), 0, 0), floor)).toBeNull();
  });
});

describe("sortModels", () => {
  it("sorts by value descending by default", () => {
    const sorted = sortModels(demoModels(), "value", false);
    expect(sorted[0]?.slug).toBe("kestrel-1");
    // Models below the value floor have no value and sort after every model that has one.
    const firstUnvalued = sorted.findIndex((model) => modelValue(model, 60.8) === null);
    expect(firstUnvalued).toBe(17);
    expect(sorted.slice(17).every((model) => modelValue(model, 60.8) === null)).toBe(true);
  });

  it("sorts by the engineering index and by cost per task", () => {
    expect(sortModels(demoModels(), "eng", false)[0]?.slug).toBe("lumen-forge-x2");
    expect(sortModels(demoModels(), "cost", true)[0]?.slug).toBe("lumen-forge-x2");
    // Cheapest first: the free model, then the cheapest priced one.
    expect(
      sortModels(demoModels(), "cost", false)
        .slice(0, 2)
        .map((model) => model.slug),
    ).toEqual(["bramble-open", "halcyon-s"]);
  });

  it("sorts by release date ascending", () => {
    const sorted = sortModels(demoModels(), "release", true);
    expect(sorted[0]?.release_date).toBe("2024-11-11");
    expect(sorted.at(-1)?.release_date).toBe("2026-06-11");
  });
});

describe("prepareModelTable", () => {
  it("applies filters then sort order", () => {
    const rows = prepareModelTable(
      demoModels(),
      { ...BASE_FILTERS, creator: "Kestrel", query: "flash" },
      "speed",
      false,
    );
    expect(rows).toEqual([expect.objectContaining({ slug: "kestrel-flash" })]);
  });
});

describe("modelTableLayout", () => {
  it("uses fixed creator and slug widths on wide terminals", () => {
    const layout = modelTableLayout(140, false);
    expect(layout.slugWidth).toBe(22);
    expect(layout.creatorWidth).toBe(14);
  });

  it("hides creator and uses a compact slug width on narrow terminals", () => {
    const layout = modelTableLayout(80, true);
    expect(layout.slugWidth).toBe(16);
    expect(layout.creatorWidth).toBe(0);
  });
});

describe("formatColumnHeader", () => {
  it("bolds the active sort column and appends a direction arrow", () => {
    const header = formatColumnHeader("intel", "intel", false);
    expect(header).toContain("\x1b[1m");
    expect(header).toContain("Intel↓");
    expect(header).toContain("\x1b[22m");
  });

  it("right-aligns every label in its column, as the values under it are", () => {
    const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");
    for (const field of MODEL_SORT_FIELDS) {
      const other = field === "intel" ? "eng" : "intel";
      const label = MODEL_COLUMN_HEADERS[field];
      const width = MODEL_COL_WIDTH[field];
      expect(formatColumnHeader(field, other, false)).toBe(label.padStart(width));
      // The active column's arrow is part of the right-aligned text.
      expect(plain(formatColumnHeader(field, field, false))).toBe(`${label}↓`.padStart(width));
      expect(plain(formatColumnHeader(field, field, true))).toBe(`${label}↑`.padStart(width));
    }
  });
});

describe("formatSortStatus", () => {
  it("describes the active sort direction in plain language", () => {
    expect(formatSortStatus("release", false)).toBe("release ↓ (newest)");
  });
});

describe("formatNumber", () => {
  it("keeps integer trailing zeros and trims decimal padding", () => {
    expect(formatNumber(240, 0)).toBe("240");
    expect(formatNumber(61.2)).toBe("61.2");
    expect(formatNumber(70)).toBe("70");
  });
});

describe("formatPrice", () => {
  it("prints a token price of exactly $0 as free", () => {
    expect(formatPrice(0)).toBe("free");
    expect(formatPrice(0.6)).toBe("$0.6");
    expect(formatPrice(0.0051)).toBe("$0.0051");
    // Unknown is still a dash: only a real $0 is free.
    expect(formatPrice(null)).toBe("—");
  });
});

describe("formatCurrency", () => {
  it("keeps whole-dollar trailing zeros", () => {
    expect(formatCurrency(260)).toBe("$260");
    expect(formatCurrency(3.1)).toBe("$3.1");
    expect(formatCurrency(0.6)).toBe("$0.6");
  });

  it("shows two significant figures below ten cents", () => {
    expect(formatCurrency(0.0051)).toBe("$0.0051");
    expect(formatCurrency(0.0714)).toBe("$0.071");
    expect(formatCurrency(0.05)).toBe("$0.05");
    expect(formatCurrency(0.00096)).toBe("$0.00096");
    expect(formatCurrency(0.0996)).toBe("$0.1");
    expect(formatCurrency(0.1)).toBe("$0.1");
    expect(formatCurrency(0.14)).toBe("$0.14");
    expect(formatCurrency(0)).toBe("$0");
    expect(formatCurrency(null)).toBe("—");
  });
});

describe("formatValue", () => {
  it("shows three significant figures, so a small value is never 0", () => {
    expect(formatValue(283.33)).toBe("283");
    expect(formatValue(98.214)).toBe("98.2");
    expect(formatValue(4.1807)).toBe("4.18");
    expect(formatValue(2.4491)).toBe("2.45");
    expect(formatValue(0.006621)).toBe("0.00662");
    expect(formatValue(15)).toBe("15");
    expect(formatValue(1234.5)).toBe("1.2k");
    expect(formatValue(null)).toBe("—");
  });
});

describe("activeFilterLabels", () => {
  it("summarises active filters", () => {
    expect(
      activeFilterLabels({
        ...BASE_FILTERS,
        creator: "Nimbus",
        cheap: true,
        query: "mini",
      }),
    ).toEqual(["creator:Nimbus", "cheap", 'search:"mini"']);
  });
});
