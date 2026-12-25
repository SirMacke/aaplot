import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError, type ArenaResult, type FreeModelsResult } from "../../src/api/client.js";
import { demoModelsResponse } from "../../src/api/demo.js";
import { FileCache } from "../../src/core/cache.js";
import { DataService } from "../../src/core/data.js";
import { FREE_MODELS_PATH, mediaArenaPaths } from "../../src/api/schemas.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-data-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function makeFetchMock(response: Response): typeof fetch {
  const fetchFn = vi.fn(async () => response);
  return fetchFn as unknown as typeof fetch;
}

function makeService(
  fetchFn: typeof fetch,
  options: { offline: boolean } = { offline: false },
): { service: DataService; fetchMock: typeof fetch } {
  const client = new ApiClient({
    apiKey: "test-key",
    baseUrl: "https://api.example.test/v2",
    fetchFn,
    sleepFn: async () => {},
  });
  const service = new DataService({
    apiKey: "test-key",
    cache: new FileCache(dir),
    client,
    offline: options.offline,
  });
  return { service, fetchMock: fetchFn };
}

function apiResponse(): Response {
  return new Response(JSON.stringify(demoModelsResponse()), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "X-RateLimit-Limit": "100",
      "X-RateLimit-Remaining": "97",
      "X-RateLimit-Reset": "1753000000",
    },
  });
}

const SNAPSHOT: FreeModelsResult = {
  tier: "free",
  intelligenceIndexVersion: 4.1,
  models: demoModelsResponse().data,
  pagination: { page: 1, page_size: 200, total_pages: 1, has_more: false },
  rateLimit: { limit: 100, remaining: 97, reset: 1753000000 },
};

describe("DataService.loadModels", () => {
  it("serves a fresh cache entry without hitting the network", async () => {
    const cache = new FileCache(dir);
    await cache.set(FREE_MODELS_PATH, SNAPSHOT, SNAPSHOT.rateLimit);
    const fetchFn = makeFetchMock(apiResponse());
    const service = new DataService({ apiKey: "test-key", cache, client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }) });

    const snapshot = await service.loadModels();

    expect(snapshot.fromCache).toBe(true);
    expect(snapshot.stale).toBe(false);
    expect(snapshot.models).toHaveLength(35);
    expect(snapshot.rateLimit).toEqual({ limit: 100, remaining: 97, reset: 1753000000 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("fetches when the cache is stale and stores the result", async () => {
    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    const first = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({
        apiKey: "test-key",
        fetchFn: makeFetchMock(apiResponse()),
        sleepFn: async () => {},
      }),
    });

    const firstSnapshot = await first.loadModels();
    expect(firstSnapshot.fromCache).toBe(false);

    time = 2000;
    const fetchFn = makeFetchMock(apiResponse());
    const second = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const secondSnapshot = await second.loadModels();
    expect(secondSnapshot.fromCache).toBe(false);
    expect(secondSnapshot.stale).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("falls back to stale cache when the fetch fails", async () => {
    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    const prime = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({
        apiKey: "test-key",
        fetchFn: makeFetchMock(apiResponse()),
        sleepFn: async () => {},
      }),
    });
    await prime.loadModels();
    time = 2000;

    const failingFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const service = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({ apiKey: "test-key", fetchFn: failingFetch, sleepFn: async () => {}, maxRetries: 0 }),
    });

    const snapshot = await service.loadModels();

    expect(snapshot.fromCache).toBe(true);
    expect(snapshot.stale).toBe(true);
    expect(snapshot.models).toHaveLength(35);
  });

  it("refetches instead of reading a cache entry written before performance_v3", async () => {
    const cache = new FileCache(dir);
    await cache.set(FREE_MODELS_PATH, SNAPSHOT, SNAPSHOT.rateLimit);
    const files = await readdir(dir);
    const file = files[0];
    if (file === undefined) throw new Error("expected a cache file");
    const legacyModels = SNAPSHOT.models.map((model) => ({
      ...model,
      performance_v3: undefined,
      performance: { median_output_tokens_per_second: 199 },
    }));
    await writeFile(
      path.join(dir, file),
      JSON.stringify({
        version: 1,
        storedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
        rateLimit: SNAPSHOT.rateLimit,
        data: { ...SNAPSHOT, models: legacyModels },
      }),
    );
    const fetchFn = makeFetchMock(apiResponse());
    const service = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const snapshot = await service.loadModels();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(snapshot.fromCache).toBe(false);
    expect(snapshot.models[0]?.performance_v3.mean_output_tokens_per_second).toBe(240);

    const offline = new DataService({
      apiKey: "test-key",
      cache,
      offline: true,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });
    expect((await offline.loadModels()).fromCache).toBe(true);
  });

  it("throws when the fetch fails and there is no cache", async () => {
    const failingFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const { service } = makeService(failingFetch);

    await expect(service.loadModels()).rejects.toMatchObject({ kind: "network" });
  });

  it("never touches the network in offline mode", async () => {
    const fetchFn = makeFetchMock(apiResponse());
    const { service } = makeService(fetchFn, { offline: true });

    await expect(service.loadModels()).rejects.toBeInstanceOf(ApiError);

    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    await cache.set(FREE_MODELS_PATH, SNAPSHOT, SNAPSHOT.rateLimit);
    time = 2000;
    const serviceWithCache = new DataService({
      apiKey: "test-key",
      cache,
      offline: true,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const snapshot = await serviceWithCache.loadModels();
    expect(snapshot.fromCache).toBe(true);
    expect(snapshot.stale).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("serves stale cache instead of burning quota when remaining is zero", async () => {
    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    const exhausted = { ...SNAPSHOT, rateLimit: { limit: 100, remaining: 0, reset: 1753000000 } };
    await cache.set(FREE_MODELS_PATH, exhausted, exhausted.rateLimit);
    time = 2000;

    const fetchFn = makeFetchMock(apiResponse());
    const service = new DataService({
      apiKey: "test-key",
      cache,
      now: () => time,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const snapshot = await service.loadModels();

    expect(snapshot.stale).toBe(true);
    expect(snapshot.staleReason).toEqual({ kind: "quota", resetsAt: 1753000000_000 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("fetches again once the quota window of the cached entry has reset", async () => {
    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    const exhausted = { ...SNAPSHOT, rateLimit: { limit: 100, remaining: 0, reset: 5 } };
    await cache.set(FREE_MODELS_PATH, exhausted, exhausted.rateLimit);
    time = 5000;

    const fetchFn = makeFetchMock(apiResponse());
    const service = new DataService({
      apiKey: "test-key",
      cache,
      now: () => time,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const snapshot = await service.loadModels();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(snapshot.fromCache).toBe(false);
    expect(snapshot.stale).toBe(false);
    expect(snapshot.staleReason).toBeNull();
  });

  it("refetches a fresh cache when force is set", async () => {
    const cache = new FileCache(dir);
    await cache.set(FREE_MODELS_PATH, SNAPSHOT, SNAPSHOT.rateLimit);
    const fetchFn = makeFetchMock(apiResponse());
    const service = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });

    const snapshot = await service.loadModels({ force: true });

    expect(snapshot.fromCache).toBe(false);
    expect(fetchFn).toHaveBeenCalled();
  });

  it("says why it fell back to stale data", async () => {
    let time = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => time });
    await cache.set(FREE_MODELS_PATH, SNAPSHOT, SNAPSHOT.rateLimit);
    time = 2000;
    const reasonFor = async (fetchFn: typeof fetch, offline = false) => {
      const service = new DataService({
        apiKey: "test-key",
        cache,
        offline,
        client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
      });
      const snapshot = await service.loadModels();
      expect(snapshot.stale).toBe(true);
      return snapshot.staleReason;
    };

    const rejected = new Response(JSON.stringify({ error: "invalid key" }), { status: 401 });
    expect(await reasonFor(makeFetchMock(rejected))).toMatchObject({
      kind: "error",
      error: { kind: "http", status: 401 },
    });
    const changed = new Response(JSON.stringify({ hello: 1 }), { status: 200 });
    expect(await reasonFor(makeFetchMock(changed))).toMatchObject({
      kind: "error",
      error: { kind: "schema" },
    });
    expect(await reasonFor(makeFetchMock(apiResponse()), true)).toEqual({ kind: "offline" });
  });

  it("returns fetched data when the cache cannot be written", async () => {
    const cache = new FileCache(dir);
    const failure = new Error("EACCES: permission denied");
    vi.spyOn(cache, "set").mockRejectedValue(failure);
    const service = new DataService({
      apiKey: "test-key",
      cache,
      client: new ApiClient({
        apiKey: "test-key",
        fetchFn: makeFetchMock(apiResponse()),
        sleepFn: async () => {},
      }),
    });

    const snapshot = await service.loadModels();

    expect(snapshot.fromCache).toBe(false);
    expect(snapshot.models).toHaveLength(35);
    expect(snapshot.cacheWriteError).toBe(failure);
  });
});

describe("DataService.loadArena", () => {
  const ARENA: ArenaResult = {
    tier: "free",
    entries: [],
    rateLimit: { limit: 100, remaining: 0, reset: 5 },
  };
  const arenaResponse = () =>
    new Response(readFileSync(new URL("../fixtures/arena-tts-free.json", import.meta.url), "utf8"), {
      status: 200,
    });

  async function staleArena(fetchFn: typeof fetch, time: number) {
    let now = 0;
    const cache = new FileCache(dir, { ttlMs: 1000, now: () => now });
    await cache.set(mediaArenaPaths.tts, ARENA, ARENA.rateLimit);
    now = time;
    const service = new DataService({
      apiKey: "test-key",
      cache,
      now: () => now,
      client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
    });
    return { service, cache };
  }

  it("holds back while the quota is used up and fetches after the reset", async () => {
    const fetchFn = makeFetchMock(arenaResponse());
    const before = await staleArena(fetchFn, 4999);
    expect((await before.service.loadArena("tts")).staleReason).toEqual({
      kind: "quota",
      resetsAt: 5000,
    });
    expect(fetchFn).not.toHaveBeenCalled();

    const after = await staleArena(fetchFn, 5000);
    const result = await after.service.loadArena("tts");
    expect(result.fromCache).toBe(false);
    expect(result.staleReason).toBeNull();
    expect(result.entries.length).toBeGreaterThan(0);
  });

  it("says why it fell back to stale entries", async () => {
    const rejected = new Response(JSON.stringify({ error: "invalid key" }), { status: 401 });
    const { service } = await staleArena(makeFetchMock(rejected), 5000);
    const result = await service.loadArena("tts");
    expect(result.fromCache).toBe(true);
    expect(result.staleReason).toMatchObject({ kind: "error", error: { status: 401 } });
  });

  it("returns fetched entries when the cache cannot be written", async () => {
    const { service, cache } = await staleArena(makeFetchMock(arenaResponse()), 5000);
    const failure = new Error("EACCES: permission denied");
    vi.spyOn(cache, "set").mockRejectedValue(failure);
    const result = await service.loadArena("tts");
    expect(result.fromCache).toBe(false);
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.cacheWriteError).toBe(failure);
  });
});
