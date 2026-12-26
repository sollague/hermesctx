import type { SanitizationResult } from "../../domain/value-objects/SanitizationResult.js";

/** Contrato del servicio obligatorio de sanitización de secretos. */
export interface ContentSanitizer {
  sanitize(text: string): SanitizationResult;
}
