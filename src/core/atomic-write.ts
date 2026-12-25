import { mkdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Writes a file only its owner can read (0600 on POSIX). The text goes to a
 * temp file that is then renamed, so a run killed halfway leaves the old file
 * whole. A symlinked file is updated where it really is.
 */
export async function writePrivateFile(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const target = await realpath(file).catch(() => file);
  const temp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await writeFile(temp, text, { mode: 0o600, flag: "wx" });
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}
