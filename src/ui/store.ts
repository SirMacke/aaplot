import { useSyncExternalStore } from "react";
import type { ArenaEntry, FreeModel, RateLimit, MediaArenaKind } from "../api/schemas.js";
import type { ModelSortField } from "../core/models-table.js";
import type { StaleReason } from "../core/data.js";
import type { YField, XField, LegendSortField } from "../render/plot.js";

export type TabId = "models" | "plot" | "compare" | "media";
export type Screen = "loading" | "onboarding" | "main" | "error";

export interface ModelsData {
  models: FreeModel[];
  rateLimit: RateLimit | null;
  indexVersion: number | null;
  storedAt: number | null;
  fromCache: boolean;
  stale: boolean;
  /** Why the models are stale; null when they are not. */
  staleReason: StaleReason | null;
  cacheWriteError: Error | null;
  arenas: Partial<Record<MediaArenaKind, ArenaEntry[]>>;
  arenaStaleReasons: Partial<Record<MediaArenaKind, StaleReason | null>>;
}

export interface ModelFilters {
  query: string;
  creator: string | null;
  minQuality: number | null;
  maxCost: number | null;
  cheap: boolean;
}

export interface AppState {
  screen: Screen;
  tab: TabId;
  helpOpen: boolean;
  demo: boolean;
  offline: boolean;
  ascii: boolean;
  apiKey: string | null;
  error: string | null;
  data: ModelsData;
  filters: ModelFilters;
  sort: ModelSortField;
  sortAsc: boolean;
  selectedIndex: number;
  detailOpen: boolean;
  searchOpen: boolean;
  plotY: YField;
  plotX: XField;
  plotLegendOffset: number;
  plotLegendSort: LegendSortField;
  plotLegendSortAsc: boolean;
  plotPins: string[];
  plotPinFill: boolean;
  presetInputOpen: boolean;
  presetInput: string;
  presetListOpen: boolean;
  mediaArena: MediaArenaKind;
  mediaSelectedIndex: number;
  compareOffset: number;
}

export const initialModelsData: ModelsData = {
  models: [],
  rateLimit: null,
  indexVersion: null,
  storedAt: null,
  fromCache: false,
  stale: false,
  staleReason: null,
  cacheWriteError: null,
  arenas: {},
  arenaStaleReasons: {},
};

export const initialFilters: ModelFilters = {
  query: "",
  creator: null,
  minQuality: null,
  maxCost: null,
  cheap: false,
};

const initialState: AppState = {
  screen: "loading",
  tab: "models",
  helpOpen: false,
  demo: false,
  offline: false,
  ascii: false,
  apiKey: null,
  error: null,
  data: initialModelsData,
  filters: initialFilters,
  sort: "release",
  sortAsc: false,
  selectedIndex: 0,
  detailOpen: false,
  searchOpen: false,
  plotY: "intelligence",
  plotX: "task_cost",
  plotLegendOffset: 0,
  plotLegendSort: "y",
  plotLegendSortAsc: false,
  plotPins: [],
  plotPinFill: true,
  presetInputOpen: false,
  presetInput: "",
  presetListOpen: false,
  mediaArena: "tts",
  mediaSelectedIndex: 0,
  compareOffset: 0,
};

let state: AppState = initialState;
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(partial: Partial<AppState>): void {
  let changed = false;
  for (const key of Object.keys(partial) as (keyof AppState)[]) {
    if (!Object.is(state[key], partial[key])) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  state = { ...state, ...partial };
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetState(): void {
  state = {
    ...initialState,
    data: { ...initialModelsData },
    filters: { ...initialFilters },
    sort: "release",
    sortAsc: false,
    selectedIndex: 0,
    detailOpen: false,
    searchOpen: false,
    plotY: "intelligence",
    plotX: "task_cost",
    plotLegendOffset: 0,
    plotLegendSort: "y",
    plotLegendSortAsc: false,
    plotPins: [],
    plotPinFill: true,
    presetInputOpen: false,
    presetInput: "",
    presetListOpen: false,
    mediaArena: "tts",
    mediaSelectedIndex: 0,
    compareOffset: 0,
  };
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState);
}
