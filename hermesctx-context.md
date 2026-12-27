# Project Context

## File Tree

- src/application/ports/Clipboard.ts
- src/application/ports/ContentCompressor.ts
- src/application/ports/ContextFileWriter.ts
- src/presentation/tui/StatusBar.tsx
- src/presentation/tui/hooks/useFileNavigation.ts
- src/presentation/tui/text.ts

## Files

### src/application/ports/Clipboard.ts

```ts
/** Contrato para entregar texto al portapapeles local del usuario. */
export interface Clipboard {
  writeText(text: string): Promise<void>;
}
```

### src/application/ports/ContentCompressor.ts

```ts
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
```

### src/application/ports/ContextFileWriter.ts

```ts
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
```

### src/presentation/tui/StatusBar.tsx

```tsx
import React from "react";
import { Box, Text } from "ink";
import type { ContextStats } from "../../domain/entities/ProjectContext.js";
import type {
  PanelFocus,
  PendingConfirmation,
  StatusMessage,
} from "./types.js";
import {
  formatInteger,
  formatSavings,
  redactedLabel,
} from "./text.js";

export const STATUS_BAR_HEIGHT = 7;

export interface StatusBarProps {
  stats: ContextStats;
  message: StatusMessage | null;
  pendingConfirmation: PendingConfirmation | null;
  focus: PanelFocus;
  filterActive: boolean;
  canCopy: boolean;
  copying: boolean;
  saving: boolean;
  loading: boolean;
  scanFailed: boolean;
}

const TONE_COLOR: Readonly<
  Record<StatusMessage["tone"], "cyan" | "green" | "yellow" | "red">
> = {
  info: "cyan",
  success: "green",
  warning: "yellow",
  error: "red",
};

interface ActivityLine {
  text: string;
  color?: "cyan" | "green" | "yellow" | "red";
}

function resolveActivityLine({
  stats,
  message,
  pendingConfirmation,
  canCopy,
  copying,
  saving,
  loading,
  scanFailed,
}: Pick<
  StatusBarProps,
  | "stats"
  | "message"
  | "pendingConfirmation"
  | "canCopy"
  | "copying"
  | "saving"
  | "loading"
  | "scanFailed"
>): ActivityLine { /* ... */ }

/**
 * Panel inferior de resumen, seguridad y atajos. Todos los datos provienen de
 * ContextStats calculado por los casos de uso; aquí solo se formatean.
 */
export function StatusBar({
  stats,
  message,
  pendingConfirmation,
  focus,
  filterActive,
  canCopy,
  copying,
  saving,
  loading,
  scanFailed,
}: StatusBarProps) { /* ... */ }
```

### src/presentation/tui/hooks/useFileNavigation.ts

```ts
import { useCallback, useEffect, useState } from "react";

export interface FileNavigation {
  selectedIndex: number;
  move: (delta: number) => void;
  reset: () => void;
}

/**
 * Navegación temporal del cursor sobre la lista de archivos.
 * El índice queda siempre dentro de [0, count - 1].
 */
export function useFileNavigation(count: number): FileNavigation { /* ... */ }
```

### src/presentation/tui/text.ts

```ts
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

export function copySuccessMessage(redactedCount: number): string { /* ... */ }

export function redactedLabel(redactedCount: number): string { /* ... */ }

export function formatInteger(value: number): string { /* ... */ }

export function formatSavings(percent: number): string { /* ... */ }

export function splitContentLines(content: string): string[] { /* ... */ }

export function modeSymbol(mode: IncludeMode): string { /* ... */ }

export function modeLabel(mode: IncludeMode): string { /* ... */ }

export function modeColor(
  mode: IncludeMode,
): "green" | "magenta" | "gray" { /* ... */ }
```
