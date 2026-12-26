import path from "node:path";
import type {
  CompressionInput,
  ContentCompressor,
} from "../../application/ports/ContentCompressor.js";
import { buildTypeScriptSkeleton } from "./TypeScriptSkeleton.js";

const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set([
  "ts",
  "tsx",
  "mts",
  "cts",
  "js",
  "jsx",
  "mjs",
  "cjs",
]);

const SVG_OPEN_TAG = /<svg\b([^>]*)>/i;
const SVG_ATTRIBUTE =
  /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function normalizeAttributeValue(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function parseSvgAttributes(attributesSource: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of attributesSource.matchAll(SVG_ATTRIBUTE)) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3];
    if (name !== undefined && value !== undefined) {
      attributes.set(name, normalizeAttributeValue(value));
    }
  }
  return attributes;
}

function viewBoxDimensions(viewBox: string | undefined): {
  width?: string;
  height?: string;
} {
  if (viewBox === undefined) {
    return {};
  }
  const parts = viewBox.split(" ").filter((part) => part.length > 0);
  const width = parts[2];
  const height = parts[3];
  const numeric = parts.length === 4 && parts.every((part) => Number.isFinite(Number(part)));
  if (!numeric || width === undefined || height === undefined) {
    return {};
  }
  return { width, height };
}

/**
 * Descripción compacta de un SVG: nombre, dimensiones y viewBox. Se omiten
 * deliberadamente todos los elementos gráficos pesados (<path>, <g>, etc.).
 */
export function describeSvg(filePath: string, content: string): string {
  const name = path.posix.basename(filePath.replace(/\\/g, "/"));
  const openTag = SVG_OPEN_TAG.exec(content);
  const attributes =
    openTag?.[1] !== undefined ? parseSvgAttributes(openTag[1]) : new Map<string, string>();

  const viewBox = attributes.get("viewbox");
  const fallback = viewBoxDimensions(viewBox);
  const width = attributes.get("width") ?? fallback.width ?? "unknown";
  const height = attributes.get("height") ?? fallback.height ?? "unknown";

  const parts = [`SVG ${name}`, `width: ${width}`, `height: ${height}`];
  if (viewBox !== undefined) {
    parts.push(`viewBox: ${viewBox}`);
  }
  return parts.join(" | ");
}

/**
 * Compresor MVP. Para TS/JS usa un esqueleto heurístico; para SVG genera una
 * descripción; para el resto devuelve el contenido sin cambios.
 *
 * Limitaciones: no es un parser completo. Puede no comprimir (y conserva
 * intacto) código con sintaxis que no reconoce, decoradores complejos,
 * expresiones arrojadas fuera de declaraciones, etc. Nunca debe usarse como
 * sustituto de un parser si se requiere corrección semántica total.
 */
export class BasicCompressor implements ContentCompressor {
  compress(input: CompressionInput): string {
    const extension = input.extension.replace(/^\./, "").toLowerCase();

    if (extension === "svg") {
      return describeSvg(input.path, input.content);
    }

    if (SCRIPT_EXTENSIONS.has(extension)) {
      return buildTypeScriptSkeleton(input.content) ?? input.content;
    }

    return input.content;
  }
}
