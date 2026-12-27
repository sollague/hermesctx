import type { IncludeMode } from "../../domain/value-objects/IncludeMode.js";

/**
 * Mensajes breves de la interfaz. No contienen datos de archivos ni secretos.
 */
export const UI_MESSAGES = {
  noSelection: "No hay archivos seleccionados.",
  clipboardError: "No se pudo acceder al portapapeles.",
  sqlConfirmation: "Confirmación requerida: archivo SQL.",
  saveConfirmation:
    "Confirmación requerida: hermesctx-context.md ya existe. Enter sobrescribe · Esc cancela.",
  saveSuccess: "Contexto guardado en hermesctx-context.md.",
  saveError: "No se pudo guardar el contexto en hermesctx-context.md.",
  unsafeSaveDestination:
    "No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.",
  generationError: "No se pudo generar el contexto.",
  selectionError: "No se pudo actualizar la selección.",
  scanError: "No se pudo escanear el proyecto de forma segura.",
} as const;

export function copySuccessMessage(redactedCount: number): string {
  if (redactedCount <= 0) {
    return "Copiado correctamente.";
  }
  if (redactedCount === 1) {
    return "Copiado (1 secreto ocultado).";
  }
  return `Copiado (${redactedCount} secretos ocultados).`;
}

export function redactedLabel(redactedCount: number): string {
  return redactedCount === 1
    ? "1 secreto ocultado"
    : `${formatInteger(redactedCount)} secretos ocultados`;
}

export function formatInteger(value: number): string {
  return Math.trunc(value).toLocaleString("es-ES");
}

export function formatSavings(percent: number): string {
  const safe = Number.isFinite(percent) ? percent : 0;
  return `${safe.toFixed(1)}%`;
}

export function splitContentLines(content: string): string[] {
  return content.replace(/\r\n?/g, "\n").split("\n");
}

export function modeSymbol(mode: IncludeMode): string {
  switch (mode) {
    case "full":
      return "x";
    case "compressed":
      return "~";
    case "none":
      return " ";
  }
}

export function modeLabel(mode: IncludeMode): string {
  switch (mode) {
    case "full":
      return "COMPLETO";
    case "compressed":
      return "COMPRIMIDO";
    case "none":
      return "EXCLUIDO";
  }
}

export function modeColor(
  mode: IncludeMode,
): "green" | "magenta" | "gray" {
  switch (mode) {
    case "full":
      return "green";
    case "compressed":
      return "magenta";
    case "none":
      return "gray";
  }
}
