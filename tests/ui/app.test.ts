import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { render } from "ink-testing-library";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/api/client.js";
import { demoArenas, demoModels } from "../../src/api/demo.js";
import { KeyStore } from "../../src/core/config.js";
import { DataService } from "../../src/core/data.js";
import { stripAnsi } from "../../src/core/oneshot.js";
import App from "../../src/ui/app.js";
import { getState, resetState, setState } from "../../src/ui/store.js";

// The app loads saved pins on start and saves them on every axis or pin key.
// Both go to the real user config dir, so the tests replace them: a run must
// not read or rewrite the developer's own plot-pins.json.
vi.mock("../../src/ui/pin-persistence.js", () => ({
  loadSavedPlotPins: async () => {},
  persistPlotPins: async () => {},
  loadPlotPresets: async () => ({}),
  savePlotPreset: async () => {},
  applyPlotPreset: async () => {},
}));

const mounts: Array<() => void> = [];

afterEach(() => {
  for (const unmount of mounts.splice(0)) unmount();
  resetState();
});

type FrameSource = { lastFrame: () => string | undefined };
type TestStdin = { write: (input: string) => void };
type MountResult = { stdout: FrameSource; stdin: TestStdin };

function lastFrame(stdout: FrameSource): string {
  return stdout.lastFrame() ?? "";
}

async function waitForFrame(stdout: FrameSource, needle: string): Promise<void> {
  await vi.waitFor(() => expect(lastFrame(stdout)).toContain(needle), {
    timeout: 5000,
    interval: 25,
  });
}

function mountApp(props: React.ComponentProps<typeof App>): MountResult {
  const result = render(React.createElement(App, props));
  mounts.push(result.unmount);
  return { stdout: result, stdin: result.stdin };
}

describe("App shell", () => {
  it("renders the demo shell with tab bar, model table, and footer", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    const frame = lastFrame(stdout);
    expect(frame).toContain("35/35");
    expect(frame).toContain("lumen-forge-x2");
    expect(frame).toContain("quota 96/100");
    expect(frame).toContain("artificialanalysis.ai");
    expect(frame).toContain("Plot");
    expect(frame).toContain("Media");
  });

  it("switches tabs with the tab key", async () => {
    const { stdout, stdin } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    stdin.write("\t");
    await waitForFrame(stdout, "intel vs");
  });

  it("shows the engineering index and cost per task in the models table", async () => {
    const { stdout, stdin } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "35/35");
    const header = lastFrame(stdout)
      .split("\n")
      .find((line) => line.includes("Slug"));
    expect(header).toMatch(/Intel\s+Eng\s+Value\s+\$\/task\s+Speed\s/);
    expect(lastFrame(stdout)).not.toContain("Code");
    expect(lastFrame(stdout)).toContain("sort: i e v $ s d");

    stdin.write("e");
    await waitForFrame(stdout, "sorted by eng ↓ (highest eng)");
    stdin.write("v");
    await waitForFrame(stdout, "sorted by value ↓ (best value)");
    // kestrel-1 leads on value: 61.2 ÷ $0.28 per task.
    const first = lastFrame(stdout)
      .split("\n")
      .find((line) => line.includes("▶"));
    expect(first).toMatch(/kestrel-1\s+61\.2\s+52\.4\s+219\s+\$0\.28\s/);
  });

  it("right-aligns the models table headers over their right-aligned values", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "35/35");
    const lines = stripAnsi(lastFrame(stdout)).split("\n");
    const header = lines.find((line) => line.includes("Slug")) ?? "";
    const row = lines.find((line) => line.includes("lumen-forge-x2")) ?? "";
    const endOf = (line: string, text: string) => line.indexOf(text) + text.length;
    // The default sort is by date, so that header carries the arrow.
    for (const [label, value] of [
      ["Intel", "77.9"],
      ["Eng", "74.1"],
      ["Value", "7.08"],
      ["$/task", "$11"],
      ["Speed", "95"],
      ["Date↓", "2026-06-11"],
    ] as const) {
      expect(header).toContain(label);
      expect(row).toContain(value);
      expect(endOf(header, label), label).toBe(endOf(row, value));
    }
  });

  it("opens a detail card with intel, the six capability indexes and both costs", async () => {
    const { stdout, stdin } = mountApp({ demo: true, widthOverride: 140 });

    // Default sort is newest first: lumen-forge-x2.
    await waitForFrame(stdout, "35/35");
    stdin.write("\r");
    await waitForFrame(stdout, "enter or esc close");
    const frame = lastFrame(stdout);
    expect(frame).toContain("Lumen Forge X2");
    expect(frame).toContain("release 2026-06-11 · intel 77.9 · eng 74.1");
    expect(frame).toContain("finance 74.4 · legal 72.9 · health 73.4 · strategy 77.9 · econ 76.9");
    expect(frame).toContain("value 7.08 · cost/task $11 · index run $9350");
    expect(frame).not.toContain("agentic");
    expect(frame).not.toMatch(/\bcode\b/);
  });

  it("shows a free model's prices as free in the detail card", async () => {
    const { stdout, stdin } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "35/35");
    stdin.write("/");
    await waitForFrame(stdout, "search:");
    stdin.write("bramble-open");
    await waitForFrame(stdout, "1/35");
    stdin.write("\r");
    await waitForFrame(stdout, 'search:"bramble-open"');
    stdin.write("\r");
    await waitForFrame(stdout, "enter or esc close");
    const frame = lastFrame(stdout);
    expect(frame).toContain("Bramble Open");
    expect(frame).toContain("input free · output free");
    // A free model's Intelligence Index run cost $0, which reads as "free" too.
    expect(frame).toContain("value — · cost/task free · index run free");
    expect(frame).not.toContain("$0 ");
  });

  it("switches the plot Y axis to engineering with e", async () => {
    const { stdout, stdin } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "35/35");
    stdin.write("2");
    await waitForFrame(stdout, "intel vs $/task (log X, top 25 by intel)");
    expect(lastFrame(stdout)).toContain("cost per task (USD)");
    expect(lastFrame(stdout)).not.toContain("coding");
    expect(lastFrame(stdout)).not.toContain("agentic");

    stdin.write("e");
    await waitForFrame(stdout, "engineering vs $/task");
    expect(lastFrame(stdout)).toContain("Engineering Index vs cost per task (USD)");
    expect(getState().plotY).toBe("engineering");

    stdin.write("o");
    await waitForFrame(stdout, "engineering vs output $");
    stdin.write("$");
    await waitForFrame(stdout, "engineering vs $/task");
    expect(getState().plotX).toBe("task_cost");
  });

  it("toggles the help overlay with ?", async () => {
    const { stdout, stdin } = mountApp({ demo: true });

    await waitForFrame(stdout, "Models");
    stdin.write("?");
    await waitForFrame(stdout, "keyboard shortcuts");
    stdin.write("?");
    await vi.waitFor(() => expect(lastFrame(stdout)).not.toContain("keyboard shortcuts"), {
      timeout: 5000,
      interval: 25,
    });
  });

  it("shows onboarding when no key is stored", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-onboard-"));
    try {
      const keyStore = new KeyStore(dir, {});
      const { stdout } = mountApp({ keyStore });

      await waitForFrame(stdout, "Paste your key");
      const frame = lastFrame(stdout);
      expect(frame).toContain("artificialanalysis.ai/data-api");
      expect(frame).toContain("q or ctrl+c quit");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("stores a pasted key and enters the main screen", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-onboard-"));
    try {
      const keyStore = new KeyStore(dir, {});
      const fakeService = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: { limit: 100, remaining: 95, reset: Math.floor(Date.now() / 1000) + 86_400 },
          indexVersion: 4.1,
          storedAt: Date.now(),
          fromCache: false,
          stale: false,
        })),
      };
      const { stdout, stdin } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => fakeService as unknown as DataService,
      });

      await waitForFrame(stdout, "Paste your key");
      stdin.write("test-key-1234567890");
      stdin.write("\n");
      await waitForFrame(stdout, "35/35");

      expect(await keyStore.read()).toBe("test-key-1234567890");
      expect(fakeService.loadModels).toHaveBeenCalled();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("uses a stored key to load data directly", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-key-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-key");
      const fakeService = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: { limit: 100, remaining: 95, reset: Math.floor(Date.now() / 1000) + 86_400 },
          indexVersion: 4.1,
          storedAt: Date.now(),
          fromCache: false,
          stale: false,
        })),
      };
      const { stdout } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => fakeService as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      expect(fakeService.loadModels).toHaveBeenCalled();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps the stored key when the API rejects the key from AA_API_KEY", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-key-"));
    try {
      const stored = new KeyStore(dir, {});
      await stored.write("stored-good-key");
      const rejecting = {
        loadModels: vi.fn(async () => {
          throw new ApiError("invalid key", "http", 401);
        }),
      };
      const { stdout } = mountApp({
        keyStore: new KeyStore(dir, { AA_API_KEY: "stale-env-key" }),
        serviceFactory: () => rejecting as unknown as DataService,
      });

      await waitForFrame(stdout, "rejected by the API (401)");
      expect(await stored.read()).toBe("stored-good-key");
      // The key screen names the variable: a key pasted here would lose to it again.
      const frame = lastFrame(stdout);
      expect(frame).toContain("AA_API_KEY was rejected by the API (401)");
      expect(frame).toContain("fix or unset it — at the next start it replaces a key pasted here");
      expect(frame).not.toContain("check it and paste again");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("removes the stored key when the API rejects it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-key-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-bad-key");
      const rejecting = {
        loadModels: vi.fn(async () => {
          throw new ApiError("invalid key", "http", 401);
        }),
      };
      const { stdout } = mountApp({
        keyStore,
        serviceFactory: () => rejecting as unknown as DataService,
      });

      await waitForFrame(stdout, "rejected by the API (401)");
      expect(await keyStore.read()).toBeNull();
      expect(lastFrame(stdout)).toContain("that key was rejected by the API (401) — check it and paste again");
      expect(lastFrame(stdout)).not.toContain("AA_API_KEY was rejected");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps the reason for stale models and arenas in the state", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-stale-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-key");
      const staleReason = { kind: "error", error: new ApiError("invalid key", "http", 401) };
      const cacheWriteError = new Error("EACCES: permission denied");
      const service = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: null,
          indexVersion: 5,
          storedAt: Date.now(),
          fromCache: true,
          stale: true,
          staleReason,
          cacheWriteError,
          arenas: {},
        })),
        loadArena: vi.fn(async () => ({
          entries: demoArenas().tts,
          rateLimit: null,
          fromCache: true,
          staleReason,
          cacheWriteError: null,
        })),
      };
      const { stdout } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => service as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      expect(getState().data.staleReason).toBe(staleReason);
      expect(getState().data.cacheWriteError).toBe(cacheWriteError);
      // The footer says what is wrong; the network is fine, so it is not "offline".
      const frame = lastFrame(stdout);
      expect(frame).toContain("saved API key rejected (401) — cached data");
      expect(frame).toContain("cache not saved — next start fetches again");
      expect(frame).not.toContain("offline");
      setState({ tab: "media" });
      await vi.waitFor(() => expect(getState().data.arenaStaleReasons.tts).toBe(staleReason));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("asks for a new key when a refresh with cached data finds the saved one rejected", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-rejected-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-key");
      const service = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: null,
          indexVersion: 5,
          storedAt: Date.now(),
          fromCache: true,
          stale: true,
          staleReason: { kind: "error", error: new ApiError("invalid key", "http", 401) },
          cacheWriteError: null,
          arenas: {},
        })),
      };
      const { stdout, stdin } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => service as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      stdin.write("r");
      await waitForFrame(stdout, "rejected by the API (401)");
      // Until a new key replaces it, so the next start still shows the cached data.
      expect(await keyStore.read()).toBe("stored-key");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("drops an arena's rejected-key notice once a new key works, and asks for the arena again", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-arena-newkey-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("old-key");
      const rejected = { kind: "error", error: new ApiError("invalid key", "http", 401) } as const;
      const models = {
        models: demoModels(),
        rateLimit: null,
        indexVersion: 5,
        storedAt: Date.now(),
        fromCache: true,
        stale: false,
        staleReason: null,
        cacheWriteError: null,
        arenas: {},
      };
      // The models are fresh in the cache, so only a forced refresh meets the 401.
      const loadModels = vi.fn(async (apiKey: string, force: boolean) =>
        apiKey === "old-key" && force ? { ...models, stale: true, staleReason: rejected } : models,
      );
      const loadArena = vi.fn(async (apiKey: string) => ({
        entries: demoArenas().tts,
        rateLimit: null,
        fromCache: apiKey === "old-key",
        staleReason: apiKey === "old-key" ? rejected : null,
        cacheWriteError: null,
      }));
      const { stdout, stdin } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: (apiKey) =>
          ({
            loadModels: (options: { force?: boolean } = {}) => loadModels(apiKey, options.force ?? false),
            loadArena: () => loadArena(apiKey),
          }) as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      setState({ tab: "media" });
      await waitForFrame(stdout, "saved API key rejected (401) — cached arena data");

      stdin.write("r");
      await waitForFrame(stdout, "Paste your key");
      stdin.write("new-key-1234567890");
      stdin.write("\n");

      await vi.waitFor(() => expect(loadArena).toHaveBeenLastCalledWith("new-key-1234567890"));
      await waitForFrame(stdout, "models ranked by ELO");
      await vi.waitFor(() => expect(getState().data.arenaStaleReasons.tts).toBeNull());
      expect(lastFrame(stdout)).not.toContain("rejected (401)");
      expect(getState().data.arenas.tts).toEqual(demoArenas().tts);
      // Asked for again once, not in a loop.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(loadArena).toHaveBeenCalledTimes(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("drops an arena's unreachable notice after a refresh that works, and asks for the arena again", async () => {
    const unreachable = {
      kind: "error",
      error: new ApiError("network error: fetch failed", "network"),
    } as const;
    let reachable = false;
    const loadArena = vi.fn(async () => ({
      entries: demoArenas().tts,
      rateLimit: null,
      fromCache: !reachable,
      staleReason: reachable ? null : unreachable,
      cacheWriteError: null,
    }));
    const loadModels = vi.fn(async () => ({
      models: demoModels(),
      rateLimit: null,
      indexVersion: 5,
      storedAt: Date.now(),
      fromCache: false,
      stale: false,
      staleReason: null,
      cacheWriteError: null,
      arenas: {},
    }));
    const { stdout, stdin } = mountApp({
      keyStore: { read: async () => "test-key", isEnvKey: () => false } as unknown as KeyStore,
      widthOverride: 140,
      serviceFactory: () => ({ loadModels, loadArena }) as unknown as DataService,
    });

    await waitForFrame(stdout, "35/35");
    setState({ tab: "media" });
    await waitForFrame(stdout, "cannot reach the API — cached arena data");

    reachable = true;
    stdin.write("r");
    await vi.waitFor(() => expect(loadArena).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(getState().data.arenaStaleReasons.tts).toBeNull());
    await waitForFrame(stdout, "models ranked by ELO");
    expect(lastFrame(stdout)).not.toContain("cannot reach the API");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(loadArena).toHaveBeenCalledTimes(2);
  });

  it("keeps an arena's notice when the refresh itself fails", async () => {
    const unreachable = {
      kind: "error",
      error: new ApiError("network error: fetch failed", "network"),
    } as const;
    const loadArena = vi.fn(async () => ({
      entries: demoArenas().tts,
      rateLimit: null,
      fromCache: true,
      staleReason: unreachable,
      cacheWriteError: null,
    }));
    const snapshot = {
      models: demoModels(),
      rateLimit: null,
      indexVersion: 5,
      storedAt: Date.now(),
      fromCache: true,
      stale: false,
      staleReason: null,
      cacheWriteError: null,
      arenas: {},
    };
    const loadModels = vi.fn(async (options: { force?: boolean } = {}) =>
      options.force === true ? { ...snapshot, stale: true, staleReason: unreachable } : snapshot,
    );
    const { stdout, stdin } = mountApp({
      keyStore: { read: async () => "test-key", isEnvKey: () => false } as unknown as KeyStore,
      widthOverride: 140,
      serviceFactory: () => ({ loadModels, loadArena }) as unknown as DataService,
    });

    await waitForFrame(stdout, "35/35");
    setState({ tab: "media" });
    await waitForFrame(stdout, "cannot reach the API — cached arena data");

    stdin.write("r");
    await waitForFrame(stdout, "cannot reach the API — cached data");
    expect(getState().data.arenaStaleReasons.tts).toBe(unreachable);
    expect(loadArena).toHaveBeenCalledTimes(1);
  });

  it("asks once for an arena without entries", async () => {
    const loadArena = vi.fn(async () => ({
      entries: [],
      rateLimit: null,
      fromCache: false,
      staleReason: null,
      cacheWriteError: new Error("EACCES: permission denied"),
    }));
    const service = {
      loadModels: vi.fn(async () => ({
        models: demoModels(),
        rateLimit: null,
        indexVersion: 5,
        storedAt: Date.now(),
        fromCache: false,
        stale: false,
        staleReason: null,
        cacheWriteError: null,
        arenas: {},
      })),
      loadArena,
    };
    const { stdout } = mountApp({
      keyStore: { read: async () => "test-key", isEnvKey: () => false } as unknown as KeyStore,
      widthOverride: 140,
      serviceFactory: () => service as unknown as DataService,
    });

    await waitForFrame(stdout, "35/35");
    setState({ tab: "media" });
    await vi.waitFor(() => expect(getState().data.arenas.tts).toEqual([]));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(loadArena).toHaveBeenCalledTimes(1);
  });

  it("renders a compact tab bar in narrow terminals", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 80 });

    await waitForFrame(stdout, "Models");
    const frame = lastFrame(stdout);
    expect(frame).not.toContain("1 Models");
  });

  it("shows an empty Compare hint until models are pinned", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    await vi.waitFor(() => {
      setState({ plotPins: [], tab: "compare" });
      expect(lastFrame(stdout)).toContain("pin models on the Models tab");
    });
  });

  it("compares pinned models side by side with metric winners", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    await vi.waitFor(() => {
      setState({ plotPins: ["kestrel-1", "lumen-forge-x2"], tab: "compare" });
      expect(lastFrame(stdout)).toContain("kestrel-1");
    });
    const frame = lastFrame(stdout);
    expect(frame).toContain("lumen-forge-x2");
    expect(frame).toContain("Intel");
    expect(frame).toContain("★");
    expect(frame).toContain("2 pinned");
    for (const label of ["Eng", "Finance", "Legal", "Health", "Strategy", "Econ", "$/task"]) {
      expect(frame).toContain(label);
    }
    expect(frame).not.toContain("Agentic");
    expect(frame).not.toContain("Idx$");
  });

  it("right-aligns the Compare headers over their values", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    await vi.waitFor(() => {
      setState({ plotPins: ["kestrel-1", "lumen-forge-x2"], tab: "compare" });
      expect(lastFrame(stdout)).toContain("kestrel-1");
    });
    const lines = stripAnsi(lastFrame(stdout)).split("\n");
    const header = lines.find((line) => line.includes("lumen-forge-x2")) ?? "";
    const intel = lines.find((line) => line.startsWith("Intel")) ?? "";
    const creator = lines.find((line) => line.startsWith("Creator")) ?? "";
    for (const [slug, score, name] of [
      ["kestrel-1", "61.2", "Kestrel Labs"],
      ["lumen-forge-x2", "77.9", "Lumen Forge"],
    ] as const) {
      const end = header.indexOf(slug) + slug.length;
      expect(intel.slice(end - score.length, end), slug).toBe(score);
      expect(creator.slice(end - name.length, end), slug).toBe(name);
    }
  });

  it("gives a compared model below the value floor a dash, not a zero", async () => {
    const { stdout } = mountApp({ demo: true, widthOverride: 140 });

    await waitForFrame(stdout, "Models");
    await vi.waitFor(() => {
      setState({ plotPins: ["kestrel-flash", "kestrel-1-max"], tab: "compare" });
      expect(lastFrame(stdout)).toContain("kestrel-flash");
    });
    const lines = lastFrame(stdout).split("\n");
    expect(lines.find((line) => line.startsWith("Value"))).toMatch(/Value\s+│\s+—\s+15\s*$/);
    expect(lines.find((line) => line.startsWith("$/task"))).toMatch(/\$0\.072★\s+\$4\.8\s*$/);
  });

  it("keeps loaded arenas when models refresh", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-refresh-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-key");
      const fakeService = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: { limit: 100, remaining: 95, reset: Math.floor(Date.now() / 1000) + 86_400 },
          indexVersion: 4.1,
          storedAt: Date.now(),
          fromCache: false,
          stale: false,
          arenas: {},
        })),
        loadArena: vi.fn(async () => ({ entries: [], rateLimit: null, fromCache: true })),
      };
      const { stdout, stdin } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => fakeService as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      const tts = demoArenas().tts;
      setState({ data: { ...getState().data, arenas: { tts } } });
      stdin.write("r");

      await vi.waitFor(() => {
        expect(fakeService.loadModels.mock.calls.length).toBeGreaterThanOrEqual(2);
        expect(getState().data.arenas.tts).toEqual(tts);
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("shows arena fetch errors on the main screen", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aaplot-arena-err-"));
    try {
      const keyStore = new KeyStore(dir, {});
      await keyStore.write("stored-key");
      const fakeService = {
        loadModels: vi.fn(async () => ({
          models: demoModels(),
          rateLimit: { limit: 100, remaining: 95, reset: Math.floor(Date.now() / 1000) + 86_400 },
          indexVersion: 4.1,
          storedAt: Date.now(),
          fromCache: false,
          stale: false,
          arenas: {},
        })),
        loadArena: vi.fn(async () => {
          throw new ApiError("quota exhausted", "http", 429, null, 3600);
        }),
      };
      const { stdout } = mountApp({
        keyStore,
        widthOverride: 140,
        serviceFactory: () => fakeService as unknown as DataService,
      });

      await waitForFrame(stdout, "35/35");
      setState({ tab: "media" });
      await waitForFrame(stdout, "resets in 1h");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
