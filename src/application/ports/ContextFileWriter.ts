/** Nombre fijo del archivo de contexto dentro de la raíz escaneada. */
export const CONTEXT_FILE_NAME = "hermesctx-context.md";

export interface ContextFileWriteOptions {
  readonly overwrite?: boolean;
}

/**
 * Contrato para guardar el Markdown sanitizado en la raíz del proyecto.
 * El nombre del archivo es fijo y no se acepta una ruta arbitraria.
 */
export interface ContextFileWriter {
  write(
    rootDir: string,
    content: string,
    options?: ContextFileWriteOptions,
  ): Promise<void>;
}
