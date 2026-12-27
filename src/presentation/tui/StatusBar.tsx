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
>): ActivityLine {
  if (pendingConfirmation === "sql") {
    return {
      text: "Confirmación requerida: archivo SQL. Enter confirma · Esc cancela.",
      color: "yellow",
    };
  }
  if (pendingConfirmation === "overwrite") {
    return {
      text: "Confirmación requerida: hermesctx-context.md ya existe. Enter sobrescribe · Esc cancela.",
      color: "yellow",
    };
  }
  if (saving) {
    return {
      text: "Guardando contexto sanitizado en hermesctx-context.md…",
      color: "cyan",
    };
  }
  if (copying) {
    return { text: "Copiando contexto sanitizado…", color: "cyan" };
  }
  if (message !== null) {
    return { text: message.text, color: TONE_COLOR[message.tone] };
  }
  if (loading) {
    return { text: "Escaneando proyecto en modo solo lectura…", color: "cyan" };
  }
  if (scanFailed) {
    return {
      text: "Escaneo interrumpido de forma segura; no se modificó ningún archivo.",
      color: "red",
    };
  }
  if (canCopy) {
    return {
      text: "Contexto listo: pulsa y para copiarlo o Ctrl+S para guardarlo.",
      color: "green",
    };
  }
  if (stats.totalFiles === 0) {
    return { text: "No se encontraron archivos compatibles." };
  }
  return { text: "Selecciona archivos con Espacio para generar el contexto." };
}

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
}: StatusBarProps) {
  const activity = resolveActivityLine({
    stats,
    message,
    pendingConfirmation,
    canCopy,
    copying,
    saving,
    loading,
    scanFailed,
  });

  const shortcuts =
    pendingConfirmation === "sql"
      ? "Enter confirmar · Esc cancelar · q salir"
      : pendingConfirmation === "overwrite"
        ? "Enter sobrescribir · Esc cancelar · q salir"
        : focus === "files" && filterActive
          ? "↑/↓ mover · Espacio ciclar · Esc limpiar · Tab foco · Ctrl+S guardar · Ctrl+C salir"
          : focus === "files"
            ? [
                "Escribe para filtrar",
                "↑/↓ mover",
                "Espacio ciclar",
                "Ctrl+S guardar",
                "Tab foco",
                ...(canCopy ? ["y copiar"] : []),
                "q salir",
              ].join(" · ")
            : [
                "↑/↓ scroll",
                "Espacio ciclar",
                "Ctrl+S guardar",
                "Tab foco",
                ...(canCopy ? ["y copiar"] : []),
                "q salir",
              ].join(" · ");

  return (
    <Box
      flexDirection="column"
      flexShrink={0}
      height={STATUS_BAR_HEIGHT}
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
    >
      <Text wrap="truncate-end">
        <Text bold color="cyan">{"Archivos  "}</Text>
        {`${formatInteger(stats.totalFiles)} totales · ${formatInteger(stats.selectedFiles)} seleccionados · `}
        <Text color="green">{`${formatInteger(stats.fullFiles)} completos`}</Text>
        {" · "}
        <Text color="magenta">{`${formatInteger(stats.compressedFiles)} comprimidos`}</Text>
      </Text>

      <Text wrap="truncate-end">
        <Text bold color="cyan">{"Tokens    "}</Text>
        {`${formatInteger(stats.originalTokens)} originales → ${formatInteger(stats.outputTokens)} salida · `}
        <Text color={stats.savingsPercent >= 0 ? "green" : "yellow"}>
          {`${formatSavings(stats.savingsPercent)} ahorro`}
        </Text>
      </Text>

      <Text wrap="truncate-end">
        <Text bold color="cyan">{"Seguridad "}</Text>
        <Text color={stats.redactedCount > 0 ? "yellow" : undefined}>
          {redactedLabel(stats.redactedCount)}
        </Text>
        <Text dimColor>{" · vista previa sanitizada · foco: "}</Text>
        <Text color="cyan">{focus === "files" ? "Archivos" : "Vista previa"}</Text>
      </Text>

      <Text
        wrap="truncate-end"
        color={activity.color}
        dimColor={activity.color === undefined}
        bold={pendingConfirmation !== null || activity.color === "red"}
      >
        {activity.text}
      </Text>

      <Text wrap="truncate-end" dimColor>{shortcuts}</Text>
    </Box>
  );
}
