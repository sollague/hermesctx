import React from "react";
import { Box, Text } from "ink";
import type { FileRow } from "./types.js";
import { modeColor, modeSymbol } from "./text.js";

export interface FileTreePanelProps {
  files: readonly FileRow[];
  selectedIndex: number;
  focused: boolean;
  width: number;
  height: number;
  visibleRows: number;
  filterQuery: string;
  emptyLabel: string;
}

/**
 * Panel izquierdo. Solo presenta el estado que recibe: no calcula selección,
 * no lee archivos y no conoce el contenido.
 */
export function FileTreePanel({
  files,
  selectedIndex,
  focused,
  width,
  height,
  visibleRows,
  filterQuery,
  emptyLabel,
}: FileTreePanelProps) {
  const rows = Math.max(1, visibleRows);
  const start =
    files.length <= rows
      ? 0
      : Math.min(
          Math.max(0, selectedIndex - Math.floor(rows / 2)),
          files.length - rows,
        );
  const visibleFiles = files.slice(start, start + rows);
  const end = start + visibleFiles.length;
  const range =
    files.length === 0 ? "0" : `${start + 1}-${end}/${files.length}`;

  return (
    <Box
      flexDirection="column"
      flexShrink={0}
      width={width}
      height={height}
      borderStyle="round"
      borderColor={focused ? "cyan" : "gray"}
      paddingX={1}
    >
      <Text
        bold
        color={focused ? "cyan" : "gray"}
        wrap="truncate-end"
      >{`Archivos ${focused ? "●" : "○"} ${range}`}</Text>

      <Text wrap="truncate-end">
        <Text bold color={focused ? "cyan" : "gray"}>{"Filtro "}</Text>
        <Text color={filterQuery.length > 0 ? "white" : undefined}>
          {filterQuery}
        </Text>
        {focused ? <Text color="cyan">{"▌"}</Text> : null}
        {filterQuery.length === 0 ? (
          <Text dimColor>{focused ? " escribe para filtrar" : "todos"}</Text>
        ) : null}
      </Text>

      {files.length === 0 ? (
        <Text dimColor wrap="truncate-end">{` ${emptyLabel}`}</Text>
      ) : (
        visibleFiles.map((file, offset) => {
          const index = start + offset;
          const selected = index === selectedIndex;
          const cursor = selected ? "› " : "  ";
          return (
            <Text key={file.path} wrap="truncate-end">
              <Text
                color={selected ? "cyan" : undefined}
                bold={selected}
              >{`${cursor}[`}</Text>
              <Text color={modeColor(file.mode)} bold={selected}>
                {modeSymbol(file.mode)}
              </Text>
              <Text color={selected ? "cyan" : undefined} bold={selected}>
                {"] "}
              </Text>
              <Text
                color={selected ? "cyan" : undefined}
                bold={selected}
                dimColor={!selected && file.mode === "none"}
              >
                {file.path}
              </Text>
              {file.warning === "sql-data" ? (
                <Text color="yellow" bold>{" [!]"}</Text>
              ) : null}
            </Text>
          );
        })
      )}
    </Box>
  );
}
