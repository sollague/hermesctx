import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Box, useApp, useInput } from "ink";
import type { FileEntry } from "../../domain/entities/FileEntry.js";
import { createEmptyContextStats } from "../../domain/entities/ProjectContext.js";
import { isIncluded } from "../../domain/value-objects/IncludeMode.js";
import {
  ClipboardUnavailableError,
  ContextFileExistsError,
  NoFilesSelectedError,
  UnconfirmedSqlFileError,
  UnsafeContextDestinationError,
} from "../../application/errors/ContextErrors.js";
import type { CopyContext } from "../../application/use-cases/CopyContext.js";
import type { GenerateContext } from "../../application/use-cases/GenerateContext.js";
import type { PreviewFile, FilePreview } from "../../application/use-cases/PreviewFile.js";
import type { SaveContext } from "../../application/use-cases/SaveContext.js";
import type { ScanProject } from "../../application/use-cases/ScanProject.js";
import type { SelectFiles } from "../../application/use-cases/SelectFiles.js";
import { FileTreePanel } from "./FileTreePanel.js";
import { PreviewPanel } from "./PreviewPanel.js";
import { STATUS_BAR_HEIGHT, StatusBar } from "./StatusBar.js";
import { filterFilesByQuery } from "./fileFilter.js";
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
  PendingConfirmation,
  StatusMessage,
} from "./types.js";

export interface AppProps {
  rootDir: string;
  scanProject: ScanProject;
  selectFiles: SelectFiles;
  previewFile: PreviewFile;
  generateContext: GenerateContext;
  copyContext: CopyContext;
  saveContext: SaveContext;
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
  saveContext,
}: AppProps) {
  const { exit } = useApp();
  const { columns, rows } = useTerminalSize();

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);
  const [focus, setFocus] = useState<PanelFocus>("files");
  const [filterQuery, setFilterQuery] = useState("");
  const [pendingSqlPath, setPendingSqlPath] = useState<string | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState(false);
  const [message, setMessage] = useState<StatusMessage | null>(null);
  const [previewScroll, setPreviewScroll] = useState(0);
  const [copying, setCopying] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredEntries = useMemo(
    () => filterFilesByQuery(entries, filterQuery),
    [entries, filterQuery],
  );
  const {
    selectedIndex: selectedFileIndex,
    move: moveFileCursor,
    reset: resetFileNavigation,
  } = useFileNavigation(filteredEntries.length);
  const currentEntry = filteredEntries[selectedFileIndex];

  // Escaneo inicial. La raíz la aporta el punto de entrada, no la TUI.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setScanError(null);
    setFilterQuery("");
    setPendingSqlPath(null);
    setPendingOverwrite(false);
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
  const visibleFileRows = Math.max(1, mainHeight - 4);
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
      filteredEntries.map((entry) => ({
        path: entry.path,
        mode: entry.mode,
        ...(entry.warning !== undefined ? { warning: entry.warning } : {}),
      })),
    [filteredEntries],
  );

  const canCopy =
    pendingSqlPath === null &&
    !pendingOverwrite &&
    !copying &&
    !saving &&
    selectedFileCount > 0;

  const setWarningMessage = useCallback((text: string) => {
    setMessage({ text, tone: "warning" });
  }, []);

  const handleMove = useCallback(
    (delta: number) => {
      if (focus === "files") {
        moveFileCursor(delta);
        return;
      }
      setPreviewScroll((current) =>
        Math.min(maxPreviewScroll, Math.max(0, current + delta)),
      );
    },
    [focus, maxPreviewScroll, moveFileCursor],
  );

  const handleFilterChange = useCallback(
    (nextQuery: string) => {
      setFilterQuery(nextQuery);
      resetFileNavigation();
    },
    [resetFileNavigation],
  );

  const handleCycle = useCallback(() => {
    if (currentEntry === undefined) {
      return;
    }
    try {
      const outcome = selectFiles.cycle(entries, currentEntry.path);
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
  }, [currentEntry, entries, selectFiles, setWarningMessage]);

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

  const handleSave = useCallback(
    async (overwrite: boolean) => {
      if (saving || copying) {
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

      setSaving(true);
      setMessage(null);
      try {
        await saveContext.execute(rootDir, entries, { overwrite });
        setPendingOverwrite(false);
        setMessage({ text: UI_MESSAGES.saveSuccess, tone: "success" });
      } catch (error) {
        if (error instanceof ContextFileExistsError) {
          setPendingOverwrite(true);
          setWarningMessage(UI_MESSAGES.saveConfirmation);
        } else if (error instanceof UnsafeContextDestinationError) {
          setPendingOverwrite(false);
          setMessage({
            text: UI_MESSAGES.unsafeSaveDestination,
            tone: "error",
          });
        } else if (error instanceof UnconfirmedSqlFileError) {
          setPendingOverwrite(false);
          setWarningMessage(UI_MESSAGES.sqlConfirmation);
        } else if (error instanceof NoFilesSelectedError) {
          setPendingOverwrite(false);
          setWarningMessage(UI_MESSAGES.noSelection);
        } else {
          setPendingOverwrite(false);
          setMessage({ text: UI_MESSAGES.saveError, tone: "error" });
        }
      } finally {
        setSaving(false);
      }
    },
    [
      copying,
      entries,
      pendingSqlPath,
      rootDir,
      saveContext,
      saving,
      selectedFileCount,
      setWarningMessage,
    ],
  );

  const handleCancelOverwrite = useCallback(() => {
    setPendingOverwrite(false);
    setMessage(null);
  }, []);

  const handleCopy = useCallback(async () => {
    if (copying || saving) {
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
    saving,
    selectedFileCount,
    setWarningMessage,
  ]);

  useInput((input, key) => {
    if (key.ctrl && input === "c") {
      exit();
      return;
    }

    if (loading || scanError !== null) {
      if (input === "q") {
        exit();
      }
      return;
    }

    // Con una confirmación SQL pendiente, solo se admite confirmar/cancelar
    // (o intentar copiar, que muestra el aviso correspondiente).
    if (pendingSqlPath !== null) {
      if (input === "q") {
        exit();
      } else if (key.return) {
        handleConfirmSql();
      } else if (key.escape) {
        handleCancelSql();
      } else if (input === "y") {
        setWarningMessage(UI_MESSAGES.sqlConfirmation);
      }
      return;
    }

    if (pendingOverwrite) {
      if (input === "q") {
        exit();
      } else if (key.return) {
        void handleSave(true);
      } else if (key.escape) {
        handleCancelOverwrite();
      }
      return;
    }

    if (key.ctrl && input === "s") {
      void handleSave(false);
      return;
    }

    // Mientras se escribe un filtro no vacío en Archivos, las letras se
    // añaden al filtro; q/y conservan su atajo solo fuera de ese estado.
    const editingFilter = focus === "files" && filterQuery.length > 0;

    if (input === "q" && !editingFilter) {
      exit();
      return;
    }

    if (key.tab) {
      setFocus((current) => (current === "files" ? "preview" : "files"));
      return;
    }

    if (key.downArrow) {
      handleMove(1);
      return;
    }

    if (key.upArrow) {
      handleMove(-1);
      return;
    }

    if (input === " ") {
      handleCycle();
      return;
    }

    if (input === "y" && !editingFilter) {
      void handleCopy();
      return;
    }

    if (focus !== "files") {
      return;
    }

    if (key.backspace || key.delete) {
      if (filterQuery.length > 0) {
        const characters = Array.from(filterQuery);
        handleFilterChange(characters.slice(0, -1).join(""));
      }
      return;
    }

    if (key.escape) {
      if (filterQuery.length > 0) {
        handleFilterChange("");
      }
      return;
    }

    if (
      key.return ||
      key.ctrl ||
      key.meta ||
      input.length === 0 ||
      /[\u0000-\u001f\u007f]/.test(input)
    ) {
      return;
    }

    handleFilterChange(filterQuery + input);
  });

  const pendingConfirmation: PendingConfirmation | null =
    pendingSqlPath !== null
      ? "sql"
      : pendingOverwrite
        ? "overwrite"
        : null;

  const emptyLabel = loading
    ? "Escaneando…"
    : scanError !== null
      ? "Escaneo no disponible."
      : entries.length > 0 && filterQuery.trim().length > 0
        ? "Sin coincidencias."
        : "Sin archivos compatibles.";

  return (
    <Box flexDirection="column" width={columns} height={totalHeight}>
      <Box flexDirection="row" height={mainHeight}>
        <FileTreePanel
          files={fileRows}
          selectedIndex={selectedFileIndex}
          focused={focus === "files"}
          width={leftWidth}
          height={mainHeight}
          visibleRows={visibleFileRows}
          filterQuery={filterQuery}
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
        pendingConfirmation={pendingConfirmation}
        focus={focus}
        filterActive={filterQuery.length > 0}
        canCopy={canCopy}
        copying={copying}
        saving={saving}
        loading={loading}
        scanFailed={scanError !== null}
      />
    </Box>
  );
}
