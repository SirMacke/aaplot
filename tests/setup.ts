import { vi } from "vitest";

// No test may read or write the developer's real aaplot dirs (API key, plot
// pins, cached datasets). Those dirs come from env-paths, so every test file
// gets it replaced with a location under the OS temp dir. Tests that need
// files still make their own mkdtemp dirs; this is the backstop for code that
// falls back to the default paths.
vi.mock("env-paths", async () => {
  const os = await import("node:os");
  const path = await import("node:path");
  return {
    default: (name: string) => {
      const root = path.join(os.tmpdir(), "aaplot-test-user-dirs", name);
      return {
        data: path.join(root, "data"),
        config: path.join(root, "config"),
        cache: path.join(root, "cache"),
        log: path.join(root, "log"),
        temp: path.join(root, "temp"),
      };
    },
  };
});
