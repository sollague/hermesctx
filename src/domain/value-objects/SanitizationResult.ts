export interface SanitizationResult {
  sanitizedText: string;
  /** Número de coincidencias secretas ocultadas, no de archivos procesados. */
  redactedCount: number;
}
