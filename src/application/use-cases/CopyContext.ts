import type { FileEntry } from "../../domain/entities/FileEntry.js";
import type { ProjectContext } from "../../domain/entities/ProjectContext.js";
import type { Clipboard } from "../ports/Clipboard.js";
import { ClipboardUnavailableError } from "../errors/ContextErrors.js";
import type { GenerateContext } from "./GenerateContext.js";

/**
 * Único caso de uso autorizado para escribir en el portapapeles.
 * Solo entrega a Clipboard el markdown ya sanitizado por GenerateContext.
 */
export class CopyContext {
  constructor(
    private readonly generateContext: GenerateContext,
    private readonly clipboard: Clipboard,
  ) {}

  async execute(entries: readonly FileEntry[]): Promise<ProjectContext> {
    const context = this.generateContext.execute(entries);

    // Si GenerateContext falla, no se llega a escribir nada en el portapapeles.
    try {
      await this.clipboard.writeText(context.markdown);
    } catch (cause) {
      throw new ClipboardUnavailableError({ cause });
    }

    return context;
  }
}
