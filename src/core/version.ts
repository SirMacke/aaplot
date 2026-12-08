import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_NAME = "aaplot";

/**
 * The version in aaplot's own package.json, or null when it cannot be found.
 * Walks up from `from` (the URL of a file inside the package) to the nearest
 * package.json named aaplot, so the answer is the same from `src/`, from the
 * built `dist/` whatever chunk this module lands in, and from an installed
 * copy under `node_modules/`.
 */
export function packageVersion(from: string = import.meta.url): string | null {
  let dir = path.dirname(fileURLToPath(from));
  for (;;) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as {
        name?: unknown;
        version?: unknown;
      } | null;
      if (manifest?.name === PACKAGE_NAME && typeof manifest.version === "string") {
        return manifest.version;
      }
    } catch {
      // No readable package.json in this directory: keep walking up.
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
