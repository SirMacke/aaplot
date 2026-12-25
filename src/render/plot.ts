import type { FreeModel } from "../api/schemas.js";
import { colorizeText } from "../core/creator-colors.js";
import { computeOutstanding } from "../core/plot-highlights.js";
import {
  costPerTask,
  engineeringIndex,
  intelligenceIndex,
  median,
  modelValue,
  toSignificant,
  valueFloor,
} from "../core/metrics.js";

const BRAILLE_BASE = 0x2800;
const CORNER_GAP = 2;
const LEGEND_GAP = "    ";
const LEGEND_X_WIDTH = 7;
const LEGEND_Y_WIDTH = 6;
const LABEL_DIM_ON = "\x1b[2m";
const LABEL_DIM_OFF = "\x1b[22m";

export interface PlotPoint {
  label: string;
  x: number;
  y: number;
  creator?: string;
}

export const Y_FIELDS = ["intelligence", "engineering", "speed"] as const;
export type YField = (typeof Y_FIELDS)[number];
/** `task_cost` is the cost of one Intelligence Index task. */
export const X_FIELDS = ["task_cost", "output_price"] as const;
export type XField = (typeof X_FIELDS)[number];
export type SortField = "value" | YField;
export type LegendSortField = "y" | "x" | "model";

export interface LegendPageInfo {
  total: number;
  offset: number;
  pageSize: number;
  sort: LegendSortField;
  sortAsc: boolean;
}

export interface QuadrantPlotOptions {
  width?: number;
  height?: number;
  title?: string;
  xLabel?: string;
  yLabel?: string;
  logX?: boolean;
  ascii?: boolean;
  legendWidth?: number;
  /**
   * Columns available for a whole line (the terminal width). The legend's
   * model column grows from its `legendWidth` share to the longest label, as
   * far as this allows; without it the column fits the longest label.
   */
  maxWidth?: number;
  cornerLabels?: readonly [string, string, string, string];
  xFormat?: (value: number) => string;
  yFormat?: (value: number) => string;
  colorize?: boolean;
  /**
   * Allow ANSI escape codes. Defaults to true. When false the output is plain
   * text: no creator colours, no emphasis on outstanding markers, no bold
   * legend header. Used when stdout is not a colour terminal.
   */
  ansi?: boolean;
  outstanding?: ReadonlySet<string>;
  /**
   * Size of the set the points were picked from, for the stats line's
   * `n=plotted/total`. Defaults to the number of points given.
   */
  total?: number;
  legendOffset?: number;
  legendSort?: LegendSortField;
  legendSortAsc?: boolean;
  /**
   * Print a legend row for every point instead of one page of `height - 2`
   * rows. Rows past the canvas run on in the legend's column, beside the
   * bottom border and the tick labels and then on lines of their own. For
   * output that cannot scroll; `legendOffset` is ignored.
   */
  fullLegend?: boolean;
}

interface ResolvedOptions {
  width: number;
  height: number;
  title: string;
  xLabel: string;
  yLabel: string;
  logX: boolean;
  ascii: boolean;
  legendWidth: number;
  maxWidth: number | null;
  cornerLabels: readonly [string, string, string, string];
  xFormat: (value: number) => string;
  yFormat: (value: number) => string;
  colorize: boolean;
  ansi: boolean;
  outstanding: ReadonlySet<string>;
  total: number | null;
  legendOffset: number;
  legendSort: LegendSortField;
  legendSortAsc: boolean;
  fullLegend: boolean;
}

const DEFAULT_CORNER_LABELS: readonly [string, string, string, string] = [
  "cheap + strong",
  "pricey + strong",
  "cheap + weak",
  "pricey + weak",
];

interface CellState {
  dots: number;
  vline: boolean;
  hline: boolean;
  letter: string | null;
  creator: string | null;
  /** Labels of the points drawn in this cell: one, or several under a shared marker. */
  labels: string[];
}

interface CanvasState {
  cells: CellState[][];
  widthDots: number;
  heightDots: number;
  braille: boolean;
}

interface Layout {
  canvas: CanvasState;
  xToDot: (x: number) => number;
  yToDotTop: (y: number) => number;
  medianXDot: number | null;
  medianYDotTop: number | null;
}

export interface QuadrantStats {
  medianX: number | null;
  medianY: number | null;
}

interface PlacedMarker {
  letter: string;
  point: PlotPoint;
  row: number;
  col: number;
  creator: string | null;
}

interface TickRow {
  row: number;
  label: string;
}

interface TickCol {
  col: number;
  label: string;
}

export interface QuadrantRenderResult {
  text: string;
  stats: QuadrantStats;
  placed: PlacedMarker[];
  plotted: number;
  legend: LegendPageInfo;
}

function resolveOptions(options: QuadrantPlotOptions): ResolvedOptions {
  return {
    width: options.width ?? 60,
    height: options.height ?? 24,
    title: options.title ?? "",
    xLabel: options.xLabel ?? "x",
    yLabel: options.yLabel ?? "y",
    logX: options.logX ?? true,
    ascii: options.ascii ?? false,
    legendWidth: options.legendWidth ?? 31,
    maxWidth: options.maxWidth ?? null,
    cornerLabels: options.cornerLabels ?? DEFAULT_CORNER_LABELS,
    xFormat: options.xFormat ?? formatPlotX,
    yFormat: options.yFormat ?? compactNumber,
    colorize: (options.colorize ?? false) && (options.ansi ?? true),
    ansi: options.ansi ?? true,
    outstanding: options.outstanding ?? new Set(),
    total: options.total ?? null,
    legendOffset: Math.max(0, options.legendOffset ?? 0),
    legendSort: options.legendSort ?? "y",
    legendSortAsc: options.legendSortAsc ?? false,
    fullLegend: options.fullLegend ?? false,
  };
}

function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000) return `${trimTrailingZeros((value / 1000).toFixed(1))}k`;
  return trimTrailingZeros(value.toFixed(2));
}

/**
 * Drops the zeros that end a decimal fraction: "2.50" is "2.5" and "10.00" is
 * "10". Zeros before the point or in an exponent are digits of the number, so
 * "10" and "1e+30" stay as they are.
 */
function trimTrailingZeros(text: string): string {
  const trimmed = text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return trimmed === "-0" ? "0" : trimmed;
}

function dotBit(dx: number, dy: number): number {
  const bits: readonly (readonly number[])[] = [
    [0x01, 0x08],
    [0x02, 0x10],
    [0x04, 0x20],
    [0x40, 0x80],
  ];
  return bits[dy]?.[dx] ?? 0;
}

function linearScale(value: number, min: number, max: number, size: number): number {
  if (max <= min) return size / 2;
  return ((value - min) / (max - min)) * (size - 1);
}

function clampDot(value: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(value)));
}

function paddedDomain(values: number[], fraction: number): { min: number; max: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  if (span === 0) {
    const pad = Math.abs(max) * fraction + 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = span * fraction;
  return { min: min - pad, max: max + pad };
}

function validPoints(points: PlotPoint[], options: ResolvedOptions): PlotPoint[] {
  return points.filter(
    (point) =>
      Number.isFinite(point.x) && Number.isFinite(point.y) && (!options.logX || point.x > 0),
  );
}

function blankCanvas(options: ResolvedOptions): CanvasState {
  const braille = !options.ascii;
  const widthDots = braille ? options.width * 2 : options.width;
  const heightDots = braille ? options.height * 4 : options.height;
  const cells: CellState[][] = [];
  for (let row = 0; row < options.height; row++) {
    const line: CellState[] = [];
    for (let col = 0; col < options.width; col++) {
      line.push({ dots: 0, vline: false, hline: false, letter: null, creator: null, labels: [] });
    }
    cells.push(line);
  }
  return { cells, widthDots, heightDots, braille };
}

function buildLayout(points: PlotPoint[], options: ResolvedOptions): Layout {
  const canvas = blankCanvas(options);
  let xToDot: (x: number) => number;
  if (options.logX) {
    const logs = points.map((point) => Math.log10(point.x));
    const domain = paddedDomain(logs, 0.04);
    xToDot = (x) => linearScale(Math.log10(x), domain.min, domain.max, canvas.widthDots);
  } else {
    const domain = paddedDomain(
      points.map((point) => point.x),
      0.04,
    );
    xToDot = (x) => linearScale(x, domain.min, domain.max, canvas.widthDots);
  }
  const yDomain = paddedDomain(
    points.map((point) => point.y),
    0.05,
  );
  const yToDotTop = (y: number) =>
    canvas.heightDots - 1 - linearScale(y, yDomain.min, yDomain.max, canvas.heightDots);
  const medianX = median(points.map((point) => point.x));
  const medianY = median(points.map((point) => point.y));
  const medianXDot = medianX === null ? null : clampDot(xToDot(medianX), canvas.widthDots - 1);
  const medianYDotTop =
    medianY === null ? null : clampDot(yToDotTop(medianY), canvas.heightDots - 1);
  return { canvas, xToDot, yToDotTop, medianXDot, medianYDotTop };
}

function drawMedianLines(canvas: CanvasState, medianXDot: number | null, medianYDotTop: number | null): void {
  if (medianXDot !== null) {
    for (const row of canvas.cells) {
      if (canvas.braille) {
        const col = Math.floor(medianXDot / 2);
        const cell = row[col];
        if (cell) {
          cell.dots |= medianXDot % 2 === 0 ? 0x01 | 0x02 | 0x04 | 0x40 : 0x08 | 0x10 | 0x20 | 0x80;
        }
      } else {
        const cell = row[medianXDot];
        if (cell) cell.vline = true;
      }
    }
  }
  if (medianYDotTop !== null) {
    const rowIndex = canvas.braille ? Math.floor(medianYDotTop / 4) : medianYDotTop;
    const row = canvas.cells[rowIndex];
    if (!row) return;
    if (canvas.braille) {
      const bits = dotBit(0, medianYDotTop % 4) | dotBit(1, medianYDotTop % 4);
      for (const cell of row) cell.dots |= bits;
    } else {
      for (const cell of row) cell.hline = true;
    }
  }
}

/** The unique markers, one cell each: A-Z, a-z, 1-9. */
const MARKERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz123456789";
/**
 * The shared marker: every point past the unique ones, and every point in a
 * cell that holds more than one. A canvas cell and the legend's marker column
 * are one character wide, so "10" would push the rest of its row a cell to the
 * right.
 */
const OVERFLOW_MARKER = "*";

function markerLetters(count: number): string[] {
  return Array.from({ length: count }, (_unused, index) => MARKERS[index] ?? OVERFLOW_MARKER);
}

const JITTER_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
];

function placeMarkers(canvas: CanvasState, layout: Layout, points: PlotPoint[]): PlacedMarker[] {
  const placed: PlacedMarker[] = [];
  const letters = markerLetters(points.length);
  points.forEach((point, index) => {
    const xDot = clampDot(layout.xToDot(point.x), canvas.widthDots - 1);
    const yDotTop = clampDot(layout.yToDotTop(point.y), canvas.heightDots - 1);
    if (canvas.braille) {
      const cell = canvas.cells[Math.floor(yDotTop / 4)]?.[Math.floor(xDot / 2)];
      if (cell) cell.dots |= dotBit(xDot % 2, yDotTop % 4);
    } else {
      const cell = canvas.cells[yDotTop]?.[xDot];
      if (cell) cell.dots = 1;
    }
    const baseCol = canvas.braille ? Math.floor(xDot / 2) : xDot;
    const baseRow = canvas.braille ? Math.floor(yDotTop / 4) : yDotTop;
    const letter = letters[index] ?? "?";
    for (const [dCol, dRow] of JITTER_OFFSETS) {
      const col = baseCol + dCol;
      const row = baseRow + dRow;
      const cell = canvas.cells[row]?.[col];
      if (cell && cell.letter === null) {
        cell.letter = letter;
        cell.creator = point.creator ?? null;
        cell.labels = [point.label];
        placed.push({ letter, point, row, col, creator: point.creator ?? null });
        return;
      }
    }
    // No free cell on or around the point: it shares its own cell. That cell
    // and every point in it get the shared marker, so the legend never lists a
    // marker the canvas does not show.
    const shared = canvas.cells[baseRow]?.[baseCol];
    if (!shared) return;
    const creator = point.creator ?? null;
    for (const marker of placed) {
      if (marker.row === baseRow && marker.col === baseCol) marker.letter = OVERFLOW_MARKER;
    }
    shared.letter = OVERFLOW_MARKER;
    if (shared.creator !== creator) shared.creator = null;
    shared.labels.push(point.label);
    placed.push({ letter: OVERFLOW_MARKER, point, row: baseRow, col: baseCol, creator });
  });
  return placed;
}

function styleMarker(
  letter: string,
  creator: string | null,
  outstanding: boolean,
  options: ResolvedOptions,
): string {
  if (!options.ansi) return letter;
  if (!options.colorize || creator === null) {
    return outstanding ? `\x1b[1;4m${letter}\x1b[0m` : letter;
  }
  return colorizeText(letter, creator, outstanding, outstanding);
}

function renderCell(canvas: CanvasState, cell: CellState, options: ResolvedOptions): string {
  if (cell.letter !== null) {
    const outstanding = cell.labels.some((label) => options.outstanding.has(label));
    return styleMarker(cell.letter, cell.creator, outstanding, options);
  }
  if (canvas.braille) {
    return cell.dots > 0 ? String.fromCharCode(BRAILLE_BASE + cell.dots) : " ";
  }
  if (cell.vline && cell.hline) return "+";
  if (cell.vline) return "|";
  if (cell.hline) return "-";
  return cell.dots > 0 ? "." : " ";
}

function writeAt(chars: string[], start: number, text: string): void {
  for (let index = 0; index < text.length; index++) {
    const position = start + index;
    if (position >= 0 && position < chars.length) chars[position] = text[index] ?? "";
  }
}

/**
 * Writes the label `chars` over a row of rendered cells at `start`. Each entry of `cells`
 * is one visible column (a marker may carry its own ANSI codes), so the
 * overwrite never splits an escape sequence. Returns false, writing nothing,
 * when the span is out of range, would hide a marker, or would end flush
 * against one: the cell on either side of the label must be free too. With
 * `dim` the label is wrapped in one faint span, opened in its first cell and
 * closed in its last.
 */
function writeLabel(
  cells: string[],
  row: readonly CellState[],
  start: number,
  chars: string[],
  dim: boolean,
): boolean {
  const end = start + chars.length;
  if (start < 0 || end > cells.length) return false;
  for (let col = start - 1; col <= end; col++) {
    if (row[col]?.letter != null) return false;
  }
  chars.forEach((char, index) => {
    const on = dim && index === 0 ? LABEL_DIM_ON : "";
    const off = dim && index === chars.length - 1 ? LABEL_DIM_OFF : "";
    cells[start + index] = `${on}${char}${off}`;
  });
  return true;
}

/**
 * Corner labels are decoration; markers and the median line are data. Each
 * label names the quadrant on its side of the vertical median line, so it
 * stays on that side; it may end right at the line. A label that would touch a
 * marker slides toward the line, and is left out when no span is free: it
 * never covers a marker, either median line or the other label. The caller
 * skips a row the horizontal median line runs through, where every cell is
 * part of the line. Among coloured markers the labels are faint, so the
 * markers stay the loudest thing on the canvas.
 */
function applyCornerLabels(
  cells: string[],
  row: readonly CellState[],
  canvasWidth: number,
  topRow: boolean,
  medianCol: number | null,
  options: ResolvedOptions,
): void {
  if (canvasWidth < 40) return;
  const [tl, tr, bl, br] = options.cornerLabels;
  const left = [...(topRow ? tl : bl)];
  const right = [...(topRow ? tr : br)];
  const divider = medianCol ?? Math.floor(canvasWidth / 2);
  for (let start = CORNER_GAP; start + left.length <= divider; start++) {
    if (writeLabel(cells, row, start, left, options.colorize)) break;
  }
  for (let start = canvasWidth - right.length - CORNER_GAP; start > divider; start--) {
    if (writeLabel(cells, row, start, right, options.colorize)) break;
  }
}

function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return [];
  const rawStep = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  let step = magnitude;
  for (const factor of [1, 2, 5, 10]) {
    if (rawStep <= factor * magnitude) {
      step = factor * magnitude;
      break;
    }
  }
  const ticks: number[] = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-6; value += step) {
    ticks.push(value);
  }
  return ticks;
}

function logTicks(min: number, max: number): number[] {
  if (min <= 0 || max <= 0) return [];
  const ticks: number[] = [];
  const minExp = Math.floor(Math.log10(min));
  const maxExp = Math.ceil(Math.log10(max));
  for (let exponent = minExp; exponent <= maxExp; exponent++) {
    for (const multiplier of [1, 2, 5]) {
      const value = multiplier * 10 ** exponent;
      if (value >= min * 0.85 && value <= max * 1.15) ticks.push(value);
    }
  }
  return ticks;
}

function computeYTickRows(points: PlotPoint[], options: ResolvedOptions, layout: Layout): TickRow[] {
  const values = points.map((point) => point.y);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const rows: TickRow[] = [];
  const used = new Set<number>();
  // Equal values (a single point) leave no range to step through: label the value.
  const ticks = max > min ? niceTicks(min, max, 6) : [min];
  for (const tick of ticks) {
    const yDot = clampDot(layout.yToDotTop(tick), layout.canvas.heightDots - 1);
    const row = layout.canvas.braille ? Math.floor(yDot / 4) : yDot;
    if (used.has(row)) continue;
    used.add(row);
    rows.push({ row, label: options.yFormat(tick) });
  }
  return rows;
}

function computeXTickCols(points: PlotPoint[], options: ResolvedOptions, layout: Layout): TickCol[] {
  const values = points.map((point) => point.x);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const lastDot = layout.canvas.widthDots - 1;
  // A tick outside the drawn range is not moved onto the edge column, where
  // it would sit under a value it does not have.
  const onAxis = (tick: number): boolean => {
    const dot = layout.xToDot(tick);
    return dot >= -0.5 && dot <= lastDot + 0.5;
  };
  let ticks = (options.logX ? logTicks(min, max) : niceTicks(min, max, 4))
    .filter(onAxis)
    .map((tick) => ({ tick, label: options.xFormat(tick) }));
  // A range too narrow for two 1/2/5 ticks gets even steps over the range
  // itself, labelled with the decimals that step needs. Five steps: the step
  // is then at most half the range, so at least two ticks fall inside it.
  if (options.logX && ticks.length < 2) {
    const steps = max > min ? niceTicks(min, max, 5).filter(onAxis) : [min];
    const step = steps.length > 1 ? (steps[1] ?? 0) - (steps[0] ?? 0) : 0;
    if (steps.length > ticks.length) {
      ticks = steps.map((tick) => ({ tick, label: stepLabel(options.xFormat, tick, step) }));
    }
  }
  const cols: TickCol[] = [];
  const used = new Set<number>();
  for (const { tick, label } of ticks) {
    const xDot = clampDot(layout.xToDot(tick), lastDot);
    const col = layout.canvas.braille ? Math.floor(xDot / 2) : xDot;
    if (used.has(col)) continue;
    used.add(col);
    cols.push({ col, label });
  }
  return cols;
}

/**
 * A tick label precise enough for its step: `format`'s unit prefix ("$") and
 * the value with the decimals of `step`, so $2.35 between $2.3 and $2.4 is not
 * rounded onto a neighbour. With no step (a single tick) it is `format(value)`.
 */
function stepLabel(format: (value: number) => string, value: number, step: number): string {
  const formatted = format(value);
  if (!(step > 0)) return formatted;
  const prefix = /^[^\d-]*/.exec(formatted)?.[0] ?? "";
  // The epsilon keeps a step of 0.1 that arrives as 0.0999… at one decimal.
  const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
  return `${prefix}${trimTrailingZeros(value.toFixed(decimals))}`;
}

function gutterWidthFor(labels: string[]): number {
  return Math.max(5, ...labels.map((label) => label.length + 2));
}

function truncate(text: string, width: number): string {
  return text.length > width ? text.slice(0, width) : text;
}

/** Like `truncate`, but the last cell kept is an ellipsis: the cut is visible. */
function truncateName(text: string, width: number): string {
  if (text.length <= width) return text;
  return width > 0 ? `${text.slice(0, width - 1)}…` : "";
}

/**
 * Width of the legend's model column: the longest plotted label, so that two
 * slugs with a long common start stay apart, but at least the `legendWidth`
 * share and at most what `maxWidth` leaves beside the canvas.
 */
function legendModelWidth(
  placed: PlacedMarker[],
  options: ResolvedOptions,
  gutterWidth: number,
): number {
  const base = options.legendWidth - 2 - LEGEND_X_WIDTH - 1 - LEGEND_Y_WIDTH;
  const longest = Math.max(0, ...placed.map((marker) => marker.point.label.length));
  // A legend row is: star, marker, blank, name, x, blank, y.
  const beside = 3 + LEGEND_X_WIDTH + 1 + LEGEND_Y_WIDTH;
  const legendCol = gutterWidth + 1 + options.width + LEGEND_GAP.length;
  const room = options.maxWidth === null ? longest : options.maxWidth - legendCol - beside;
  return Math.max(base, Math.min(longest, room));
}

const LEGEND_HEADER_BOLD_ON = "\x1b[1m";
const LEGEND_HEADER_BOLD_OFF = "\x1b[22m";

function formatLegendHeaderCol(
  label: string,
  field: LegendSortField,
  active: LegendSortField,
  asc: boolean,
  width: number,
  alignStart: boolean,
  ansi: boolean,
): string {
  const isActive = field === active;
  const text = isActive ? `${label}${asc ? "↑" : "↓"}` : label;
  const padded = alignStart ? text.padEnd(width) : text.padStart(width);
  return isActive && ansi ? `${LEGEND_HEADER_BOLD_ON}${padded}${LEGEND_HEADER_BOLD_OFF}` : padded;
}

function legendHeader(options: ResolvedOptions, modelWidth: number): string {
  const modelCol = formatLegendHeaderCol(
    "model",
    "model",
    options.legendSort,
    options.legendSortAsc,
    modelWidth,
    true,
    options.ansi,
  );
  const xCol = formatLegendHeaderCol("x", "x", options.legendSort, options.legendSortAsc, LEGEND_X_WIDTH, false, options.ansi);
  const yCol = formatLegendHeaderCol("y", "y", options.legendSort, options.legendSortAsc, LEGEND_Y_WIDTH, false, options.ansi);
  // Same columns as a legend line: star, marker, blank, model, x, y.
  return ` # ${modelCol}${xCol} ${yCol}`;
}

function legendLine(marker: PlacedMarker, options: ResolvedOptions, modelWidth: number): string {
  const label = truncateName(marker.point.label, modelWidth);
  const x = options.xFormat(marker.point.x);
  const y = options.yFormat(marker.point.y);
  const outstanding = options.outstanding.has(marker.point.label);
  const markerText = styleMarker(marker.letter, marker.creator, outstanding, options);
  const prefix = outstanding ? "★" : " ";
  return `${prefix}${markerText} ${label.padEnd(modelWidth)}${truncate(x, LEGEND_X_WIDTH).padStart(LEGEND_X_WIDTH)} ${truncate(y, LEGEND_Y_WIDTH).padStart(LEGEND_Y_WIDTH)}`;
}

function sortLegendMarkers(
  placed: PlacedMarker[],
  sort: LegendSortField,
  asc: boolean,
): PlacedMarker[] {
  const compareNum = (left: number, right: number): number => (asc ? left - right : right - left);
  return [...placed].sort((left, right) => {
    switch (sort) {
      case "x":
        return (
          compareNum(left.point.x, right.point.x) ||
          compareNum(left.point.y, right.point.y) ||
          left.point.label.localeCompare(right.point.label)
        );
      case "model": {
        const byName = left.point.label.localeCompare(right.point.label);
        return asc ? byName : -byName;
      }
      case "y":
      default:
        return (
          compareNum(left.point.y, right.point.y) ||
          compareNum(left.point.x, right.point.x) ||
          left.point.label.localeCompare(right.point.label)
        );
    }
  });
}

function clampLegendOffset(offset: number, total: number, pageSize: number): number {
  if (total <= pageSize) return 0;
  return Math.max(0, Math.min(offset, total - pageSize));
}

function legendLinesFor(
  placed: PlacedMarker[],
  options: ResolvedOptions,
  modelWidth: number,
): string[] {
  const lines: string[] = [];
  const limit = options.height;
  const pageSize = Math.max(1, limit - 2);
  const sorted = sortLegendMarkers(placed, options.legendSort, options.legendSortAsc);
  if (options.fullLegend) {
    return sorted.map((marker) => legendLine(marker, options, modelWidth));
  }
  const offset = clampLegendOffset(options.legendOffset, sorted.length, pageSize);
  const page = sorted.slice(offset, offset + pageSize);
  page.forEach((marker) => {
    lines.push(legendLine(marker, options, modelWidth));
  });
  const remainingBelow = sorted.length - offset - page.length;
  const remainingAbove = offset;
  if (remainingBelow > 0 || remainingAbove > 0) {
    const parts: string[] = [];
    if (remainingAbove > 0) parts.push(`↑${remainingAbove}`);
    if (remainingBelow > 0) parts.push(`↓${remainingBelow}`);
    lines.push(`… ${parts.join(" · ")} more`);
  }
  while (lines.length < limit) lines.push("");
  return lines;
}

function topBorder(
  options: ResolvedOptions,
  gutterWidth: number,
  legendHeaderText: string,
): string {
  // The canvas rows have no side borders, so the corners sit over its first
  // and last cell, as the bottom border's do.
  const chars = Array.from({ length: options.width }, () => "─");
  chars[0] = "┌";
  chars[options.width - 1] = "┐";
  const border = chars.join("");
  return `${" ".repeat(gutterWidth)} ${border}${legendHeaderText.length > 0 ? `${LEGEND_GAP}${legendHeaderText}` : ""}`;
}

function bottomBorder(options: ResolvedOptions, gutterWidth: number, xTicks: TickCol[]): string {
  const chars = Array.from({ length: options.width }, () => "─");
  for (const tick of xTicks) chars[tick.col] = "┴";
  // The corners stay corners, also under a tick on the first or last column.
  chars[0] = "└";
  chars[options.width - 1] = "┘";
  return `${" ".repeat(gutterWidth)} ${chars.join("")}`;
}

function xTickLabelLine(options: ResolvedOptions, gutterWidth: number, xTicks: TickCol[]): string {
  const chars = Array.from({ length: options.width }, () => " ");
  const placed: Array<{ start: number; end: number }> = [];
  for (const tick of xTicks) {
    const label = tick.label;
    // Centred under its tick, moved in at either edge so that it still fits.
    const centred = tick.col - Math.floor(label.length / 2);
    let start = Math.max(0, Math.min(centred, options.width - label.length));
    let end = start + label.length - 1;
    for (const prior of placed) {
      if (start <= prior.end + 1) {
        start = prior.end + 2;
        end = start + label.length - 1;
      }
    }
    if (end >= options.width) continue;
    writeAt(chars, start, label);
    placed.push({ start, end });
  }
  return `${" ".repeat(gutterWidth)} ${chars.join("")}`;
}

function statsLine(
  plotted: number,
  total: number,
  stats: QuadrantStats,
  options: ResolvedOptions,
): string {
  const xMedian = stats.medianX === null ? "—" : options.xFormat(stats.medianX);
  const yMedian = stats.medianY === null ? "—" : options.yFormat(stats.medianY);
  const highlight =
    options.outstanding.size > 0 ? `  ★ ${options.outstanding.size} outstanding` : "";
  return `n=${plotted}/${total}  median ${options.xLabel}: ${xMedian}  median ${options.yLabel}: ${yMedian}${highlight}`;
}

export function quadrantStats(points: PlotPoint[], options: QuadrantPlotOptions = {}): QuadrantStats {
  const resolved = resolveOptions(options);
  const valid = validPoints(points, resolved);
  return {
    medianX: median(valid.map((point) => point.x)),
    medianY: median(valid.map((point) => point.y)),
  };
}

export function renderQuadrantDetailed(
  points: PlotPoint[],
  options: QuadrantPlotOptions = {},
): QuadrantRenderResult {
  const resolved = resolveOptions(options);
  const valid = validPoints(points, resolved);
  if (valid.length === 0) {
    return {
      text: "(no plottable points)",
      stats: { medianX: null, medianY: null },
      placed: [],
      plotted: 0,
      legend: { total: 0, offset: 0, pageSize: 0, sort: resolved.legendSort, sortAsc: resolved.legendSortAsc },
    };
  }
  const layout = buildLayout(valid, resolved);
  drawMedianLines(layout.canvas, layout.medianXDot, layout.medianYDotTop);
  const placed = placeMarkers(layout.canvas, layout, valid);
  const stats: QuadrantStats = {
    medianX: median(valid.map((point) => point.x)),
    medianY: median(valid.map((point) => point.y)),
  };

  const lines: string[] = [];
  if (resolved.title !== "") {
    lines.push(resolved.title);
    lines.push("");
  }

  const yTicks = computeYTickRows(valid, resolved, layout);
  const xTicks = computeXTickCols(valid, resolved, layout);
  const gutterWidth = gutterWidthFor(yTicks.map((tick) => tick.label));
  const modelWidth = legendModelWidth(placed, resolved, gutterWidth);
  const legendLines = legendLinesFor(placed, resolved, modelWidth);
  const cornerRows = new Set([0, resolved.height - 1]);
  const medianCol =
    layout.medianXDot === null
      ? null
      : layout.canvas.braille
        ? Math.floor(layout.medianXDot / 2)
        : layout.medianXDot;
  const medianRow =
    layout.medianYDotTop === null
      ? null
      : layout.canvas.braille
        ? Math.floor(layout.medianYDotTop / 4)
        : layout.medianYDotTop;
  const canvasRows = layout.canvas.cells.map((row) =>
    row.map((cell) => renderCell(layout.canvas, cell, resolved)),
  );

  lines.push(topBorder(resolved, gutterWidth, legendHeader(resolved, modelWidth)));
  for (let row = 0; row < resolved.height; row++) {
    const cells = canvasRows[row] ?? [];
    if (cornerRows.has(row) && row !== medianRow) {
      const cellRow = layout.canvas.cells[row] ?? [];
      applyCornerLabels(cells, cellRow, resolved.width, row === 0, medianCol, resolved);
    }
    const tick = yTicks.find((entry) => entry.row === row);
    const gutter = (tick?.label ?? "").padStart(gutterWidth);
    const legend = legendLines[row] ?? "";
    const line = `${gutter} ${cells.join("")}${legend.length > 0 ? `${LEGEND_GAP}${legend}` : ""}`;
    lines.push(line.trimEnd());
  }
  // A full legend longer than the canvas runs on in its own column: beside
  // the bottom border and the tick labels, then on lines of their own.
  const legendCol = gutterWidth + 1 + resolved.width + LEGEND_GAP.length;
  const besideLegend = (line: string, index: number): string => {
    const legend = resolved.fullLegend ? (legendLines[index] ?? "") : "";
    return legend.length > 0 ? `${line.padEnd(legendCol)}${legend}` : line.trimEnd();
  };
  lines.push(besideLegend(bottomBorder(resolved, gutterWidth, xTicks), resolved.height));
  lines.push(besideLegend(xTickLabelLine(resolved, gutterWidth, xTicks), resolved.height + 1));
  for (let index = resolved.height + 2; index < legendLines.length; index++) {
    lines.push(besideLegend("", index));
  }
  lines.push(statsLine(placed.length, resolved.total ?? points.length, stats, resolved));

  const legendPageSize = Math.max(1, resolved.height - 2);
  const legendSorted = sortLegendMarkers(placed, resolved.legendSort, resolved.legendSortAsc);
  const legendOffset = clampLegendOffset(resolved.legendOffset, legendSorted.length, legendPageSize);

  return {
    text: lines.join("\n"),
    stats,
    placed,
    plotted: placed.length,
    legend: {
      total: legendSorted.length,
      offset: legendOffset,
      pageSize: legendPageSize,
      sort: resolved.legendSort,
      sortAsc: resolved.legendSortAsc,
    },
  };
}

export function renderQuadrant(points: PlotPoint[], options: QuadrantPlotOptions = {}): string {
  return renderQuadrantDetailed(points, options).text;
}

export function legendPageEnd(offset: number, pageSize: number, total: number): number {
  return Math.min(total, offset + pageSize);
}

export interface ModelsPlotOptions {
  y?: YField;
  x?: XField;
  top?: number;
  sortBy?: SortField;
  /**
   * The dataset's `valueFloor`, for `sortBy: "value"`. Pass it when `models`
   * is a filtered subset; defaults to the floor of the models given.
   */
  valueFloor?: number | null;
  logX?: boolean;
  ascii?: boolean;
  colorize?: boolean;
  ansi?: boolean;
  width?: number;
  height?: number;
  /** Columns available for a whole line; see `QuadrantPlotOptions.maxWidth`. */
  maxWidth?: number;
  title?: string;
  pinSlugs?: string[];
  pinFill?: boolean;
  legendOffset?: number;
  legendSort?: LegendSortField;
  legendSortAsc?: boolean;
  /** A legend row for every plotted point; see `QuadrantPlotOptions.fullLegend`. */
  fullLegend?: boolean;
}

export interface ModelPointInfo {
  points: PlotPoint[];
  total: number;
  plotted: number;
  omitted: number;
  yLabel: string;
  xLabel: string;
  cornerLabels: [string, string, string, string];
  title: string;
  outstanding: Set<string>;
}

interface YFieldSpec {
  label: string;
  high: string;
  low: string;
  value: (model: FreeModel) => number | null;
}

const Y_FIELD_SPECS: Record<YField, YFieldSpec> = {
  intelligence: {
    label: "Intelligence Index",
    high: "smart",
    low: "weaker",
    value: intelligenceIndex,
  },
  engineering: {
    label: "Engineering Index",
    high: "strong",
    low: "weaker",
    value: engineeringIndex,
  },
  speed: {
    label: "speed (tok/s)",
    high: "fast",
    low: "slow",
    value: (model) => model.performance_v3.mean_output_tokens_per_second,
  },
};

const OUTPUT_X_LABEL = "$/1M output tokens";
const TASK_COST_X_LABEL = "cost per task (USD)";

function xLabelFor(field: XField): string {
  return field === "task_cost" ? TASK_COST_X_LABEL : OUTPUT_X_LABEL;
}

function xValueFor(model: FreeModel, field: XField): number | null {
  return field === "task_cost" ? costPerTask(model) : model.pricing.price_1m_output_tokens;
}

function sortValue(sortBy: SortField, model: FreeModel, floor: number | null): number | null {
  if (sortBy === "value") return modelValue(model, floor);
  return Y_FIELD_SPECS[sortBy].value(model);
}

export function modelsToPoints(models: FreeModel[], options: ModelsPlotOptions = {}): ModelPointInfo {
  const yField = options.y ?? "intelligence";
  const xField = options.x ?? "task_cost";
  const spec = Y_FIELD_SPECS[yField];
  const sortBy = options.sortBy ?? "value";
  const floor = options.valueFloor !== undefined ? options.valueFloor : valueFloor(models);
  const top = options.top ?? 25;
  const logX = options.logX ?? true;
  const xLabel = xLabelFor(xField);

  const candidates = models
    .map((model) => ({
      model,
      x: xValueFor(model, xField),
      y: spec.value(model),
    }))
    .filter(
      (candidate): candidate is { model: FreeModel; x: number; y: number } =>
        candidate.x !== null &&
        candidate.y !== null &&
        Number.isFinite(candidate.x) &&
        Number.isFinite(candidate.y) &&
        // A $0 price (a free model) has no place on a log axis.
        (!logX || candidate.x > 0),
    );
  const omitted = models.length - candidates.length;

  const sorted = [...candidates].sort((a, b) => {
    const aValue = sortValue(sortBy, a.model, floor);
    const bValue = sortValue(sortBy, b.model, floor);
    if (aValue !== null && bValue !== null && aValue !== bValue) return bValue - aValue;
    // Models without a sort value (below the value floor) go after those with one.
    if (aValue === null && bValue !== null) return 1;
    if (aValue !== null && bValue === null) return -1;
    return b.y - a.y || a.x - b.x;
  });

  const pinSlugs = options.pinSlugs ?? [];
  let selected = sorted.slice(0, top);
  if (pinSlugs.length > 0) {
    const pinSet = new Set(pinSlugs);
    const pinned = pinSlugs
      .map((slug) => sorted.find((candidate) => candidate.model.slug === slug))
      .filter((candidate): candidate is (typeof sorted)[number] => candidate !== undefined);
    if (options.pinFill ?? true) {
      const filler = sorted.filter((candidate) => !pinSet.has(candidate.model.slug));
      selected = [...pinned, ...filler].slice(0, top);
    } else {
      selected = pinned.slice(0, top);
    }
  }

  const points: PlotPoint[] = selected.map((candidate) => ({
    label: candidate.model.slug,
    x: candidate.x,
    y: candidate.y,
    creator: candidate.model.model_creator.name,
  }));
  const outstanding = computeOutstanding(points, { logX }).outstanding;

  const cornerLabels: [string, string, string, string] = [
    `cheap + ${spec.high}`,
    `pricey + ${spec.high}`,
    `cheap + ${spec.low}`,
    `pricey + ${spec.low}`,
  ];
  return {
    points,
    total: models.length,
    plotted: points.length,
    omitted,
    yLabel: spec.label,
    xLabel,
    cornerLabels,
    title: options.title ?? `${spec.label} vs ${xLabel}${logX ? " (log)" : ""}`,
    outstanding,
  };
}

/** Two significant figures below ten cents, so a $0.0051 task is not "$0.01". */
function formatPlotX(value: number): string {
  if (value > 0 && value < 0.1) return `$${toSignificant(value, 2)}`;
  return `$${compactNumber(value)}`;
}

export function renderModelsQuadrant(
  models: FreeModel[],
  options: ModelsPlotOptions = {},
): { text: string; legend: LegendPageInfo } {
  const info = modelsToPoints(models, options);
  const result = renderQuadrantDetailed(info.points, {
    width: options.width ?? 60,
    height: options.height ?? 24,
    title: info.title,
    xLabel: info.xLabel,
    yLabel: info.yLabel,
    logX: options.logX ?? true,
    ascii: options.ascii ?? false,
    colorize: options.colorize ?? false,
    ...(options.ansi !== undefined ? { ansi: options.ansi } : {}),
    ...(options.maxWidth !== undefined ? { maxWidth: options.maxWidth } : {}),
    cornerLabels: info.cornerLabels,
    outstanding: info.outstanding,
    total: info.total,
    xFormat: formatPlotX,
    ...(options.legendOffset !== undefined ? { legendOffset: options.legendOffset } : {}),
    ...(options.legendSort !== undefined ? { legendSort: options.legendSort } : {}),
    ...(options.legendSortAsc !== undefined ? { legendSortAsc: options.legendSortAsc } : {}),
    ...(options.fullLegend !== undefined ? { fullLegend: options.fullLegend } : {}),
  });
  return { text: result.text, legend: result.legend };
}
