import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Box, useApp, useInput } from "ink";
import type { FileEntry } from "../../domain/entities/FileEntry.js";
import { createEmptyContextStats } from "../../domain/entities/ProjectContext.js";
import { isIncluded } from "../../domain/value-objects/IncludeMode.js";
import {
  ClipboardUnavailableError,
  NoFilesSelectedError,
  UnconfirmedSqlFileError,
} from "../../application/errors/ContextErrors.js";
import type { CopyContext } from "../../application/use-cases/CopyContext.js";
import type { GenerateContext } from "../../application/use-cases/GenerateContext.js";
import type { PreviewFile, FilePreview } from "../../application/use-cases/PreviewFile.js";
import type { ScanProject } from "../../application/use-cases/ScanProject.js";
import type { SelectFiles } from "../../application/use-cases/SelectFiles.js";
import { FileTreePanel } from "./FileTreePanel.js";
import { PreviewPanel } from "./PreviewPanel.js";
import { STATUS_BAR_HEIGHT, StatusBar } from "./StatusBar.js";
import { useFileNavigation } from "./hooks/useFileNavigation.js";
import { useTerminalSize } from "./hooks/useTerminalSize.js";
import {
  UI_MESSAGES,
  copySuccessMessage,
  splitContentLines,
} from "./text.js";
import type {
  FileRow,
  PanelFocus,
  StatusMessage,
} from "./types.js";

export interface AppProps {
  rootDir: string;
  scanProject: ScanProject;
  selectFiles: SelectFiles;
  previewFile: PreviewFile;
  generateContext: GenerateContext;
  copyContext: CopyContext;
}

const MIN_TOTAL_HEIGHT = 14;
const MESSAGE_DURATION_MS = 4000;

/**
 * Composición de la TUI. Mantiene exclusivamente estado de presentación
 * (foco, cursor, scroll, confirmación pendiente y mensajes) y delega toda
 * regla de negocio en los casos de uso inyectados.
 */
export function App({
  rootDir,
  scanProject,
  selectFiles,
  previewFile,
  generateContext,
  copyContext,
}: AppProps) {
  const { exit } = useApp();
  const { columns, rows } = useTerminalSize();

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);
  const [focus, setFocus] = useState<PanelFocus>("files");
  const [pendingSqlPath, setPendingSqlPath] = useState<string | null>(null);
  const [message, setMessage] = useState<StatusMessage | null>(null);
  const [previewScroll, setPreviewScroll] = useState(0);
  const [copying, setCopying] = useState(false);

  const navigation = useFileNavigation(entries.length);
  const currentEntry = entries[navigation.selectedIndex];

  // Escaneo inicial. La raíz la aporta el punto de entrada, no la TUI.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setScanError(null);
    setPendingSqlPath(null);
    setMessage(null);

    scanProject
      .execute(rootDir)
      .then((scanned) => {
        if (!active) {
          return;
        }
        setEntries(scanned);
        setLoading(false);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setEntries([]);
        setScanError(UI_MESSAGES.scanError);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [rootDir, scanProject]);

  // Vista previa sanitizada del archivo bajo el cursor. Se deriva de forma
  // síncrona para que nunca quede asociada al archivo anterior.
  const preview = useMemo<FilePreview | undefined>(
    () =>
      currentEntry === undefined
        ? undefined
        : previewFile.execute(currentEntry),
    [currentEntry, previewFile],
  );

  // Resumen y contador de secretos: se recalcula con el mismo caso de uso que
  // genera el contexto, por lo que nunca existe una ruta de salida sin sanitizar.
  const stats = useMemo(() => {
    if (entries.length === 0) {
      return createEmptyContextStats(0);
    }
    try {
      return generateContext.execute(entries).stats;
    } catch {
      return createEmptyContextStats(entries.length);
    }
  }, [entries, generateContext]);

  const selectedFileCount = useMemo(
    () => entries.filter((entry) => isIncluded(entry.mode)).length,
    [entries],
  );

  useEffect(() => {
    setPreviewScroll(0);
  }, [preview]);

  useEffect(() => {
    if (message === null) {
      return;
    }
    const timer = setTimeout(() => {
      setMessage(null);
    }, MESSAGE_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [message]);

  const previewLines = useMemo(
    () => (preview === undefined ? [] : splitContentLines(preview.content)),
    [preview],
  );

  // Layout: una fila menos que la terminal para evitar scroll por el newline
  // final de Ink en modo inline.
  const totalHeight = Math.max(MIN_TOTAL_HEIGHT, rows - 1);
  const mainHeight = totalHeight - STATUS_BAR_HEIGHT;
  const visibleFileRows = Math.max(1, mainHeight - 3);
  const warningRows = preview?.warning === "sql-data" ? 1 : 0;
  const previewMaxLines = Math.max(1, mainHeight - 4 - warningRows);
  const leftWidth = Math.max(
    20,
    Math.min(46, Math.floor(columns * 0.36)),
  );
  const maxPreviewScroll = Math.max(0, previewLines.length - previewMaxLines);

  useEffect(() => {
    setPreviewScroll((current) => Math.min(current, maxPreviewScroll));
  }, [maxPreviewScroll]);

  const fileRows: FileRow[] = useMemo(
    () =>
      entries.map((entry) => ({
        path: entry.path,
        mode: entry.mode,
        ...(entry.warning !== undefined ? { warning: entry.warning } : {}),
      })),
    [entries],
  );

  const canCopy =
    pendingSqlPath === null && !copying && selectedFileCount > 0;

  const setWarningMessage = useCallback((text: string) => {
    setMessage({ text, tone: "warning" });
  }, []);

  const handleMove = useCallback(
    (delta: number) => {
      if (focus === "files") {
        navigation.move(delta);
        return;
      }
      setPreviewScroll((current) =>
        Math.min(maxPreviewScroll, Math.max(0, current + delta)),
      );
    },
    [focus, maxPreviewScroll, navigation],
  );

  const handleCycle = useCallback(() => {
    const entry = entries[navigation.selectedIndex];
    if (entry === undefined) {
      return;
    }
    try {
      const outcome = selectFiles.cycle(entries, entry.path);
      if (outcome.status === "confirmation-required") {
        setPendingSqlPath(outcome.path);
        setWarningMessage(UI_MESSAGES.sqlConfirmation);
        return;
      }
      setEntries(outcome.entries);
      setMessage(null);
    } catch {
      setMessage({ text: UI_MESSAGES.selectionError, tone: "error" });
    }
  }, [entries, navigation.selectedIndex, selectFiles, setWarningMessage]);

  const handleConfirmSql = useCallback(() => {
    if (pendingSqlPath === null) {
      return;
    }
    try {
      setEntries(selectFiles.confirmSqlInclusion(entries, pendingSqlPath));
      setPendingSqlPath(null);
      setMessage(null);
    } catch {
      setPendingSqlPath(null);
      setMessage({ text: UI_MESSAGES.selectionError, tone: "error" });
    }
  }, [entries, pendingSqlPath, selectFiles]);

  const handleCancelSql = useCallback(() => {
    setPendingSqlPath(null);
    setMessage(null);
  }, []);

  const handleCopy = useCallback(async () => {
    if (copying) {
      return;
    }
    if (pendingSqlPath !== null) {
      setWarningMessage(UI_MESSAGES.sqlConfirmation);
      return;
    }
    if (selectedFileCount === 0) {
      setWarningMessage(UI_MESSAGES.noSelection);
      return;
    }

    setCopying(true);
    setMessage(null);
    try {
      const context = await copyContext.execute(entries);
      setMessage({
        text: copySuccessMessage(context.stats.redactedCount),
        tone: "success",
      });
    } catch (error) {
      if (error instanceof ClipboardUnavailableError) {
        setMessage({ text: UI_MESSAGES.clipboardError, tone: "error" });
      } else if (error instanceof UnconfirmedSqlFileError) {
        setWarningMessage(UI_MESSAGES.sqlConfirmation);
      } else if (error instanceof NoFilesSelectedError) {
        setWarningMessage(UI_MESSAGES.noSelection);
      } else {
        setMessage({ text: UI_MESSAGES.generationError, tone: "error" });
      }
    } finally {
      setCopying(false);
    }
  }, [
    copying,
    copyContext,
    entries,
    pendingSqlPath,
    selectedFileCount,
    setWarningMessage,
  ]);

  useInput((input, key) => {
    if ((key.ctrl && input === "c") || input === "q") {
      exit();
      return;
    }

    if (loading || scanError !== null) {
      return;
    }

    // Con una confirmación SQL pendiente, solo se admite confirmar/cancelar
    // (o intentar copiar, que muestra el aviso correspondiente).
    if (pendingSqlPath !== null) {
      if (key.return) {
        handleConfirmSql();
      } else if (key.escape) {
        handleCancelSql();
      } else if (input === "y") {
        setWarningMessage(UI_MESSAGES.sqlConfirmation);
      }
      return;
    }

    if (key.tab) {
      setFocus((current) => (current === "files" ? "preview" : "files"));
      return;
    }

    if (key.downArrow || input === "j") {
      handleMove(1);
      return;
    }

    if (key.upArrow || input === "k") {
      handleMove(-1);
      return;
    }

    if (input === " ") {
      handleCycle();
      return;
    }

    if (input === "y") {
      void handleCopy();
    }
  });

  const emptyLabel = loading
    ? "Escaneando…"
    : scanError !== null
      ? "Escaneo no disponible."
      : "Sin archivos compatibles.";

  return (
    <Box flexDirection="column" width={columns} height={totalHeight}>
      <Box flexDirection="row" height={mainHeight}>
        <FileTreePanel
          files={fileRows}
          selectedIndex={navigation.selectedIndex}
          focused={focus === "files"}
          width={leftWidth}
          height={mainHeight}
          visibleRows={visibleFileRows}
          emptyLabel={emptyLabel}
        />
        <PreviewPanel
          preview={preview}
          lines={previewLines}
          scrollOffset={previewScroll}
          maxLines={previewMaxLines}
          focused={focus === "preview"}
          height={mainHeight}
          loading={loading}
          scanError={scanError}
        />
      </Box>
      <StatusBar
        stats={stats}
        message={message}
        pendingConfirmation={pendingSqlPath !== null}
        focus={focus}
        canCopy={canCopy}
        copying={copying}
        loading={loading}
        scanFailed={scanError !== null}
      />
    </Box>
  );
}
