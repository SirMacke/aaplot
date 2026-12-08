import type { CapabilityIndexKey, FreeModel } from "../api/schemas.js";

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? null;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * `value` rounded to `digits` significant figures, never in exponent form and
 * never dropping integer digits (1234.5 at 3 digits is "1235").
 */
export function toSignificant(value: number, digits: number): string {
  if (!Number.isFinite(value) || value === 0) return String(value);
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const decimals = Math.max(0, Math.min(20, digits - 1 - magnitude));
  const text = value.toFixed(decimals);
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

export type CapabilityIndexId =
  | "engineering"
  | "finance"
  | "strategy"
  | "legal"
  | "healthcare"
  | "economics";

export interface CapabilityIndexSpec {
  id: CapabilityIndexId;
  /** Field in the API's `evaluations` object. */
  key: CapabilityIndexKey;
  /** Key in aaplot's `--json` model records. */
  jsonKey: string;
  /** Short label for table rows and the detail card. */
  label: string;
}

/** The six v5 Capability Indexes, in display order. */
export const CAPABILITY_INDEXES: readonly CapabilityIndexSpec[] = [
  {
    id: "engineering",
    key: "artificial_analysis_engineering_index",
    jsonKey: "engineering_index",
    label: "Eng",
  },
  {
    id: "finance",
    key: "artificial_analysis_finance_and_accounting_index",
    jsonKey: "finance_and_accounting_index",
    label: "Finance",
  },
  {
    id: "legal",
    key: "artificial_analysis_legal_index",
    jsonKey: "legal_index",
    label: "Legal",
  },
  {
    id: "healthcare",
    key: "artificial_analysis_healthcare_and_medical_index",
    jsonKey: "healthcare_and_medical_index",
    label: "Health",
  },
  {
    id: "strategy",
    key: "artificial_analysis_strategy_and_ops_index",
    jsonKey: "strategy_and_ops_index",
    label: "Strategy",
  },
  {
    id: "economics",
    key: "artificial_analysis_economics_index",
    jsonKey: "economics_index",
    label: "Econ",
  },
];

export function intelligenceIndex(model: FreeModel): number | null {
  return model.evaluations.artificial_analysis_intelligence_index ?? null;
}

/** `?? null` because models cached before v5 support can lack the key. */
export function capabilityIndex(model: FreeModel, key: CapabilityIndexKey): number | null {
  return model.evaluations[key] ?? null;
}

export function engineeringIndex(model: FreeModel): number | null {
  return capabilityIndex(model, "artificial_analysis_engineering_index");
}

function positiveOrNull(value: number | null | undefined): number | null {
  return value === null || value === undefined || !(value > 0) ? null : value;
}

/**
 * Cost of one Intelligence Index task in USD: the cost aaplot shows, sorts,
 * filters and plots by. Null when missing or not positive: the API reports
 * exactly $0.00 as a placeholder for a few unmeasured models.
 */
export function costPerTask(model: FreeModel): number | null {
  return positiveOrNull(
    model.artificial_analysis_intelligence_index_cost.cost_per_task?.total_cost,
  );
}

/** Cost of the whole Intelligence Index run in USD; same placeholder rule. */
export function indexRunCost(model: FreeModel): number | null {
  return positiveOrNull(model.artificial_analysis_intelligence_index_cost.total_cost);
}

/**
 * Lowest intelligence that still gets a value: the median intelligence of the
 * models that have a cost per task. Compute it over the whole dataset, before
 * any filter, so a model's value does not depend on what else is shown.
 */
export function valueFloor(models: FreeModel[]): number | null {
  const scores: number[] = [];
  for (const model of models) {
    const intelligence = intelligenceIndex(model);
    if (intelligence !== null && costPerTask(model) !== null) scores.push(intelligence);
  }
  return median(scores);
}

/**
 * Value = intelligence per dollar of task cost, for the upper half by
 * intelligence only (`floor` from `valueFloor`). Without the floor the ranking
 * is led by weak models that cost a fraction of a cent per task.
 */
export function modelValue(model: FreeModel, floor: number | null): number | null {
  const intelligence = intelligenceIndex(model);
  const cost = costPerTask(model);
  if (intelligence === null || cost === null || floor === null || intelligence < floor) return null;
  return intelligence / cost;
}
