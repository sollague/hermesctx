import type { IncludeMode } from "../value-objects/IncludeMode.js";

export interface FileEntry {
  /** Ruta relativa a la raíz del proyecto, con separadores "/". */
  path: string;
  /** Extensión en minúsculas y sin punto; cadena vacía si no tiene. */
  extension: string;
  /** Contenido leído en memoria. Nunca debe mostrarse ni copiarse sin sanitizar. */
  content: string;
  rawTokens: number;
  compressed?: string;
  compressedTokens?: number;
  mode: IncludeMode;
  warning?: "sql-data";
  /**
   * Confirmación explícita para incluir un archivo con warning "sql-data".
   * La establece SelectFiles tras la confirmación del usuario.
   */
  sqlConfirmed?: boolean;
}
