import { constants as fsConstants, type Stats } from "node:fs";
import {
  lstat,
  open,
  realpath,
  type FileHandle,
} from "node:fs/promises";
import path from "node:path";

export class UnsafeFileAccessError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "UnsafeFileAccessError";
  }
}

export class FileTooLargeError extends Error {
  constructor(
    readonly path: string,
    readonly sizeBytes: number,
    readonly maxBytes: number,
  ) {
    super(`El archivo supera el límite de ${maxBytes} bytes: ${path}`);
    this.name = "FileTooLargeError";
  }
}

export class FileChangedDuringReadError extends Error {
  constructor(
    readonly path: string,
    options?: ErrorOptions,
  ) {
    super(`El archivo cambió durante la validación o lectura: ${path}`, options);
    this.name = "FileChangedDuringReadError";
  }
}

export function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

export interface SecureTextRead {
  content: string;
  size: number;
}

export interface SecurePrefixRead {
  bytes: Buffer;
  size: number;
}

interface OpenedFile {
  handle: FileHandle;
  targetPath: string;
  canonicalPath: string;
  stats: Stats;
}

/**
 * Lector de solo lectura confinado a una raíz canónica.
 *
 * No es posible eliminar por completo las carreras TOCTOU con las APIs
 * portables de Node: se combinan lstat por componente, realpath, O_NOFOLLOW
 * (cuando la plataforma lo ofrece), comparación de dev/ino y revalidación
 * después de abrir. Ante cualquier discrepancia se falla de forma segura.
 */
export class SecureFileReader {
  private constructor(readonly rootPath: string) {}

  static async create(rootDir: string): Promise<SecureFileReader> {
    if (typeof rootDir !== "string" || rootDir.trim().length === 0) {
      throw new UnsafeFileAccessError("El directorio raíz no es válido.");
    }

    let canonicalRoot: string;
    try {
      canonicalRoot = await realpath(path.resolve(rootDir));
    } catch (cause) {
      throw new UnsafeFileAccessError(
        "El directorio raíz no existe o no es accesible.",
        { cause },
      );
    }

    const stats = await lstat(canonicalRoot);
    if (!stats.isDirectory()) {
      throw new UnsafeFileAccessError("La raíz debe ser un directorio.");
    }

    return new SecureFileReader(canonicalRoot);
  }

  /** Indica si una ruta absoluta ya resuelta permanece dentro de la raíz. */
  contains(absolutePath: string): boolean {
    const relative = path.relative(this.rootPath, absolutePath);
    return (
      relative.length > 0 &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    );
  }

  /**
   * Convierte una ruta relativa en absoluta rechazando cualquier intento de
   * escape, rutas absolutas, backslashes, NUL y componentes ".." o ".".
   */
  private resolveWithinRoot(relativePath: string): {
    targetPath: string;
    segments: string[];
  } {
    if (relativePath.length === 0 || relativePath.includes("\0")) {
      throw new UnsafeFileAccessError("Ruta relativa vacía o con NUL.");
    }
    if (
      path.isAbsolute(relativePath) ||
      path.win32.isAbsolute(relativePath) ||
      relativePath.startsWith("/") ||
      relativePath.includes("\\")
    ) {
      throw new UnsafeFileAccessError(
        `Se rechaza una ruta absoluta o con separadores no permitidos: ${relativePath}`,
      );
    }

    const segments = relativePath.split("/");
    if (
      segments.some(
        (segment) => segment.length === 0 || segment === "." || segment === "..",
      )
    ) {
      throw new UnsafeFileAccessError(
        `Se rechaza una ruta con componentes no canónicos: ${relativePath}`,
      );
    }
    if (
      process.platform === "win32" &&
      segments.some((segment) => segment.includes(":"))
    ) {
      throw new UnsafeFileAccessError(
        `Se rechaza una ruta con unidad o flujo alternativo: ${relativePath}`,
      );
    }

    const targetPath = path.resolve(this.rootPath, ...segments);
    if (!this.contains(targetPath)) {
      throw new UnsafeFileAccessError(
        `La ruta resuelta escapa del directorio raíz: ${relativePath}`,
      );
    }

    return { targetPath, segments };
  }

  /**
   * Verifica con lstat cada componente desde la raíz. Rechaza symlinks en
   * cualquier posición y exige directorios intermedios y un archivo regular.
   */
  private async inspectComponents(segments: readonly string[]): Promise<Stats> {
    let current = this.rootPath;
    let finalStats: Stats | undefined;

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      if (segment === undefined) {
        throw new UnsafeFileAccessError("Componente de ruta inválido.");
      }
      current = path.join(current, segment);

      let stats: Stats;
      try {
        stats = await lstat(current);
      } catch (cause) {
        if (isErrnoException(cause) && cause.code === "ENOENT") {
          throw cause;
        }
        throw new UnsafeFileAccessError(
          `No se pudo inspeccionar un componente de la ruta: ${segment}`,
          { cause },
        );
      }

      if (stats.isSymbolicLink()) {
        throw new UnsafeFileAccessError(
          `Se rechazan enlaces simbólicos: ${segments.join("/")}`,
        );
      }

      const isLast = index === segments.length - 1;
      if (!isLast && !stats.isDirectory()) {
        throw new UnsafeFileAccessError(
          `Componente intermedio no es un directorio: ${segment}`,
        );
      }
      if (isLast) {
        if (!stats.isFile()) {
          throw new UnsafeFileAccessError(
            `Solo se permiten archivos regulares: ${segments.join("/")}`,
          );
        }
        finalStats = stats;
      }
    }

    if (finalStats === undefined) {
      throw new UnsafeFileAccessError("Ruta sin archivo final.");
    }
    return finalStats;
  }

  private async openValidated(relativePath: string): Promise<OpenedFile> {
    const { targetPath, segments } = this.resolveWithinRoot(relativePath);
    const initialStats = await this.inspectComponents(segments);

    let canonicalPath: string;
    try {
      canonicalPath = await realpath(targetPath);
    } catch (cause) {
      throw new UnsafeFileAccessError(
        `No se pudo resolver la ruta canónica: ${relativePath}`,
        { cause },
      );
    }
    if (!this.contains(canonicalPath)) {
      throw new UnsafeFileAccessError(
        `La ruta canónica escapa del directorio raíz: ${relativePath}`,
      );
    }

    const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
    let handle: FileHandle;
    try {
      handle = await open(targetPath, flags);
    } catch (cause) {
      if (isErrnoException(cause) && cause.code === "ELOOP") {
        throw new UnsafeFileAccessError(
          `Se rechaza un enlace simbólico al abrir: ${relativePath}`,
          { cause },
        );
      }
      throw cause;
    }

    try {
      const fdStats = await handle.stat();
      if (!fdStats.isFile()) {
        throw new UnsafeFileAccessError(
          `El descriptor abierto no es un archivo regular: ${relativePath}`,
        );
      }
      if (fdStats.dev !== initialStats.dev || fdStats.ino !== initialStats.ino) {
        throw new FileChangedDuringReadError(relativePath);
      }

      // Revalidación posterior a la apertura: detecta swaps de ruta o de
      // componentes entre la inspección y la apertura del descriptor.
      const statsAfter = await this.inspectComponents(segments);
      let canonicalAfter: string;
      try {
        canonicalAfter = await realpath(targetPath);
      } catch (cause) {
        throw new FileChangedDuringReadError(relativePath, { cause });
      }
      if (
        canonicalAfter !== canonicalPath ||
        !this.contains(canonicalAfter) ||
        statsAfter.dev !== fdStats.dev ||
        statsAfter.ino !== fdStats.ino
      ) {
        throw new FileChangedDuringReadError(relativePath);
      }

      return { handle, targetPath, canonicalPath, stats: fdStats };
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Lee un archivo completo en memoria si no supera maxBytes. Detecta
   * crecimiento o reducción durante la lectura comparando con fstat.
   */
  async readUtf8(relativePath: string, maxBytes: number): Promise<SecureTextRead> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
      throw new RangeError("maxBytes debe ser un entero no negativo.");
    }

    const opened = await this.openValidated(relativePath);
    try {
      const stats = await opened.handle.stat();
      if (stats.size > maxBytes) {
        throw new FileTooLargeError(relativePath, stats.size, maxBytes);
      }

      const expectedSize = stats.size;
      const buffer = Buffer.alloc(expectedSize + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await opened.handle.read(
          buffer,
          total,
          buffer.length - total,
          total,
        );
        if (bytesRead === 0) {
          break;
        }
        total += bytesRead;
      }

      if (total !== expectedSize) {
        throw new FileChangedDuringReadError(relativePath);
      }

      return {
        content: buffer.subarray(0, total).toString("utf8"),
        size: total,
      };
    } finally {
      await opened.handle.close().catch(() => undefined);
    }
  }

  /**
   * Lee como máximo maxBytes iniciales. Se usa para detectar NUL en archivos
   * sin extensión sin cargar el archivo completo en memoria.
   */
  async readPrefix(relativePath: string, maxBytes: number): Promise<SecurePrefixRead> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
      throw new RangeError("maxBytes debe ser un entero no negativo.");
    }

    const opened = await this.openValidated(relativePath);
    try {
      const stats = await opened.handle.stat();
      const wanted = Math.min(stats.size, maxBytes);
      const buffer = Buffer.alloc(wanted);
      let total = 0;
      while (total < wanted) {
        const { bytesRead } = await opened.handle.read(
          buffer,
          total,
          wanted - total,
          total,
        );
        if (bytesRead === 0) {
          break;
        }
        total += bytesRead;
      }

      return { bytes: buffer.subarray(0, total), size: stats.size };
    } finally {
      await opened.handle.close().catch(() => undefined);
    }
  }

  /** Variante opcional: devuelve null únicamente si el archivo no existe. */
  async tryReadUtf8(
    relativePath: string,
    maxBytes: number,
  ): Promise<SecureTextRead | null> {
    try {
      return await this.readUtf8(relativePath, maxBytes);
    } catch (error) {
      if (isErrnoException(error) && error.code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }
}
