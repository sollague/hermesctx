import type { FileEntry } from "../../domain/entities/FileEntry.js";
import type { ProjectContext } from "../../domain/entities/ProjectContext.js";
import {
  ContextFileExistsError,
  ContextFileWriteError,
  UnsafeContextDestinationError,
} from "../errors/ContextErrors.js";
import type {
  ContextFileWriteOptions,
  ContextFileWriter,
} from "../ports/ContextFileWriter.js";
import type { GenerateContext } from "./GenerateContext.js";

/**
 * Único caso de uso autorizado para escribir el contexto en el proyecto.
 * Genera y sanitiza el Markdown con GenerateContext antes de delegar la
 * escritura en el puerto, y solo escribe el nombre fijo del adaptador.
 */
export class SaveContext {
  constructor(
    private readonly generateContext: GenerateContext,
    private readonly fileWriter: ContextFileWriter,
  ) {}

  async execute(
    rootDir: string,
    entries: readonly FileEntry[],
    options: ContextFileWriteOptions = {},
  ): Promise<ProjectContext> {
    // Si GenerateContext falla (sin selección o SQL sin confirmar), no se
    // toca el sistema de archivos.
    const context = this.generateContext.execute(entries);

    try {
      await this.fileWriter.write(rootDir, context.markdown, {
        overwrite: options.overwrite === true,
      });
    } catch (error) {
      if (
        error instanceof ContextFileExistsError ||
        error instanceof UnsafeContextDestinationError ||
        error instanceof ContextFileWriteError
      ) {
        throw error;
      }
      throw new ContextFileWriteError({ cause: error });
    }

    return context;
  }
}
