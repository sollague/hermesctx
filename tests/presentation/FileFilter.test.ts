import { describe, expect, it } from "vitest";
import {
  filterFilesByQuery,
  matchesFileQuery,
} from "../../src/presentation/tui/fileFilter.js";

const FILES = [
  { path: "README.md", mode: "none" },
  { path: "src/index.ts", mode: "full" },
  { path: "src/lib/users.ts", mode: "compressed" },
  { path: "src/ui/App.tsx", mode: "none" },
  { path: "db/seed.sql", mode: "none" },
] as const;

describe("Filtro de archivos", () => {
  it("devuelve todos los archivos con una consulta vacía o solo espacios", () => {
    expect(filterFilesByQuery(FILES, "")).toEqual([...FILES]);
    expect(filterFilesByQuery(FILES, "   ")).toEqual([...FILES]);
  });

  it("coincide parcialmente con el nombre sin distinguir mayúsculas", () => {
    expect(filterFilesByQuery(FILES, "users").map((file) => file.path)).toEqual([
      "src/lib/users.ts",
    ]);
    expect(filterFilesByQuery(FILES, "APP.TSX").map((file) => file.path)).toEqual([
      "src/ui/App.tsx",
    ]);
    expect(matchesFileQuery("README.md", "me")).toBe(true);
  });

  it("coincide con la ruta relativa completa", () => {
    expect(
      filterFilesByQuery(FILES, "src/lib/").map((file) => file.path),
    ).toEqual(["src/lib/users.ts"]);
    expect(
      filterFilesByQuery(FILES, "src/").map((file) => file.path),
    ).toEqual(["src/index.ts", "src/lib/users.ts", "src/ui/App.tsx"]);
  });

  it("ignora espacios alrededor de la consulta", () => {
    expect(
      filterFilesByQuery(FILES, "  seed.sql  ").map((file) => file.path),
    ).toEqual(["db/seed.sql"]);
  });

  it("devuelve una lista vacía si no hay coincidencias", () => {
    expect(filterFilesByQuery(FILES, "no-existe")).toEqual([]);
  });

  it("no muta la lista original ni el orden de los resultados", () => {
    const before = [...FILES];
    const result = filterFilesByQuery(FILES, "src/");
    expect(FILES).toEqual(before);
    expect(result.map((file) => file.path)).toEqual([
      "src/index.ts",
      "src/lib/users.ts",
      "src/ui/App.tsx",
    ]);
  });
});
