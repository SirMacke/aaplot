import { PlotPinStore, type PlotPresetsData } from "../core/plot-pins.js";
import { getConfigPaths } from "../core/config.js";
import { getState, setState } from "./store.js";

let pinStore: PlotPinStore | null = null;

// Demo models are made up, so demo mode never reads or writes the user's files:
// its pins live in the app state and its presets here, until the demo is closed.
let demoPresets: PlotPresetsData = {};

export function getPlotPinStore(): PlotPinStore {
  if (pinStore === null) pinStore = new PlotPinStore(getConfigPaths().config);
  return pinStore;
}

/** Callers do not wait for a save, so a failed one is shown in the app instead of ending it. */
async function reportFailure(write: Promise<void>): Promise<void> {
  try {
    await write;
  } catch (error) {
    setState({ error: `could not save: ${error instanceof Error ? error.message : String(error)}` });
  }
}

export async function loadSavedPlotPins(): Promise<void> {
  if (getState().demo) return;
  const saved = await getPlotPinStore().readPins();
  if (saved === null) return;
  // Axes stay at intel vs cost per task on launch; presets still restore their own.
  setState({ plotPins: saved.slugs });
}

export async function persistPlotPins(): Promise<void> {
  const state = getState();
  if (state.demo) return;
  await reportFailure(
    getPlotPinStore().writePins({
      slugs: state.plotPins,
      yField: state.plotY,
      xField: state.plotX,
      savedAt: new Date().toISOString(),
    }),
  );
}

export async function loadPlotPresets(): Promise<PlotPresetsData> {
  return getState().demo ? { ...demoPresets } : getPlotPinStore().readPresets();
}

export async function savePlotPreset(name: string): Promise<void> {
  const trimmed = name.trim();
  if (trimmed === "") return;
  const state = getState();
  const presets = await loadPlotPresets();
  presets[trimmed] = { slugs: state.plotPins, y: state.plotY, x: state.plotX };
  if (state.demo) {
    demoPresets = presets;
    return;
  }
  await reportFailure(getPlotPinStore().writePresets(presets));
  await persistPlotPins();
}

export async function applyPlotPreset(name: string, presets: PlotPresetsData): Promise<void> {
  const preset = presets[name];
  if (preset === undefined) return;
  setState({
    plotPins: preset.slugs,
    ...(preset.y !== undefined ? { plotY: preset.y } : {}),
    ...(preset.x !== undefined ? { plotX: preset.x } : {}),
    presetListOpen: false,
  });
  await persistPlotPins();
}
