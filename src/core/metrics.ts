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

/** Free to call: both token prices are exactly $0. */
export function isFreeModel(model: FreeModel): boolean {
  return model.pricing.price_1m_input_tokens === 0 && model.pricing.price_1m_output_tokens === 0;
}

/**
 * An Intelligence Index cost as the API reports it. $0.00 is the real cost of
 * a free model, whose tokens cost nothing. On a model that charges for tokens
 * a cost of $0.00 (or less) cannot be right and counts as missing.
 */
function indexCost(model: FreeModel, value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (value > 0) return value;
  return value === 0 && isFreeModel(model) ? 0 : null;
}

/**
 * Cost of one Intelligence Index task in USD: the cost aaplot shows, sorts,
 * filters and plots by. $0 for a free model, null when the API has none.
 */
export function costPerTask(model: FreeModel): number | null {
  return indexCost(
    model,
    model.artificial_analysis_intelligence_index_cost.cost_per_task?.total_cost,
  );
}

/** Cost of the whole Intelligence Index run in USD; $0 and null as for `costPerTask`. */
export function indexRunCost(model: FreeModel): number | null {
  return indexCost(model, model.artificial_analysis_intelligence_index_cost.total_cost);
}

/** A cost per task that a value can be worked out from: known and above $0. */
function pricedCostPerTask(model: FreeModel): number | null {
  const cost = costPerTask(model);
  return cost !== null && cost > 0 ? cost : null;
}

/**
 * Lowest intelligence that still gets a value: the median intelligence of the
 * models that can have one, those with a cost per task above $0. Compute it
 * over the whole dataset, before any filter, so a model's value does not
 * depend on what else is shown.
 */
export function valueFloor(models: FreeModel[]): number | null {
  const scores: number[] = [];
  for (const model of models) {
    const intelligence = intelligenceIndex(model);
    if (intelligence !== null && pricedCostPerTask(model) !== null) scores.push(intelligence);
  }
  return median(scores);
}

/**
 * Value = intelligence per dollar of task cost, for the upper half by
 * intelligence only (`floor` from `valueFloor`). Without the floor the ranking
 * is led by weak models that cost a fraction of a cent per task. A free model
 * has no value: intelligence ÷ $0 is not a number.
 */
export function modelValue(model: FreeModel, floor: number | null): number | null {
  const intelligence = intelligenceIndex(model);
  const cost = pricedCostPerTask(model);
  if (intelligence === null || cost === null || floor === null || intelligence < floor) return null;
  return intelligence / cost;
}
