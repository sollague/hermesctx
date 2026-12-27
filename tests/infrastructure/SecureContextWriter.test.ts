import { lstat, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ContextFileExistsError,
  ContextFileWriteError,
  UnsafeContextDestinationError,
} from "../../src/application/errors/ContextErrors.js";
import { CONTEXT_FILE_NAME } from "../../src/application/ports/ContextFileWriter.js";
import { SecureContextWriter } from "../../src/infrastructure/filesystem/SecureContextWriter.js";
import {
  createTempRoot,
  removeTempRoot,
  writeProjectFile,
} from "../helpers/projectFixture.js";

describe("SecureContextWriter", () => {
  let root: string;
  let writer: SecureContextWriter;

  beforeEach(async () => {
    root = await createTempRoot("hermesctx-writer-");
    writer = new SecureContextWriter();
  });

  afterEach(async () => {
    await removeTempRoot(root);
  });

  it("escribe exactamente el contenido en hermesctx-context.md en la raíz", async () => {
    const content = "# Project Context\n\nContenido sanitizado.\n";

    await writer.write(root, content);

    const written = await readFile(path.join(root, CONTEXT_FILE_NAME), "utf8");
    expect(written).toBe(content);
    const stats = await lstat(path.join(root, CONTEXT_FILE_NAME));
    expect(stats.isFile()).toBe(true);
    expect(stats.isSymbolicLink()).toBe(false);
  });

  it("rechaza sobrescribir sin confirmación y conserva el contenido previo", async () => {
    const target = await writeProjectFile(root, CONTEXT_FILE_NAME, "previo\n");

    await expect(writer.write(root, "nuevo\n")).rejects.toBeInstanceOf(
      ContextFileExistsError,
    );
    await expect(writer.write(root, "nuevo\n")).rejects.toMatchObject({
      fileName: CONTEXT_FILE_NAME,
    });
    expect(await readFile(target, "utf8")).toBe("previo\n");
  });

  it("sobrescribe el archivo regular cuando overwrite es true", async () => {
    const target = await writeProjectFile(root, CONTEXT_FILE_NAME, "previo\n");

    await writer.write(root, "nuevo sanitizado\n", { overwrite: true });

    expect(await readFile(target, "utf8")).toBe("nuevo sanitizado\n");
  });

  it("rechaza un symlink incluso con overwrite y no toca su destino", async () => {
    const outside = await writeProjectFile(root, "destino.txt", "intacto\n");
    const link = path.join(root, CONTEXT_FILE_NAME);
    await symlink(outside, link);

    await expect(
      writer.write(root, "malicioso\n", { overwrite: true }),
    ).rejects.toBeInstanceOf(UnsafeContextDestinationError);
    await expect(
      writer.write(root, "malicioso\n", { overwrite: true }),
    ).rejects.toMatchObject({ fileName: CONTEXT_FILE_NAME });
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    expect(await readFile(outside, "utf8")).toBe("intacto\n");
  });

  it("rechaza un directorio con el nombre fijo incluso con overwrite", async () => {
    const directory = path.join(root, CONTEXT_FILE_NAME);
    await mkdir(directory);

    await expect(
      writer.write(root, "contenido\n", { overwrite: true }),
    ).rejects.toBeInstanceOf(UnsafeContextDestinationError);
    expect((await lstat(directory)).isDirectory()).toBe(true);
  });

  it("traduce raíces inválidas o errores de escritura a ContextFileWriteError", async () => {
    await expect(writer.write(path.join(root, "no-existe"), "x")).rejects.toBeInstanceOf(
      ContextFileWriteError,
    );

    const fileAsRoot = await writeProjectFile(root, "archivo.txt", "no es raíz\n");
    await expect(writer.write(fileAsRoot, "x")).rejects.toBeInstanceOf(
      ContextFileWriteError,
    );
  });

  it("rechaza contenido que no sea texto sin escribir archivo", async () => {
    await expect(
      writer.write(root, Buffer.from("x") as unknown as string),
    ).rejects.toBeInstanceOf(ContextFileWriteError);
    await expect(lstat(path.join(root, CONTEXT_FILE_NAME))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});
