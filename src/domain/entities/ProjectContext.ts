export interface ContextStats {
  totalFiles: number;
  selectedFiles: number;
  fullFiles: number;
  compressedFiles: number;
  /** Suma de tokens estimados de los archivos seleccionados en estado completo. */
  originalTokens: number;
  /** Suma de tokens estimados del contenido elegido (completo o comprimido). */
  outputTokens: number;
  savedTokens: number;
  /** Porcentaje de ahorro respecto a originalTokens. Puede ser negativo. */
  savingsPercent: number;
  /** Estimación de tokens del documento Markdown final ya sanitizado. */
  markdownTokens: number;
  /** Secretos ocultados al sanitizar el documento final. */
  redactedCount: number;
}

export interface ProjectContext {
  /** Documento Markdown final, siempre sanitizado. */
  markdown: string;
  stats: ContextStats;
}

export function createEmptyContextStats(totalFiles = 0): ContextStats {
  return {
    totalFiles,
    selectedFiles: 0,
    fullFiles: 0,
    compressedFiles: 0,
    originalTokens: 0,
    outputTokens: 0,
    savedTokens: 0,
    savingsPercent: 0,
    markdownTokens: 0,
    redactedCount: 0,
  };
}
