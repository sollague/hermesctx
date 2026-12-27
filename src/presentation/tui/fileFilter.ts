/**
 * Filtrado de archivos por nombre o ruta relativa, sin distinguir mayúsculas.
 * Vive en presentación porque solo afecta a lo que se lista en pantalla.
 */
export function matchesFileQuery(path: string, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (normalizedQuery.length === 0) {
    return true;
  }

  const normalizedPath = path.toLocaleLowerCase();
  const slashIndex = normalizedPath.lastIndexOf("/");
  const fileName =
    slashIndex === -1 ? normalizedPath : normalizedPath.slice(slashIndex + 1);

  return (
    normalizedPath.includes(normalizedQuery) ||
    fileName.includes(normalizedQuery)
  );
}

/**
 * Devuelve una nueva lista con los elementos cuya ruta coincide con el filtro.
 * No muta la entrada ni cambia el orden original.
 */
export function filterFilesByQuery<T extends { readonly path: string }>(
  files: readonly T[],
  query: string,
): T[] {
  if (query.trim().length === 0) {
    return [...files];
  }
  return files.filter((file) => matchesFileQuery(file.path, query));
}
