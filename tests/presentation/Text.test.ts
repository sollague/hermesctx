import { describe, expect, it } from "vitest";
import {
  UI_MESSAGES,
  copySuccessMessage,
  formatSavings,
  modeSymbol,
  redactedLabel,
} from "../../src/presentation/tui/text.js";

describe("Mensajes y formato de la TUI", () => {
  it("mantiene los mensajes breves exactos requeridos", () => {
    expect(UI_MESSAGES.noSelection).toBe("No hay archivos seleccionados.");
    expect(UI_MESSAGES.clipboardError).toBe(
      "No se pudo acceder al portapapeles.",
    );
    expect(UI_MESSAGES.sqlConfirmation).toBe(
      "Confirmación requerida: archivo SQL.",
    );
    expect(UI_MESSAGES.saveSuccess).toBe(
      "Contexto guardado en hermesctx-context.md.",
    );
    expect(UI_MESSAGES.saveError).toBe(
      "No se pudo guardar el contexto en hermesctx-context.md.",
    );
    expect(UI_MESSAGES.unsafeSaveDestination).toBe(
      "No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.",
    );
  });

  it("resume el éxito de copia según la cantidad de secretos ocultados", () => {
    expect(copySuccessMessage(0)).toBe("Copiado correctamente.");
    expect(copySuccessMessage(1)).toBe("Copiado (1 secreto ocultado).");
    expect(copySuccessMessage(2)).toBe("Copiado (2 secretos ocultados).");
    expect(copySuccessMessage(12)).toBe("Copiado (12 secretos ocultados).");
  });

  it("formatea el porcentaje de ahorro con un decimal, incluido negativo", () => {
    expect(formatSavings(0)).toBe("0.0%");
    expect(formatSavings(37.46)).toBe("37.5%");
    expect(formatSavings(-4.2)).toBe("-4.2%");
    expect(formatSavings(Number.NaN)).toBe("0.0%");
  });

  it("representa los modos de selección y el contador de secretos", () => {
    expect(modeSymbol("none")).toBe(" ");
    expect(modeSymbol("full")).toBe("x");
    expect(modeSymbol("compressed")).toBe("~");
    expect(redactedLabel(0)).toBe("0 secretos ocultados");
    expect(redactedLabel(1)).toBe("1 secreto ocultado");
    expect(redactedLabel(2)).toBe("2 secretos ocultados");
  });
});
