import { readFile } from "node:fs/promises";
import path from "node:path";
import { X_FIELDS, Y_FIELDS, type XField, type YField } from "../render/plot.js";
import { writePrivateFile } from "./atomic-write.js";

export const PLOT_PINS_FILE = "plot-pins.json";
export const PLOT_PRESETS_FILE = "plot-presets.json";
export const MAX_PLOT_PINS = 25;

export interface PlotPinsData {
  slugs: string[];
  yField?: YField;
  xField?: XField;
  savedAt: string;
}

export interface PlotPreset {
  slugs: string[];
  y?: YField;
  x?: XField;
}

export type PlotPresetsData = Record<string, PlotPreset>;

/**
 * Axes saved by 0.0.3 can name fields that no longer exist. The Coding and
 * Agentic indexes were retired with Intelligence Index v5 and the X axis moved
 * from index-run cost to cost per task, so those map to their successors;
 * anything else unknown is dropped and the plot keeps its current axis.
 */
export function savedYField(value: unknown): YField | undefined {
  if (value === "coding") return "engineering";
  if (value === "agentic") return "intelligence";
  return Y_FIELDS.find((field) => field === value);
}

export function savedXField(value: unknown): XField | undefined {
  if (value === "index_run_cost") return "task_cost";
  return X_FIELDS.find((field) => field === value);
}

export function normalizePlotPins(slugs: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const slug of slugs) {
    if (slug === "" || seen.has(slug)) continue;
    seen.add(slug);
    normalized.push(slug);
    if (normalized.length >= MAX_PLOT_PINS) break;
  }
  return normalized;
}

export function togglePlotPin(pins: string[], slug: string): string[] {
  if (pins.includes(slug)) return pins.filter((entry) => entry !== slug);
  return normalizePlotPins([...pins, slug]);
}

export class PlotPinStore {
  private lastWrite: Promise<void> = Promise.resolve();

  constructor(private readonly configDir: string) {}

  /** One write at a time, so quick key presses end on the newest state. */
  private write(file: string, data: unknown): Promise<void> {
    const text = `${JSON.stringify(data, null, 2)}\n`;
    const done = this.lastWrite.then(() => writePrivateFile(file, text));
    this.lastWrite = done.catch(() => {});
    return done;
  }

  private pinsPath(): string {
    return path.join(this.configDir, PLOT_PINS_FILE);
  }

  private presetsPath(): string {
    return path.join(this.configDir, PLOT_PRESETS_FILE);
  }

  async readPins(): Promise<PlotPinsData | null> {
    try {
      const raw = JSON.parse(await readFile(this.pinsPath(), "utf8")) as PlotPinsData;
      if (!Array.isArray(raw.slugs)) return null;
      const yField = savedYField(raw.yField);
      const xField = savedXField(raw.xField);
      return {
        slugs: normalizePlotPins(raw.slugs.filter((slug) => typeof slug === "string")),
        savedAt: typeof raw.savedAt === "string" ? raw.savedAt : new Date().toISOString(),
        ...(yField !== undefined ? { yField } : {}),
        ...(xField !== undefined ? { xField } : {}),
      };
    } catch {
      return null;
    }
  }

  async writePins(data: PlotPinsData): Promise<void> {
    const payload: PlotPinsData = {
      slugs: normalizePlotPins(data.slugs),
      savedAt: data.savedAt,
      ...(data.yField !== undefined ? { yField: data.yField } : {}),
      ...(data.xField !== undefined ? { xField: data.xField } : {}),
    };
    await this.write(this.pinsPath(), payload);
  }

  async readPresets(): Promise<PlotPresetsData> {
    try {
      const raw = JSON.parse(await readFile(this.presetsPath(), "utf8")) as PlotPresetsData;
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
      const presets: PlotPresetsData = {};
      for (const [name, preset] of Object.entries(raw)) {
        if (!Array.isArray(preset?.slugs)) continue;
        const y = savedYField(preset.y);
        const x = savedXField(preset.x);
        presets[name] = {
          slugs: normalizePlotPins(preset.slugs.filter((slug) => typeof slug === "string")),
          ...(y !== undefined ? { y } : {}),
          ...(x !== undefined ? { x } : {}),
        };
      }
      return presets;
    } catch {
      return {};
    }
  }

  async writePresets(data: PlotPresetsData): Promise<void> {
    await this.write(this.presetsPath(), data);
  }
}
