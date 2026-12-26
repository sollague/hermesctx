import { mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FileTooLargeError,
  SecureFileReader,
  UnsafeFileAccessError,
} from "../../src/infrastructure/filesystem/SecureFileReader.js";
import {
  createSymlink,
  createTempRoot,
  removeTempRoot,
  snapshotDirectory,
  writeProjectFile,
} from "../helpers/projectFixture.js";

describe("SecureFileReader", () => {
  let workspace: string;
  let projectRoot: string;
  let outsideRoot: string;
  let reader: SecureFileReader;

  beforeEach(async () => {
    workspace = await createTempRoot();
    projectRoot = path.join(workspace, "project");
    outsideRoot = path.join(workspace, "outside");
    await mkdir(projectRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });
    await writeProjectFile(projectRoot, "inside.txt", "hola mundo");
    await writeProjectFile(projectRoot, "sub/inside-sub.ts", "export const sub = 1;");
    await writeProjectFile(outsideRoot, "secret.txt", "SECRETO_FUERA_DE_RAIZ");
    reader = await SecureFileReader.create(projectRoot);
  });

  afterEach(async () => {
    await removeTempRoot(workspace);
  });

  it("lee archivos regulares dentro de la raíz sin modificarlos", async () => {
    const before = await snapshotDirectory(projectRoot);

    const read = await reader.readUtf8("sub/inside-sub.ts", 1024);
    const prefix = await reader.readPrefix("inside.txt", 5);

    expect(read.content).toBe("export const sub = 1;");
    expect(read.size).toBe(21);
    expect(prefix.bytes.toString("utf8")).toBe("hola ");
    expect(prefix.size).toBe(10);
    expect(await snapshotDirectory(projectRoot)).toEqual(before);
  });

  it.each([
    "../outside/secret.txt",
    "sub/../../outside/secret.txt",
    "sub/../inside.txt",
    "sub/./inside-sub.ts",
    "sub//inside-sub.ts",
    "..\\outside\\secret.txt",
    "C:\\Windows\\win.ini",
    "/etc/passwd",
    "with\0nul.ts",
    "",
    ".",
    "..",
    "sub/",
  ])("rechaza la ruta relativa no confinada o no canónica %j", async (unsafePath) => {
    await expect(reader.readUtf8(unsafePath, 1024)).rejects.toBeInstanceOf(
      UnsafeFileAccessError,
    );
  });

  it("rechaza rutas absolutas incluso si apuntan a un archivo existente", async () => {
    const absoluteInside = path.join(projectRoot, "inside.txt");
    await expect(reader.readUtf8(absoluteInside, 1024)).rejects.toBeInstanceOf(
      UnsafeFileAccessError,
    );
    expect(reader.contains(absoluteInside)).toBe(true);
    expect(reader.contains(projectRoot)).toBe(false);
    expect(
      reader.contains(path.join(workspace, "project-evil", "x.txt")),
    ).toBe(false);
  });

  it("rechaza enlaces simbólicos finales, internos y en directorios intermedios", async () => {
    await createSymlink(
      path.join(projectRoot, "link-externo.txt"),
      path.join(outsideRoot, "secret.txt"),
      "file",
    );
    await createSymlink(
      path.join(projectRoot, "link-interno.txt"),
      path.join(projectRoot, "inside.txt"),
      "file",
    );
    await createSymlink(
      path.join(projectRoot, "linked-dir"),
      outsideRoot,
      "dir",
    );

    for (const unsafePath of [
      "link-externo.txt",
      "link-interno.txt",
      "linked-dir/secret.txt",
    ]) {
      await expect(reader.readUtf8(unsafePath, 1024)).rejects.toBeInstanceOf(
        UnsafeFileAccessError,
      );
      await expect(reader.readPrefix(unsafePath, 512)).rejects.toBeInstanceOf(
        UnsafeFileAccessError,
      );
    }
  });

  it("aplica el límite de tamaño antes de cargar contenido en memoria", async () => {
    await expect(reader.readUtf8("inside.txt", 3)).rejects.toMatchObject({
      name: "FileTooLargeError",
      path: "inside.txt",
      sizeBytes: 10,
      maxBytes: 3,
    });

    const exact = await reader.readUtf8("inside.txt", 10);
    expect(exact.content).toBe("hola mundo");
  });

  it("distingue archivo ausente de acceso inseguro en la lectura opcional", async () => {
    expect(await reader.tryReadUtf8(".gitignore", 1024)).toBeNull();

    await createSymlink(
      path.join(projectRoot, ".gitignore"),
      path.join(outsideRoot, "secret.txt"),
      "file",
    );
    await expect(reader.tryReadUtf8(".gitignore", 1024)).rejects.toBeInstanceOf(
      UnsafeFileAccessError,
    );
  });

  it("valida que la raíz exista y sea un directorio", async () => {
    await expect(
      SecureFileReader.create(path.join(workspace, "no-existe")),
    ).rejects.toBeInstanceOf(UnsafeFileAccessError);

    const fileRoot = await writeProjectFile(workspace, "archivo.txt", "x");
    await expect(SecureFileReader.create(fileRoot)).rejects.toBeInstanceOf(
      UnsafeFileAccessError,
    );
  });

  it("propaga ENOENT en lectura obligatoria y exporta el error de tamaño", async () => {
    await expect(reader.readUtf8("no-existe.txt", 1024)).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(new FileTooLargeError("x", 10, 5)).toBeInstanceOf(Error);
  });
});
