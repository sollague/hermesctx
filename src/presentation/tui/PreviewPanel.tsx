import React from "react";
import { Box, Text } from "ink";
import type { FilePreview } from "../../application/use-cases/PreviewFile.js";
import {
  formatInteger,
  modeColor,
  modeLabel,
  redactedLabel,
} from "./text.js";

export interface PreviewPanelProps {
  preview: FilePreview | undefined;
  lines: readonly string[];
  scrollOffset: number;
  maxLines: number;
  focused: boolean;
  height: number;
  loading: boolean;
  scanError: string | null;
}

/**
 * Panel derecho. Muestra exclusivamente FilePreview.content, que ya llega
 * sanitizado desde la capa de aplicación. No conoce archivos ni compresión.
 */
export function PreviewPanel({
  preview,
  lines,
  scrollOffset,
  maxLines,
  focused,
  height,
  loading,
  scanError,
}: PreviewPanelProps) {
  const limit = Math.max(1, maxLines);
  const maxScroll = Math.max(0, lines.length - limit);
  const offset = Math.min(Math.max(scrollOffset, 0), maxScroll);
  const visibleLines = lines.slice(offset, offset + limit);
  const range =
    preview !== undefined && lines.length > limit
      ? ` · ${offset + 1}-${Math.min(offset + limit, lines.length)}/${lines.length}`
      : "";
  const borderColor = focused ? "cyan" : "gray";

  return (
    <Box
      flexDirection="column"
      flexGrow={1}
      flexShrink={1}
      height={height}
      borderStyle="round"
      borderColor={borderColor}
      paddingX={1}
    >
      <Text bold color={focused ? "cyan" : "gray"} wrap="truncate-end">
        {`Vista previa ${focused ? "●" : "○"}${range}`}
      </Text>

      {loading ? (
        <Text dimColor wrap="truncate-end">
          {" Escaneando proyecto de forma segura…"}
        </Text>
      ) : scanError !== null ? (
        <Text color="red" wrap="truncate-end">{` ${scanError}`}</Text>
      ) : preview === undefined ? (
        <Text dimColor wrap="truncate-end">
          {" Selecciona un archivo para ver su contenido sanitizado."}
        </Text>
      ) : (
        <>
          <Text wrap="truncate-end">
            <Text bold color={modeColor(preview.mode)}>
              {`[${modeLabel(preview.mode)}]`}
            </Text>
            <Text bold color={focused ? "cyan" : undefined}>
              {` ${preview.path}`}
            </Text>
            <Text dimColor>
              {` · ${preview.language} · ${formatInteger(preview.tokens)} tokens`}
            </Text>
            {preview.redactedCount > 0 ? (
              <Text color="yellow">
                {` · ${redactedLabel(preview.redactedCount)} en vista`}
              </Text>
            ) : (
              <Text dimColor>{" · sanitizado"}</Text>
            )}
          </Text>

          {preview.warning === "sql-data" ? (
            <Text color="yellow" bold wrap="truncate-end">
              {" [!] Posible volcado SQL: requiere confirmación explícita para incluirse."}
            </Text>
          ) : null}

          {visibleLines.map((line, index) => (
            <Text
              key={`${offset + index}`}
              wrap="truncate-end"
            >
              {line.length > 0 ? line : " "}
            </Text>
          ))}
        </>
      )}
    </Box>
  );
}
