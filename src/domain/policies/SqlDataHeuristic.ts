/**
 * Heurística conservadora para señalar posibles volcados de datos en .sql.
 *
 * No es una garantía: cuenta dos o más apariciones de "INSERT INTO" sin
 * analizar sintaxis SQL ni distinguir si están dentro de comentarios o
 * cadenas. Un archivo sin warning también puede contener datos personales.
 */
const INSERT_INTO_PATTERN = /\bINSERT\s+INTO\b/gi;

export function detectSqlDataWarning(
  relativePath: string,
  content: string,
): "sql-data" | undefined {
  if (!relativePath.toLowerCase().endsWith(".sql")) {
    return undefined;
  }

  const occurrences = content.match(INSERT_INTO_PATTERN);
  return occurrences !== null && occurrences.length >= 2
    ? "sql-data"
    : undefined;
}
