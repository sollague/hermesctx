import path from "node:path";
import fg from "fast-glob";
import ignore, { type Ignore } from "ignore";
import type { FileEntry } from "../../domain/entities/FileEntry.js";
import {
  SecurityPolicy,
  defaultSecurityPolicy,
} from "../../domain/policies/SecurityPolicy.js";
import { detectSqlDataWarning } from "../../domain/policies/SqlDataHeuristic.js";
import { estimateTokens } from "../../domain/value-objects/TokenEstimate.js";
import type { FileScanner } from "../../application/ports/FileScanner.js";
import { CONTEXT_FILE_NAME } from "../../application/ports/ContextFileWriter.js";
import { SecureFileReader } from "./SecureFileReader.js";

export const DEFAULT_MAX_FILE_SIZE_BYTES = 512 * 1024;
export const MAX_GITIGNORE_BYTES = 1024 * 1024;
export const BINARY_SNIFF_BYTES = 512;

/**
 * Extensiones binarias conocidas. Se consulta este Set en O(1) antes de
 * cualquier lectura/estadística y también alimenta la brace expansion de
 * fast-glob para no recorrer esos archivos.
 */
export const BINARY_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "ico",
  "bmp",
  "tif",
  "tiff",
  "avif",
  "heic",
  "psd",
  "pdf",
  "zip",
  "tar",
  "gz",
  "tgz",
  "bz2",
  "xz",
  "7z",
  "rar",
  "jar",
  "war",
  "class",
  "wasm",
  "mp4",
  "mov",
  "avi",
  "mkv",
  "webm",
  "mp3",
  "wav",
  "flac",
  "ogg",
  "m4a",
  "aac",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "exe",
  "dll",
  "so",
  "dylib",
  "bin",
  "o",
  "obj",
  "a",
  "lib",
  "pyc",
  "pyo",
  "node",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "odp",
]);

const BINARY_BRACE_PATTERN = `**/*.{${[...BINARY_EXTENSIONS].sort().join(",")}}`;

const EXCLUDED_DIRECTORIES = [
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
] as const;

const LOCK_FILES = [
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "npm-shrinkwrap.json",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "poetry.lock",
  "Pipfile.lock",
  "composer.lock",
  "Gemfile.lock",
  "flake.lock",
  "go.sum",
  "packages.lock.json",
  "pubspec.lock",
  "mix.lock",
  "Podfile.lock",
  "gradle.lockfile",
] as const;

/** Exclusiones predeterminadas, siempre combinadas con .gitignore. */
export const DEFAULT_EXCLUSION_PATTERNS: readonly string[] = [
  ...EXCLUDED_DIRECTORIES.map((directory) => `**/${directory}/**`),
  ...LOCK_FILES.map((lockFile) => `**/${lockFile}`),
  BINARY_BRACE_PATTERN,
];

export interface FastGlobScannerOptions {
  maxFileSizeBytes?: number;
  policy?: SecurityPolicy;
}

/** Extensión en minúsculas sin punto; cadena vacía para archivos sin extensión. */
export function extensionOf(relativePath: string): string {
  return path.posix.extname(relativePath).slice(1).toLowerCase();
}

/**
 * Escáner de solo lectura basado en fast-glob + ignore.
 *
 * La política de archivos sensibles se aplica aquí, antes de leer contenido,
 * y no puede ser anulada por .gitignore. Cualquier error en un archivo se
 * aísla y se omite ese archivo sin detener el resto del escaneo.
 */
export class FastGlobScanner implements FileScanner {
  private readonly maxFileSizeBytes: number;
  private readonly policy: SecurityPolicy;

  constructor(options: FastGlobScannerOptions = {}) {
    this.maxFileSizeBytes =
      options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
    if (!Number.isSafeInteger(this.maxFileSizeBytes) || this.maxFileSizeBytes <= 0) {
      throw new RangeError("maxFileSizeBytes debe ser un entero positivo.");
    }
    this.policy = options.policy ?? defaultSecurityPolicy;
  }

  async scan(rootDir: string): Promise<FileEntry[]> {
    const reader = await SecureFileReader.create(rootDir);
    const ignoreFilter = await this.loadGitignore(reader);

    const candidates = await fg("**/*", {
      cwd: reader.rootPath,
      absolute: false,
      dot: true,
      onlyFiles: true,
      followSymbolicLinks: false,
      unique: true,
      braceExpansion: true,
      suppressErrors: true,
      ignore: [...DEFAULT_EXCLUSION_PATTERNS],
    });

    const sortedCandidates = [...candidates].sort((left, right) =>
      left < right ? -1 : left > right ? 1 : 0,
    );

    const entries: FileEntry[] = [];
    for (const candidate of sortedCandidates) {
      try {
        const entry = await this.processCandidate(reader, ignoreFilter, candidate);
        if (entry !== null) {
          entries.push(entry);
        }
      } catch {
        // Error individual (archivo cambiado, permiso, tamaño, ruta no
        // confiable...): se omite y se continúa con el resto.
        continue;
      }
    }

    return entries;
  }

  private async loadGitignore(reader: SecureFileReader): Promise<Ignore> {
    const ignoreFilter = ignore();
    const gitignore = await reader.tryReadUtf8(".gitignore", MAX_GITIGNORE_BYTES);
    if (gitignore !== null && gitignore.content.length > 0) {
      ignoreFilter.add(gitignore.content);
    }
    return ignoreFilter;
  }

  private async processCandidate(
    reader: SecureFileReader,
    ignoreFilter: Ignore,
    candidate: string,
  ): Promise<FileEntry | null> {
    // 0. El archivo de contexto generado no se incluye a sí mismo, aunque
    // .gitignore no lo excluya.
    if (candidate === CONTEXT_FILE_NAME) {
      return null;
    }

    // 1. La lista negra manda siempre, antes de .gitignore y de leer nada.
    if (this.policy.isSensitiveFile(candidate)) {
      return null;
    }

    // 2. Reglas de .gitignore (respetan negaciones del propio .gitignore).
    if (ignoreFilter.ignores(candidate)) {
      return null;
    }

    // 3. Filtro O(1) de extensiones binarias antes de tocar el filesystem.
    const extension = extensionOf(candidate);
    if (BINARY_EXTENSIONS.has(extension)) {
      return null;
    }

    // 4. Archivos sin extensión: sniff de 512 bytes en busca de NUL. El
    // descriptor se cierra dentro de readPrefix y nunca se carga el archivo
    // completo solo para decidir si es binario.
    if (extension === "") {
      const prefix = await reader.readPrefix(candidate, BINARY_SNIFF_BYTES);
      if (prefix.bytes.includes(0)) {
        return null;
      }
      if (prefix.size > this.maxFileSizeBytes) {
        return null;
      }
    }

    // 5. Lectura completa segura con límite de tamaño.
    const { content } = await reader.readUtf8(candidate, this.maxFileSizeBytes);
    const warning = detectSqlDataWarning(candidate, content);

    return {
      path: candidate,
      extension,
      content,
      rawTokens: estimateTokens(content),
      mode: "none",
      ...(warning !== undefined ? { warning } : {}),
    };
  }
}
