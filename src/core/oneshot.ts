import type { FreeModel } from "../api/schemas.js";
import {
  CAPABILITY_INDEXES,
  capabilityIndex,
  costPerTask,
  engineeringIndex,
  indexRunCost,
  intelligenceIndex,
  modelValue,
  valueFloor,
} from "./metrics.js";
import {
  COMPARE_LABEL_WIDTH,
  COMPARE_COL_MAX,
  COMPARE_METRICS,
  formatCompareTable,
  resolveCompareModels,
  winnerFlags,
} from "./compare-table.js";
import {
  VALUE_DEFINITION,
  formatNumber,
  formatPrice,
  formatRelease,
  formatValue,
  prepareModelTable,
  type ModelSortField,
  type ModelTableFilters,
} from "./models-table.js";
import {
  modelsToPoints,
  quadrantStats,
  renderModelsQuadrant,
  type SortField,
  type XField,
  type YField,
} from "../render/plot.js";

export const ATTRIBUTION = "Data: Artificial Analysis — artificialanalysis.ai";

export type DataSource = "demo" | "live" | "cache";

export interface DatasetMeta {
  source: DataSource;
  indexVersion: number | null;
  /** ISO timestamp of the fetch; null for synthetic demo data. */
  updatedAt: string | null;
  stale: boolean;
}

export interface ModelRecord {
  slug: string;
  name: string;
  creator: string;
  release_date: string | null;
  intelligence_index: number | null;
  engineering_index: number | null;
  finance_and_accounting_index: number | null;
  legal_index: number | null;
  healthcare_and_medical_index: number | null;
  strategy_and_ops_index: number | null;
  economics_index: number | null;
  /** Intelligence ÷ cost per task; null below the dataset's value floor. */
  value: number | null;
  /** USD per Intelligence Index task: the cost aaplot ranks and plots by. */
  cost_per_task: number | null;
  /** USD for the whole Intelligence Index run. */
  index_run_cost: number | null;
  price_1m_input_tokens: number | null;
  price_1m_output_tokens: number | null;
  price_1m_cache_hit_tokens: number | null;
  price_1m_cache_write_tokens: number | null;
  mean_output_tokens_per_second: number | null;
  mean_time_to_first_token_seconds: number | null;
}

export interface ModelsOutputOptions {
  filters: ModelTableFilters;
  sort: ModelSortField;
  top: number | null;
}

export interface PlotOutputOptions {
  filters: ModelTableFilters;
  y: YField;
  x: XField;
  sortBy: SortField;
  top: number;
  ascii: boolean;
  color: boolean;
  width: number;
  height: number | null;
}

const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, "");
}

function roundTo(value: number | null, digits = 4): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** `floor` is `valueFloor` of the whole dataset. */
export function modelRecord(model: FreeModel, floor: number | null): ModelRecord {
  const capability = Object.fromEntries(
    CAPABILITY_INDEXES.map((index) => [index.jsonKey, capabilityIndex(model, index.key)]),
  ) as Pick<
    ModelRecord,
    | "engineering_index"
    | "finance_and_accounting_index"
    | "legal_index"
    | "healthcare_and_medical_index"
    | "strategy_and_ops_index"
    | "economics_index"
  >;
  return {
    slug: model.slug,
    name: model.name,
    creator: model.model_creator.name,
    release_date: model.release_date,
    intelligence_index: intelligenceIndex(model),
    ...capability,
    value: roundTo(modelValue(model, floor)),
    cost_per_task: costPerTask(model),
    index_run_cost: indexRunCost(model),
    price_1m_input_tokens: model.pricing.price_1m_input_tokens,
    price_1m_output_tokens: model.pricing.price_1m_output_tokens,
    price_1m_cache_hit_tokens: model.pricing.price_1m_cache_hit_tokens,
    price_1m_cache_write_tokens: model.pricing.price_1m_cache_write_tokens,
    mean_output_tokens_per_second: model.performance_v3.mean_output_tokens_per_second,
    mean_time_to_first_token_seconds: model.performance_v3.mean_time_to_first_token_seconds,
  };
}

function metaJson(meta: DatasetMeta) {
  return {
    attribution: ATTRIBUTION,
    source: meta.source,
    index_version: meta.indexVersion,
    updated_at: meta.updatedAt,
    stale: meta.stale,
  };
}

function filtersJson(filters: ModelTableFilters) {
  return {
    creator: filters.creator,
    min_quality: filters.minQuality,
    max_cost: filters.maxCost,
    cheap: filters.cheap,
  };
}

function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function footer(meta: DatasetMeta): string {
  const parts = [ATTRIBUTION];
  if (meta.indexVersion !== null) parts.push(`Index v${meta.indexVersion}`);
  if (meta.source === "demo") parts.push("synthetic demo data");
  else if (meta.updatedAt !== null) parts.push(`updated ${meta.updatedAt}`);
  if (meta.stale) parts.push("stale cache");
  return parts.join(" · ");
}

export function selectModels(models: FreeModel[], options: ModelsOutputOptions): FreeModel[] {
  const rows = prepareModelTable(models, options.filters, options.sort);
  return options.top === null ? rows : rows.slice(0, options.top);
}

export function formatModelsJson(
  models: FreeModel[],
  meta: DatasetMeta,
  options: ModelsOutputOptions,
): string {
  const rows = selectModels(models, options);
  const floor = valueFloor(models);
  return toJson({
    ...metaJson(meta),
    filters: filtersJson(options.filters),
    sort: options.sort,
    count: rows.length,
    models: rows.map((model) => modelRecord(model, floor)),
  });
}

interface TextColumn {
  header: string;
  align: "left" | "right";
  cell: (model: FreeModel, row: { rank: number; floor: number | null }) => string;
}

const MODEL_TEXT_COLUMNS: readonly TextColumn[] = [
  { header: "#", align: "right", cell: (_model, row) => String(row.rank) },
  { header: "slug", align: "left", cell: (model) => model.slug },
  { header: "creator", align: "left", cell: (model) => model.model_creator.name },
  {
    header: "intel",
    align: "right",
    cell: (model) => formatNumber(intelligenceIndex(model)),
  },
  { header: "eng", align: "right", cell: (model) => formatNumber(engineeringIndex(model)) },
  {
    header: "value",
    align: "right",
    cell: (model, row) => formatValue(modelValue(model, row.floor)),
  },
  { header: "$/task", align: "right", cell: (model) => formatPrice(costPerTask(model)) },
  {
    header: "out$/1M",
    align: "right",
    cell: (model) => formatPrice(model.pricing.price_1m_output_tokens),
  },
  {
    header: "tok/s",
    align: "right",
    cell: (model) => formatNumber(model.performance_v3.mean_output_tokens_per_second, 0),
  },
  { header: "release", align: "left", cell: (model) => formatRelease(model.release_date) },
];

export function formatModelsText(
  models: FreeModel[],
  meta: DatasetMeta,
  options: ModelsOutputOptions,
): string {
  const rows = selectModels(models, options);
  if (rows.length === 0) return `no models match the filters\n${footer(meta)}\n`;
  const floor = valueFloor(models);
  const cells = rows.map((model, index) =>
    MODEL_TEXT_COLUMNS.map((column) => column.cell(model, { rank: index + 1, floor })),
  );
  const widths = MODEL_TEXT_COLUMNS.map((column, columnIndex) =>
    Math.max(column.header.length, ...cells.map((row) => (row[columnIndex] ?? "").length)),
  );
  const line = (values: string[]) =>
    values
      .map((value, columnIndex) => {
        const width = widths[columnIndex] ?? value.length;
        return MODEL_TEXT_COLUMNS[columnIndex]?.align === "right"
          ? value.padStart(width)
          : value.padEnd(width);
      })
      .join("  ")
      .trimEnd();
  const header = line(MODEL_TEXT_COLUMNS.map((column) => column.header));
  const body = cells.map(line);
  return [
    header,
    ...body,
    "",
    `${rows.length} models · sorted by ${options.sort} (${options.sort === "cost" ? "cheapest first" : "desc"}) · ${VALUE_DEFINITION}`,
    footer(meta),
    "",
  ].join("\n");
}

function plotHeight(options: PlotOutputOptions, plotted: number): number {
  return options.height ?? Math.max(24, plotted + 2);
}

function plotInput(models: FreeModel[], options: PlotOutputOptions) {
  const filtered = prepareModelTable(models, options.filters, "value");
  const modelOptions = {
    y: options.y,
    x: options.x,
    top: options.top,
    sortBy: options.sortBy,
    valueFloor: valueFloor(models),
  };
  return { filtered, info: modelsToPoints(filtered, modelOptions), modelOptions };
}

export function formatPlotText(
  models: FreeModel[],
  meta: DatasetMeta,
  options: PlotOutputOptions,
): string {
  const { filtered, info, modelOptions } = plotInput(models, options);
  const { text } = renderModelsQuadrant(filtered, {
    ...modelOptions,
    ascii: options.ascii,
    colorize: options.color,
    ansi: options.color,
    width: options.width,
    height: plotHeight(options, info.plotted),
    // Piped or printed output cannot scroll: every plotted point gets its row.
    fullLegend: true,
  });
  return `${text}\n★ marks outstanding models (cost-band leaders and the Pareto frontier)\n${footer(meta)}\n`;
}

/**
 * Stable quadrant key for scripts: x side of the median (cheap = at or below)
 * then y side (high = at or above). `quadrant` is the display label, which
 * changes with the Y axis ("cheap + smart", "cheap + fast", ...).
 */
export type QuadrantId = "cheap_high" | "pricey_high" | "cheap_low" | "pricey_low";

export function formatPlotJson(
  models: FreeModel[],
  meta: DatasetMeta,
  options: PlotOutputOptions,
): string {
  const { filtered, info } = plotInput(models, options);
  const stats = quadrantStats(info.points);
  const bySlug = new Map(filtered.map((model) => [model.slug, model]));
  const [cheapHigh, priceyHigh, cheapLow, priceyLow] = info.cornerLabels;
  const quadrantOf = (x: number, y: number): { id: QuadrantId; label: string } => {
    const cheap = stats.medianX === null || x <= stats.medianX;
    const high = stats.medianY === null || y >= stats.medianY;
    if (high)
      return cheap
        ? { id: "cheap_high", label: cheapHigh }
        : { id: "pricey_high", label: priceyHigh };
    return cheap ? { id: "cheap_low", label: cheapLow } : { id: "pricey_low", label: priceyLow };
  };
  return toJson({
    ...metaJson(meta),
    filters: filtersJson(options.filters),
    title: info.title,
    y: options.y,
    x: options.x,
    y_label: info.yLabel,
    x_label: info.xLabel,
    log_x: true,
    sort: options.sortBy,
    top: options.top,
    total: info.total,
    plotted: info.plotted,
    omitted: info.omitted,
    median_x: stats.medianX,
    median_y: roundTo(stats.medianY),
    points: info.points.map((point) => {
      const model = bySlug.get(point.label);
      return {
        slug: point.label,
        name: model?.name ?? point.label,
        creator: point.creator ?? null,
        x: point.x,
        y: point.y,
        quadrant: quadrantOf(point.x, point.y).label,
        quadrant_id: quadrantOf(point.x, point.y).id,
        outstanding: info.outstanding.has(point.label),
      };
    }),
  });
}

export function missingCompareSlugs(models: FreeModel[], slugs: string[]): string[] {
  const known = new Set(models.map((model) => model.slug));
  return [...new Set(slugs)].filter((slug) => !known.has(slug));
}

/**
 * Up to `limit` known slugs close to a mistyped one: slugs that start with it,
 * then slugs that contain it, then models whose name contains it. Within each
 * group the shortest slug comes first (the least extra typing: `claude-opus-5`
 * before its `-high` and `-xhigh` variants), then the smartest model.
 */
export function suggestCompareSlugs(models: FreeModel[], slug: string, limit = 3): string[] {
  const query = slug.trim().toLowerCase();
  if (query === "") return [];
  const spaced = query.replace(/[-_]+/g, " ");
  const ranked: Array<{ model: FreeModel; tier: number }> = [];
  for (const model of models) {
    const candidate = model.slug.toLowerCase();
    const name = model.name.toLowerCase();
    const tier = candidate.startsWith(query)
      ? 0
      : candidate.includes(query)
        ? 1
        : name.includes(query) || name.includes(spaced)
          ? 2
          : null;
    if (tier !== null) ranked.push({ model, tier });
  }
  ranked.sort(
    (left, right) =>
      left.tier - right.tier ||
      left.model.slug.length - right.model.slug.length ||
      (intelligenceIndex(right.model) ?? -1) - (intelligenceIndex(left.model) ?? -1) ||
      left.model.slug.localeCompare(right.model.slug),
  );
  return [...new Set(ranked.map((entry) => entry.model.slug))].slice(0, limit);
}

/** The `unknown model slug` message for `aaplot compare`, with close matches per slug. */
export function unknownSlugsMessage(models: FreeModel[], missing: string[]): string {
  const parts = missing.map((slug) => {
    const suggestions = suggestCompareSlugs(models, slug);
    return suggestions.length > 0 ? `${slug} (did you mean ${suggestions.join(", ")}?)` : slug;
  });
  return `unknown model slug${missing.length > 1 ? "s" : ""}: ${parts.join(", ")} — list slugs with \`aaplot models\``;
}

/** Never rounded: a tiny cost would read as $0, and `models` in the same document has it in full. */
const COST_METRICS: ReadonlySet<string> = new Set(["task_cost", "input_price", "output_price"]);

export function formatCompareJson(models: FreeModel[], meta: DatasetMeta, slugs: string[]): string {
  const resolved = resolveCompareModels(models, slugs);
  const floor = valueFloor(models);
  const metrics = COMPARE_METRICS.filter((metric) => metric.better !== null).map((metric) => {
    const winners = winnerFlags(
      resolved.map((model) => metric.value(model, floor)),
      metric.better,
    );
    return {
      id: metric.id,
      label: metric.label,
      better: metric.better,
      values: Object.fromEntries(
        resolved.map((model) => {
          const value = metric.value(model, floor);
          if (metric.id === "release") return [model.slug, model.release_date];
          return [model.slug, COST_METRICS.has(metric.id) ? value : roundTo(value)];
        }),
      ),
      winners: resolved.filter((_model, index) => winners[index]).map((model) => model.slug),
    };
  });
  return toJson({
    ...metaJson(meta),
    slugs: resolved.map((model) => model.slug),
    models: resolved.map((model) => modelRecord(model, floor)),
    metrics,
  });
}

export function formatCompareText(models: FreeModel[], meta: DatasetMeta, slugs: string[]): string {
  const resolved = resolveCompareModels(models, slugs);
  const width = COMPARE_LABEL_WIDTH + 1 + resolved.length * COMPARE_COL_MAX;
  const table = formatCompareTable(resolved, width, valueFloor(models))
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n");
  return `${table}\n\n★ best value in each row\n${footer(meta)}\n`;
}
