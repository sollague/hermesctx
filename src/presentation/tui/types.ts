import type { IncludeMode } from "../../domain/value-objects/IncludeMode.js";

export type PanelFocus = "files" | "preview";

export type PendingConfirmation = "sql" | "overwrite";

export type MessageTone = "info" | "success" | "warning" | "error";

export interface StatusMessage {
  text: string;
  tone: MessageTone;
}

/** Proyección mínima de un archivo para el panel de archivos. */
export interface FileRow {
  path: string;
  mode: IncludeMode;
  warning?: "sql-data";
}
