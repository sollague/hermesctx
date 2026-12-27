import { constants as fsConstants, type Stats } from "node:fs";
import { lstat, open, type FileHandle } from "node:fs/promises";
import path from "node:path";
import {
  ContextFileExistsError,
  ContextFileWriteError,
  UnsafeContextDestinationError,
} from "../../application/errors/ContextErrors.js";
import {
  CONTEXT_FILE_NAME,
  type ContextFileWriteOptions,
  type ContextFileWriter,
} from "../../application/ports/ContextFileWriter.js";
import { isErrnoException, SecureFileReader } from "./SecureFileReader.js";

/**
 * Escritor confinado a `hermesctx-context.md` en la raíz canónica del
 * proyecto. Rechaza symlinks, directorios y cualquier archivo que no sea
 * regular, incluso cuando se solicita sobrescribir.
 */
export class SecureContextWriter implements ContextFileWriter {
  async write(
    rootDir: string,
    content: string,
    options: ContextFileWriteOptions = {},
  ): Promise<void> {
    if (typeof content !== "string") {
      throw new ContextFileWriteError();
    }

    let rootPath: string;
    try {
      const reader = await SecureFileReader.create(rootDir);
      rootPath = reader.rootPath;
      const targetPath = path.resolve(rootPath, CONTEXT_FILE_NAME);
      if (!reader.contains(targetPath)) {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME);
      }

      await this.writeFixedTarget(
        targetPath,
        content,
        options.overwrite === true,
      );
    } catch (error) {
      if (
        error instanceof ContextFileExistsError ||
        error instanceof UnsafeContextDestinationError ||
        error instanceof ContextFileWriteError
      ) {
        throw error;
      }
      throw new ContextFileWriteError({ cause: error });
    }
  }

  private async writeFixedTarget(
    targetPath: string,
    content: string,
    overwrite: boolean,
  ): Promise<void> {
    let initialStats: Stats | null = null;
    try {
      initialStats = await lstat(targetPath);
    } catch (error) {
      if (!(isErrnoException(error) && error.code === "ENOENT")) {
        throw new ContextFileWriteError({ cause: error });
      }
    }

    if (initialStats !== null) {
      if (initialStats.isSymbolicLink()) {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME);
      }
      if (!initialStats.isFile()) {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME);
      }
      if (!overwrite) {
        throw new ContextFileExistsError(CONTEXT_FILE_NAME);
      }
    }

    const noFollow = fsConstants.O_NOFOLLOW ?? 0;
    const flags =
      initialStats === null
        ? fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | noFollow
        : fsConstants.O_WRONLY | noFollow;

    let handle: FileHandle;
    try {
      handle = await open(
        targetPath,
        flags,
        initialStats === null ? 0o600 : undefined,
      );
    } catch (error) {
      if (isErrnoException(error) && error.code === "EEXIST") {
        throw new ContextFileExistsError(CONTEXT_FILE_NAME);
      }
      if (isErrnoException(error) && error.code === "ELOOP") {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME, {
          cause: error,
        });
      }
      throw new ContextFileWriteError({ cause: error });
    }

    try {
      const fdStats = await handle.stat();
      if (!fdStats.isFile()) {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME);
      }

      const pathStats = await this.inspectTarget(targetPath);
      if (
        pathStats.isSymbolicLink() ||
        !pathStats.isFile() ||
        pathStats.dev !== fdStats.dev ||
        pathStats.ino !== fdStats.ino ||
        (initialStats !== null &&
          (fdStats.dev !== initialStats.dev || fdStats.ino !== initialStats.ino))
      ) {
        throw new UnsafeContextDestinationError(CONTEXT_FILE_NAME);
      }

      if (initialStats !== null) {
        await handle.truncate(0);
      }
      await handle.writeFile(content, "utf8");
    } catch (error) {
      if (
        error instanceof ContextFileExistsError ||
        error instanceof UnsafeContextDestinationError ||
        error instanceof ContextFileWriteError
      ) {
        throw error;
      }
      throw new ContextFileWriteError({ cause: error });
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  private async inspectTarget(targetPath: string): Promise<Stats> {
    try {
      return await lstat(targetPath);
    } catch (error) {
      throw new ContextFileWriteError({ cause: error });
    }
  }
}
