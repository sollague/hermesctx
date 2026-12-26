import type { FileEntry } from "../../domain/entities/FileEntry.js";
import type {
  ContextStats,
  ProjectContext,
} from "../../domain/entities/ProjectContext.js";
import { estimateTokens } from "../../domain/value-objects/TokenEstimate.js";
import {
  formatProjectMarkdown,
  type MarkdownSourceFile,
} from "../../domain/services/MarkdownContextFormatter.js";
import type { ContentCompressor } from "../ports/ContentCompressor.js";
import type { ContentSanitizer } from "../ports/ContentSanitizer.js";
import {
  NoFilesSelectedError,
  UnconfirmedSqlFileError,
} from "../errors/ContextErrors.js";

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Genera el contexto Markdown exclusivamente con archivos seleccionados.
 *
 * Flujo obligatorio: elegir contenido -> formatear -> sanitizar el documento
 * completo -> calcular estadísticas -> devolver solo el resultado sanitizado.
 */
export class GenerateContext {
  constructor(
    private readonly compressor: ContentCompressor,
    private readonly sanitizer: ContentSanitizer,
  ) {}

  execute(entries: readonly FileEntry[]): ProjectContext {
    const selected = entries.filter((entry) => entry.mode !== "none");
    if (selected.length === 0) {
      throw new NoFilesSelectedError();
    }

    const unconfirmed = selected.find(
      (entry) => entry.warning === "sql-data" && entry.sqlConfirmed !== true,
    );
    if (unconfirmed !== undefined) {
      throw new UnconfirmedSqlFileError(unconfirmed.path);
    }

    let originalTokens = 0;
    let outputTokens = 0;
    let fullFiles = 0;
    let compressedFiles = 0;

    const sourceFiles: MarkdownSourceFile[] = selected.map((entry) => {
      originalTokens += entry.rawTokens;

      if (entry.mode === "full") {
        fullFiles += 1;
        outputTokens += entry.rawTokens;
        return {
          path: entry.path,
          extension: entry.extension,
          content: entry.content,
        };
      }

      const compressed =
        entry.compressed ??
        this.compressor.compress({
          path: entry.path,
          extension: entry.extension,
          content: entry.content,
        });
      compressedFiles += 1;
      outputTokens += estimateTokens(compressed);

      return {
        path: entry.path,
        extension: entry.extension,
        content: compressed,
      };
    });

    const markdown = formatProjectMarkdown(sourceFiles);
    const sanitized = this.sanitizer.sanitize(markdown);
    const savedTokens = originalTokens - outputTokens;
    const savingsPercent =
      originalTokens === 0
        ? 0
        : roundOneDecimal((savedTokens / originalTokens) * 100);

    const stats: ContextStats = {
      totalFiles: entries.length,
      selectedFiles: selected.length,
      fullFiles,
      compressedFiles,
      originalTokens,
      outputTokens,
      savedTokens,
      savingsPercent,
      markdownTokens: estimateTokens(sanitized.sanitizedText),
      redactedCount: sanitized.redactedCount,
    };

    return {
      markdown: sanitized.sanitizedText,
      stats,
    };
  }
}
