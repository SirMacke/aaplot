import { chmod, mkdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Writes a file only its owner can read (0600 on POSIX). The text goes to a
 * temp file that is then renamed, so a run killed halfway leaves the old file
 * whole. A symlinked file is updated where it really is. Where the folder does
 * not allow a rename but the file can be written, it is written in place.
 */
export async function writePrivateFile(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const target = await realpath(file).catch(() => linkTarget(file));
  const temp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await writeFile(temp, text, { mode: 0o600, flag: "wx" });
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    // Only for a refused rename: on a full disk, writing in place would empty the old file.
    if (!isRefused(error)) throw error;
    await writeFile(target, text, { mode: 0o600 });
    if (process.platform !== "win32") await chmod(target, 0o600);
  }
}

/** Where a link to a file that does not exist yet points, or the path itself. */
async function linkTarget(file: string): Promise<string> {
  try {
    return path.resolve(path.dirname(file), await readlink(file));
  } catch {
    return file;
  }
}

function isRefused(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "EACCES" || code === "EPERM";
}
