import type { FreeModel } from "../api/schemas.js";
import {
  costPerTask,
  engineeringIndex,
  intelligenceIndex,
  median,
  modelValue,
  toSignificant,
  valueFloor,
} from "./metrics.js";

export type ModelSortField = "intel" | "eng" | "value" | "cost" | "speed" | "release";

export interface ModelTableFilters {
  query: string;
  creator: string | null;
  minQuality: number | null;
  /** Highest cost per Intelligence Index task, in USD. */
  maxCost: number | null;
  /** Only models at or below the median cost per task. */
  cheap: boolean;
}

/** One line for footers and help: what the value column means. */
export const VALUE_DEFINITION = "value = intelligence ÷ $/task, upper half by intelligence";

export const MODEL_SORT_FIELDS: readonly ModelSortField[] = [
  "intel",
  "eng",
  "value",
  "cost",
  "speed",
  "release",
];

export const MODEL_SORT_LABELS: Record<ModelSortField, string> = {
  intel: "intel",
  eng: "eng",
  value: "value",
  cost: "$/task",
  speed: "speed",
  release: "release",
};

export const MODEL_SORT_KEYS: Record<ModelSortField, string> = {
  intel: "i",
  eng: "e",
  value: "v",
  cost: "$",
  speed: "s",
  release: "d",
};

export const MODEL_COLUMN_HEADERS: Record<ModelSortField, string> = {
  intel: "Intel",
  eng: "Eng",
  value: "Value",
  cost: "$/task",
  speed: "Speed",
  release: "Date",
};

export const MODEL_SORT_DESCRIPTIONS: Record<
  ModelSortField,
  { desc: string; asc: string }
> = {
  intel: { desc: "highest intel", asc: "lowest intel" },
  eng: { desc: "highest eng", asc: "lowest eng" },
  value: { desc: "best value", asc: "worst value" },
  cost: { desc: "lowest $/task", asc: "highest $/task" },
  speed: { desc: "fastest", asc: "slowest" },
  release: { desc: "newest", asc: "oldest" },
};

export const MODEL_COL_WIDTH: Record<ModelSortField, number> = {
  intel: 7,
  eng: 7,
  value: 8,
  cost: 8,
  speed: 8,
  release: 11,
};

const HEADER_BOLD_ON = "\x1b[1m";
const HEADER_BOLD_OFF = "\x1b[22m";

export function formatSortStatus(sort: ModelSortField, ascending: boolean): string {
  const hint = ascending ? MODEL_SORT_DESCRIPTIONS[sort].asc : MODEL_SORT_DESCRIPTIONS[sort].desc;
  const arrow = ascending ? "↑" : "↓";
  return `${MODEL_SORT_LABELS[sort]} ${arrow} (${hint})`;
}

/**
 * Bold label + arrow on the active sort column; fixed width includes the arrow.
 * Right-aligned like the values under it: every sortable column is.
 */
export function formatColumnHeader(
  field: ModelSortField,
  activeSort: ModelSortField,
  ascending: boolean,
): string {
  const label = MODEL_COLUMN_HEADERS[field];
  const width = MODEL_COL_WIDTH[field];
  if (field !== activeSort) return label.padStart(width);
  const arrow = ascending ? "↑" : "↓";
  return `${HEADER_BOLD_ON}${`${label}${arrow}`.padStart(width)}${HEADER_BOLD_OFF}`;
}

export function columnGap(): string {
  return " ";
}

function speed(model: FreeModel): number | null {
  return model.performance_v3.mean_output_tokens_per_second;
}

function releaseTimestamp(model: FreeModel): number | null {
  if (model.release_date === null) return null;
  const parsed = Date.parse(model.release_date);
  return Number.isFinite(parsed) ? parsed : null;
}

/** `floor` is the dataset's `valueFloor`; only the value sort reads it. */
export function sortKey(
  model: FreeModel,
  field: ModelSortField,
  floor: number | null,
): number | null {
  switch (field) {
    case "intel":
      return intelligenceIndex(model);
    case "eng":
      return engineeringIndex(model);
    case "value":
      return modelValue(model, floor);
    case "cost":
      return costPerTask(model);
    case "speed":
      return speed(model);
    case "release":
      return releaseTimestamp(model);
  }
}

/**
 * `--cheap` keeps models at or below the median cost per task. The median is
 * taken over the costs above $0, the ones the plot's log axis can show, so it
 * is the plot's median line; free models are below it.
 */
function cheapThreshold(models: FreeModel[]): number | null {
  const costs = models
    .map(costPerTask)
    .filter((value): value is number => value !== null && value > 0);
  return median(costs);
}

export function filterModels(models: FreeModel[], filters: ModelTableFilters): FreeModel[] {
  const threshold = filters.cheap ? cheapThreshold(models) : null;
  const query = filters.query.trim().toLowerCase();
  const creator = filters.creator?.trim().toLowerCase() ?? null;

  return models.filter((model) => {
    if (creator !== null && !model.model_creator.name.toLowerCase().includes(creator)) return false;
    if (filters.minQuality !== null) {
      const intel = intelligenceIndex(model);
      if (intel === null || intel < filters.minQuality) return false;
    }
    if (filters.maxCost !== null) {
      const cost = costPerTask(model);
      if (cost === null || cost > filters.maxCost) return false;
    }
    if (threshold !== null) {
      const cost = costPerTask(model);
      if (cost === null || cost > threshold) return false;
    }
    if (query !== "") {
      const haystack = `${model.name} ${model.slug} ${model.model_creator.name}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

/**
 * `floor` must come from the whole dataset (`valueFloor`) when `models` is a
 * filtered subset; it defaults to the floor of the models given.
 */
export function sortModels(
  models: FreeModel[],
  field: ModelSortField,
  ascending = false,
  floor: number | null = valueFloor(models),
): FreeModel[] {
  // The default (descending) order is best first; for cost, best is cheapest.
  const bestFirst = field === "cost" ? 1 : -1;
  const direction = ascending ? -bestFirst : bestFirst;
  return [...models].sort((left, right) => {
    const leftKey = sortKey(left, field, floor);
    const rightKey = sortKey(right, field, floor);
    if (leftKey !== null && rightKey !== null && leftKey !== rightKey) {
      return (leftKey - rightKey) * direction;
    }
    if (leftKey !== null && rightKey === null) return -1;
    if (leftKey === null && rightKey !== null) return 1;
    return left.name.localeCompare(right.name);
  });
}

export function prepareModelTable(
  models: FreeModel[],
  filters: ModelTableFilters,
  sort: ModelSortField,
  ascending = false,
): FreeModel[] {
  return sortModels(filterModels(models, filters), sort, ascending, valueFloor(models));
}

export function formatNumber(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000) return `${trimZeros((value / 1000).toFixed(1))}k`;
  return trimZeros(value.toFixed(digits));
}

/** Three significant figures, so a small value never collapses to "0". */
export function formatValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000) return formatNumber(value);
  return toSignificant(value, 3);
}

export function formatCurrency(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (value >= 100) return `$${trimZeros(value.toFixed(0))}`;
  if (value >= 10) return `$${trimZeros(value.toFixed(1))}`;
  // Below ten cents two decimals lose the number: $0.0051 would print as $0.01.
  if (value > 0 && value < 0.1) return `$${toSignificant(value, 2)}`;
  return `$${trimZeros(value.toFixed(2))}`;
}

/**
 * A token price, or an Intelligence Index cost. Exactly $0 is a real amount:
 * the model is free to call, so its tokens and its tasks cost nothing. It
 * prints as "free"; a missing amount prints as "—".
 */
export function formatPrice(value: number | null): string {
  return value === 0 ? "free" : formatCurrency(value);
}

export function formatRelease(value: string | null): string {
  if (value === null) return "—";
  return value.slice(0, 10);
}

function trimZeros(text: string): string {
  if (!text.includes(".")) return text;
  return text.replace(/0+$/, "").replace(/\.$/, "");
}

export interface ModelTableLayout {
  slugWidth: number;
  creatorWidth: number;
}

export function modelTableLayout(_width: number, narrow: boolean): ModelTableLayout {
  return {
    creatorWidth: narrow ? 0 : 14,
    slugWidth: narrow ? 16 : 22,
  };
}

export function activeFilterLabels(filters: ModelTableFilters): string[] {
  const labels: string[] = [];
  if (filters.creator !== null) labels.push(`creator:${filters.creator}`);
  if (filters.minQuality !== null) labels.push(`min-q:${filters.minQuality}`);
  if (filters.maxCost !== null) labels.push(`max-cost:${filters.maxCost}`);
  if (filters.cheap) labels.push("cheap");
  if (filters.query.trim() !== "") labels.push(`search:"${filters.query.trim()}"`);
  return labels;
}
