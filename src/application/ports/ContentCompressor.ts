export interface CompressionInput {
  /** Ruta relativa; el compresor puede usar el nombre base (p. ej. SVG). */
  path: string;
  /** Extensión en minúsculas y sin punto. */
  extension: string;
  content: string;
}

/** Contrato para comprimir contenido preservando estructura relevante. */
export interface ContentCompressor {
  compress(input: CompressionInput): string;
}
