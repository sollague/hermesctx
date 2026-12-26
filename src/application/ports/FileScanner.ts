import type { FileEntry } from "../../domain/entities/FileEntry.js";

/** Contrato para explorar un proyecto de solo lectura. */
export interface FileScanner {
  /**
   * Escanea rootDir y devuelve únicamente archivos permitidos por la política
   * de seguridad, .gitignore, exclusiones y límites del adaptador.
   */
  scan(rootDir: string): Promise<FileEntry[]>;
}
