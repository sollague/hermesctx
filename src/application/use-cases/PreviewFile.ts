import type { FileEntry } from "../../domain/entities/FileEntry.js";
import type { IncludeMode } from "../../domain/value-objects/IncludeMode.js";
import { estimateTokens } from "../../domain/value-objects/TokenEstimate.js";
import { languageForExtension } from "../../domain/services/MarkdownContextFormatter.js";
import type { ContentCompressor } from "../ports/ContentCompressor.js";
import type { ContentSanitizer } from "../ports/ContentSanitizer.js";

export interface FilePreview {
  path: string;
  mode: IncludeMode;
  language: string;
  /** Contenido siempre sanitizado, o mensaje informativo si está excluido. */
  content: string;
  tokens: number;
  redactedCount: number;
  warning?: "sql-data";
}

const EXCLUDED_MESSAGE =
  "Archivo excluido de la generación.\n\nPulsa Espacio para incluir su contenido completo.";

/**
 * Proyección segura de un archivo para la vista previa. La sanitización se
 * aplica después de elegir y comprimir el contenido, sea cual sea el modo.
 */
export class PreviewFile {
  constructor(
    private readonly compressor: ContentCompressor,
    private readonly sanitizer: ContentSanitizer,
  ) {}

  execute(entry: FileEntry): FilePreview {
    const base = {
      path: entry.path,
      mode: entry.mode,
      language: languageForExtension(entry.extension),
      ...(entry.warning !== undefined ? { warning: entry.warning } : {}),
    };

    if (entry.mode === "none") {
      const sanitized = this.sanitizer.sanitize(EXCLUDED_MESSAGE);
      return {
        ...base,
        content: sanitized.sanitizedText,
        tokens: 0,
        redactedCount: sanitized.redactedCount,
      };
    }

    const rawContent =
      entry.mode === "full"
        ? entry.content
        : (entry.compressed ??
          this.compressor.compress({
            path: entry.path,
            extension: entry.extension,
            content: entry.content,
          }));

    const sanitized = this.sanitizer.sanitize(rawContent);
    return {
      ...base,
      content: sanitized.sanitizedText,
      tokens: estimateTokens(sanitized.sanitizedText),
      redactedCount: sanitized.redactedCount,
    };
  }
}
