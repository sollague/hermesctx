import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function createTempRoot(prefix = "hermesctx-test-"): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function removeTempRoot(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true });
}

export async function writeProjectFile(
  root: string,
  relativePath: string,
  content: string | Buffer,
): Promise<string> {
  const fullPath = path.join(root, relativePath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content);
  return fullPath;
}

export async function createSymlink(
  linkPath: string,
  targetPath: string,
  type: "file" | "dir" = "file",
): Promise<void> {
  await mkdir(path.dirname(linkPath), { recursive: true });
  await symlink(targetPath, linkPath, type);
}

export interface SnapshotEntry {
  type: "file" | "directory" | "symlink" | "other";
  size?: number;
  mtimeMs?: number;
  sha256?: string;
  linkTarget?: string;
}

async function walkSnapshot(
  root: string,
  relativeDir: string,
  result: Record<string, SnapshotEntry>,
): Promise<void> {
  const directory = path.join(root, relativeDir);
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const relativePath = path.join(relativeDir, entry.name);
    const fullPath = path.join(root, relativePath);
    const stats = await lstat(fullPath);
    const key = relativePath.split(path.sep).join("/");

    if (stats.isSymbolicLink()) {
      result[key] = {
        type: "symlink",
        linkTarget: await readlink(fullPath),
      };
    } else if (stats.isDirectory()) {
      result[key] = { type: "directory" };
      await walkSnapshot(root, relativePath, result);
    } else if (stats.isFile()) {
      const content = await readFile(fullPath);
      result[key] = {
        type: "file",
        size: stats.size,
        mtimeMs: stats.mtimeMs,
        sha256: createHash("sha256").update(content).digest("hex"),
      };
    } else {
      result[key] = { type: "other" };
    }
  }
}

/** Huella estable de contenido, tipo, tamaño y mtime (sin atime). */
export async function snapshotDirectory(
  root: string,
): Promise<Record<string, SnapshotEntry>> {
  const result: Record<string, SnapshotEntry> = {};
  await walkSnapshot(root, "", result);
  return result;
}
