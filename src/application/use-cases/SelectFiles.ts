import {
  nextIncludeMode,
  type IncludeMode,
} from "../../domain/value-objects/IncludeMode.js";
import type { FileEntry } from "../../domain/entities/FileEntry.js";
import { UnknownSelectionPathError } from "../errors/ContextErrors.js";

export type CycleSelectionResult =
  | {
      status: "updated";
      entries: FileEntry[];
      path: string;
      mode: IncludeMode;
    }
  | {
      status: "confirmation-required";
      entries: readonly FileEntry[];
      path: string;
    };

/**
 * Administra el ciclo none -> full -> compressed -> none.
 *
 * Los archivos con warning "sql-data" no pasan de none a incluido sin una
 * confirmación explícita. Al volver a none se revoca esa confirmación.
 */
export class SelectFiles {
  cycle(entries: readonly FileEntry[], path: string): CycleSelectionResult {
    const index = entries.findIndex((entry) => entry.path === path);
    const entry = entries[index];
    if (index === -1 || entry === undefined) {
      throw new UnknownSelectionPathError(path);
    }

    const nextMode = nextIncludeMode(entry.mode);
    if (
      nextMode !== "none" &&
      entry.warning === "sql-data" &&
      entry.sqlConfirmed !== true
    ) {
      return {
        status: "confirmation-required",
        entries,
        path,
      };
    }

    const updatedEntry: FileEntry = { ...entry, mode: nextMode };
    if (entry.warning === "sql-data") {
      updatedEntry.sqlConfirmed = nextMode !== "none";
    }

    const updatedEntries = entries.map((candidate, candidateIndex) =>
      candidateIndex === index ? updatedEntry : candidate,
    );

    return {
      status: "updated",
      entries: updatedEntries,
      path,
      mode: nextMode,
    };
  }

  /**
   * Confirma la inclusión de un archivo SQL pendiente. Lo incluye en modo
   * completo; los ciclos posteriores pueden pasarlo a comprimido.
   */
  confirmSqlInclusion(
    entries: readonly FileEntry[],
    path: string,
  ): FileEntry[] {
    const index = entries.findIndex((entry) => entry.path === path);
    const entry = entries[index];
    if (index === -1 || entry === undefined) {
      throw new UnknownSelectionPathError(path);
    }

    if (entry.warning !== "sql-data") {
      return entries.map((candidate) => ({ ...candidate }));
    }

    const confirmed: FileEntry = {
      ...entry,
      mode: "full",
      sqlConfirmed: true,
    };

    return entries.map((candidate, candidateIndex) =>
      candidateIndex === index ? confirmed : candidate,
    );
  }
}
