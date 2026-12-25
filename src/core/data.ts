import { ApiClient, ApiError, type ArenaResult, type FreeModelsResult } from "../api/client.js";
import { FREE_MODELS_PATH, mediaArenaPaths, type MediaArenaKind, type RateLimit } from "../api/schemas.js";
import { FileCache, type CachedValue } from "./cache.js";

/** Why cached data past its age limit was served, or a forced refresh was not done. */
export type StaleReason =
  /** Offline mode was asked for. */
  | { kind: "offline" }
  /** The daily quota is used up until `resetsAt` (epoch milliseconds). */
  | { kind: "quota"; resetsAt: number }
  /** The fetch failed: an `ApiError` for a rejected key, a changed API or no network. */
  | { kind: "error"; error: Error };

export interface ModelsSnapshot {
  models: FreeModelsResult["models"];
  rateLimit: RateLimit | null;
  indexVersion: number;
  storedAt: number;
  fromCache: boolean;
  stale: boolean;
  /** Set exactly when `stale` is true. */
  staleReason: StaleReason | null;
  /** The data was fetched but could not be saved, so the next run fetches it again. */
  cacheWriteError: Error | null;
  arenas: Partial<Record<MediaArenaKind, ArenaResult["entries"]>>;
}

export interface ArenaSnapshot {
  entries: ArenaResult["entries"];
  rateLimit: RateLimit | null;
  fromCache: boolean;
  staleReason: StaleReason | null;
  cacheWriteError: Error | null;
}

interface Loaded<T> {
  data: T;
  storedAt: number;
  fromCache: boolean;
  staleReason: StaleReason | null;
  cacheWriteError: Error | null;
}

export interface DataServiceOptions {
  apiKey: string;
  cache: FileCache;
  client?: ApiClient;
  fetchFn?: typeof fetch;
  sleepFn?: (milliseconds: number) => Promise<void>;
  baseUrl?: string;
  offline?: boolean;
  now?: () => number;
}

export class DataService {
  private readonly cache: FileCache;
  private readonly client: ApiClient;
  private readonly offline: boolean;
  private readonly now: () => number;

  constructor(options: DataServiceOptions) {
    this.cache = options.cache;
    this.offline = options.offline ?? false;
    this.now = options.now ?? Date.now;
    this.client =
      options.client ??
      new ApiClient({
        apiKey: options.apiKey,
        ...(options.fetchFn !== undefined ? { fetchFn: options.fetchFn } : {}),
        ...(options.sleepFn !== undefined ? { sleepFn: options.sleepFn } : {}),
        ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
      });
  }

  async loadArena(
    kind: MediaArenaKind,
    options: { force?: boolean } = {},
  ): Promise<ArenaSnapshot> {
    const loaded = await this.load(mediaArenaPaths[kind], () => this.client.getArena(kind), {
      force: options.force ?? false,
      offlineMessage: "offline and no cached arena data",
    });
    return {
      entries: loaded.data.entries,
      rateLimit: loaded.data.rateLimit,
      fromCache: loaded.fromCache,
      staleReason: loaded.staleReason,
      cacheWriteError: loaded.cacheWriteError,
    };
  }

  async loadModels(options: { force?: boolean } = {}): Promise<ModelsSnapshot> {
    const loaded = await this.load(FREE_MODELS_PATH, () => this.client.getFreeModels(), {
      force: options.force ?? false,
      offlineMessage: "offline and no cached data",
    });
    return {
      models: loaded.data.models,
      rateLimit: loaded.data.rateLimit,
      indexVersion: loaded.data.intelligenceIndexVersion,
      storedAt: loaded.storedAt,
      fromCache: loaded.fromCache,
      stale: loaded.staleReason !== null,
      staleReason: loaded.staleReason,
      cacheWriteError: loaded.cacheWriteError,
      arenas: {},
    };
  }

  private async load<T extends { rateLimit: RateLimit | null }>(
    key: string,
    fetchData: () => Promise<T>,
    options: { force: boolean; offlineMessage: string },
  ): Promise<Loaded<T>> {
    const cached = await this.cache.get<T>(key);
    const fromCache = (entry: CachedValue<T>, staleReason: StaleReason | null): Loaded<T> => ({
      data: entry.data,
      storedAt: entry.storedAt,
      fromCache: true,
      staleReason,
      cacheWriteError: null,
    });
    if (!options.force && cached !== null && cached.fresh) return fromCache(cached, null);
    if (this.offline) {
      if (cached !== null) return fromCache(cached, { kind: "offline" });
      throw new ApiError(options.offlineMessage, "network");
    }
    if (cached !== null && cached.rateLimit !== null && cached.rateLimit.remaining <= 0) {
      // The count is only true until the window it belongs to resets.
      const resetsAt = cached.rateLimit.reset * 1000;
      if (this.now() < resetsAt) return fromCache(cached, { kind: "quota", resetsAt });
    }
    let data: T;
    try {
      data = await fetchData();
    } catch (error) {
      if (cached !== null) return fromCache(cached, { kind: "error", error: toError(error) });
      throw error;
    }
    let cacheWriteError: Error | null = null;
    try {
      await this.cache.set(key, data, data.rateLimit);
    } catch (error) {
      cacheWriteError = toError(error);
    }
    return { data, storedAt: this.now(), fromCache: false, staleReason: null, cacheWriteError };
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
