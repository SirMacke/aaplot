import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClient } from "../../src/api/client.js";
import { demoModelsResponse } from "../../src/api/demo.js";
import { FileCache } from "../../src/core/cache.js";
import { KeyStore } from "../../src/core/config.js";
import { DataService } from "../../src/core/data.js";
import { parseArgs } from "../../src/ui/args.js";
import { runOneShot, type OneShotIo } from "../../src/ui/oneshot.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-oneshot-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function capture(overrides: Partial<OneShotIo> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const io: OneShotIo = {
    stdout: { write: (text: string) => out.push(text), isTTY: false },
    stderr: { write: (text: string) => err.push(text) },
    env: {},
    platform: "linux",
    keyStore: new KeyStore(path.join(dir, "config"), {}),
    ...overrides,
  };
  return { io, out: () => out.join(""), err: () => err.join("") };
}

function liveService(offline: boolean, fetchFn: typeof fetch): DataService {
  return new DataService({
    apiKey: "test-key",
    cache: new FileCache(path.join(dir, "cache")),
    offline,
    client: new ApiClient({
      apiKey: "test-key",
      baseUrl: "https://api.example.test/v2",
      fetchFn,
      sleepFn: async () => {},
    }),
  });
}

function okFetch(): typeof fetch {
  return vi.fn(
    async () =>
      new Response(JSON.stringify(demoModelsResponse()), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "X-RateLimit-Limit": "100",
          "X-RateLimit-Remaining": "97",
          "X-RateLimit-Reset": "1753000000",
        },
      }),
  ) as unknown as typeof fetch;
}

describe("runOneShot", () => {
  it("prints demo models JSON without touching the key store", async () => {
    const { io, out, err } = capture();
    const code = await runOneShot(parseArgs(["models", "--demo", "--json", "--top", "3"]), io);
    expect(code).toBe(0);
    expect(err()).toBe("");
    const parsed = JSON.parse(out()) as { source: string; count: number };
    expect(parsed.source).toBe("demo");
    expect(parsed.count).toBe(3);
  });

  it("fails with a hint when there is no API key", async () => {
    const { io, out, err } = capture();
    const code = await runOneShot(parseArgs(["models"]), io);
    expect(code).toBe(1);
    expect(out()).toBe("");
    expect(err()).toMatch(/no API key — set AA_API_KEY/);
  });

  it("loads live data through the cache and stamps the fetch time", async () => {
    const fetchFn = okFetch();
    const { io, out } = capture({
      env: { AA_API_KEY: "test-key" },
      keyStore: new KeyStore(path.join(dir, "config"), { AA_API_KEY: "test-key" }),
      serviceFactory: (_key, offline) => liveService(offline, fetchFn),
    });
    const code = await runOneShot(parseArgs(["plot", "--json", "--top", "5"]), io);
    expect(code).toBe(0);
    const parsed = JSON.parse(out()) as { source: string; updated_at: string; plotted: number };
    expect(parsed.source).toBe("live");
    expect(Number.isNaN(Date.parse(parsed.updated_at))).toBe(false);
    expect(parsed.plotted).toBe(5);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("needs no key for --offline when there is cached data", async () => {
    const fetchFn = okFetch();
    await liveService(false, fetchFn).loadModels();
    const { io, out, err } = capture({
      serviceFactory: (_key, offline) => liveService(offline, fetchFn),
    });
    expect(await runOneShot(parseArgs(["models", "--offline", "--json"]), io)).toBe(0);
    expect(JSON.parse(out())).toMatchObject({ source: "cache" });
    expect(err()).toBe("");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("reports offline mode with an empty cache", async () => {
    const fetchFn = okFetch();
    const { io, err } = capture({
      keyStore: new KeyStore(path.join(dir, "config"), { AA_API_KEY: "test-key" }),
      serviceFactory: (_key, offline) => liveService(offline, fetchFn),
    });
    const code = await runOneShot(parseArgs(["models", "--offline"]), io);
    expect(code).toBe(1);
    expect(err()).toMatch(/no network and no cached data/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("warns on stderr when it falls back to stale data, and keeps stdout and the exit code", async () => {
    let now = 0;
    const cache = new FileCache(path.join(dir, "cache"), { ttlMs: 1000, now: () => now });
    const run = async (argv: string[], fetchFn: typeof fetch) => {
      const { io, out, err } = capture({
        keyStore: new KeyStore(path.join(dir, "config"), { AA_API_KEY: "test-key" }),
        serviceFactory: (_key, offline) =>
          new DataService({
            apiKey: "test-key",
            cache,
            offline,
            now: () => now,
            client: new ApiClient({ apiKey: "test-key", fetchFn, sleepFn: async () => {} }),
          }),
      });
      expect(await runOneShot(parseArgs([...argv, "--json"]), io)).toBe(0);
      const parsed = JSON.parse(out()) as { source: string; stale: boolean };
      return { ...parsed, err: err() };
    };
    const respond = (body: unknown, status: number) =>
      vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

    expect(await run(["models"], okFetch())).toMatchObject({ source: "live", err: "" });
    now = 2000;

    const rejected = await run(["models"], respond({ error: "invalid key" }, 401));
    expect(rejected).toMatchObject({ source: "cache", stale: true });
    expect(rejected.err).toBe(
      "aaplot: warning: showing cached data from 1970-01-01T00:00:00.000Z: the API rejected your key (401) — check AA_API_KEY or run aaplot and press r to paste a new one\n",
    );
    expect((await run(["plot"], respond({ hello: 1 }, 200))).err).toMatch(
      /^aaplot: warning: .*: unexpected .* response shape — aaplot may need an update/,
    );
    const noNetwork = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect((await run(["models"], noNetwork)).err).toMatch(/: network error: fetch failed\n$/);
    // Asked for: nothing to warn about.
    expect((await run(["models", "--offline"], okFetch())).err).toBe("");
  });

  it("warns with the reset time when the quota is used up", async () => {
    const now = 1753000000_000 - 2 * 3_600_000;
    const cache = new FileCache(path.join(dir, "cache"), { ttlMs: -1, now: () => now });
    const { io, err } = capture({
      keyStore: new KeyStore(path.join(dir, "config"), { AA_API_KEY: "test-key" }),
      serviceFactory: () =>
        new DataService({
          apiKey: "test-key",
          cache,
          now: () => now,
          client: new ApiClient({
            apiKey: "test-key",
            fetchFn: vi.fn(
              async () =>
                new Response(JSON.stringify(demoModelsResponse()), {
                  status: 200,
                  headers: {
                    "X-RateLimit-Limit": "100",
                    "X-RateLimit-Remaining": "0",
                    "X-RateLimit-Reset": "1753000000",
                  },
                }),
            ) as unknown as typeof fetch,
          }),
        }),
    });
    expect(await runOneShot(parseArgs(["models"]), io)).toBe(0);
    expect(err()).toBe("");
    expect(await runOneShot(parseArgs(["models"]), io)).toBe(0);
    expect(err()).toMatch(
      /^aaplot: warning: showing cached data from .*: daily quota exhausted — resets at 2025-07-20T08:26:40\.000Z\n$/,
    );
  });

  it("prints fetched data and a warning when the cache cannot be written", async () => {
    const cache = new FileCache(path.join(dir, "cache"));
    vi.spyOn(cache, "set").mockRejectedValue(new Error("EACCES: permission denied, mkdir '/x'"));
    const { io, out, err } = capture({
      keyStore: new KeyStore(path.join(dir, "config"), { AA_API_KEY: "test-key" }),
      serviceFactory: () =>
        new DataService({
          apiKey: "test-key",
          cache,
          client: new ApiClient({ apiKey: "test-key", fetchFn: okFetch() }),
        }),
    });
    expect(await runOneShot(parseArgs(["models", "--json"]), io)).toBe(0);
    expect(JSON.parse(out())).toMatchObject({ source: "live", stale: false });
    expect(err()).toBe(
      "aaplot: warning: could not write the cache, so the next run fetches again: EACCES: permission denied, mkdir '/x'\n",
    );
  });

  it("rejects unknown compare slugs", async () => {
    const { io, out, err } = capture();
    const code = await runOneShot(parseArgs(["compare", "--demo", "kestrel-1", "nope"]), io);
    expect(code).toBe(1);
    expect(out()).toBe("");
    expect(err()).toContain("unknown model slug: nope");
  });

  it("suggests close slugs for an unknown compare slug and still exits 1", async () => {
    const { io, out, err } = capture();
    const code = await runOneShot(parseArgs(["compare", "--demo", "kestrel-1", "nimbus"]), io);
    expect(code).toBe(1);
    expect(out()).toBe("");
    expect(err()).toBe(
      "aaplot: unknown model slug: nimbus (did you mean nimbus-omni, nimbus-flow, nimbus-echo?) — list slugs with `aaplot models`\n",
    );
  });

  it("plots cost per task by default and accepts the engineering axis", async () => {
    const run = async (argv: string[]) => {
      const { io, out } = capture();
      expect(await runOneShot(parseArgs(argv), io)).toBe(0);
      return JSON.parse(out()) as { x: string; y: string; x_label: string; y_label: string };
    };
    expect(await run(["plot", "--demo", "--json"])).toMatchObject({
      x: "task_cost",
      x_label: "cost per task (USD)",
      y: "intelligence",
    });
    expect(await run(["plot", "--demo", "--json", "--y", "engineering"])).toMatchObject({
      y: "engineering",
      y_label: "Engineering Index",
    });
  });

  it("colors the plot only on a TTY without NO_COLOR", async () => {
    const run = async (env: NodeJS.ProcessEnv, isTTY: boolean) => {
      const chunks: string[] = [];
      const { io } = capture({
        env,
        stdout: { write: (text: string) => chunks.push(text), isTTY },
      });
      await runOneShot(parseArgs(["plot", "--demo"]), io);
      return chunks.join("");
    };
    expect(await run({}, true)).toContain("\u001b[");
    expect(await run({ NO_COLOR: "1" }, true)).not.toContain("\u001b[");
    expect(await run({}, false)).not.toContain("\u001b[");
  });
});
