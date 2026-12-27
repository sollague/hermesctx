import { mkdir, readFile, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FileEntry } from "../../src/domain/entities/FileEntry.js";
import {
  ContextFileExistsError,
  UnsafeContextDestinationError,
} from "../../src/application/errors/ContextErrors.js";
import { CONTEXT_FILE_NAME } from "../../src/application/ports/ContextFileWriter.js";
import { GenerateContext } from "../../src/application/use-cases/GenerateContext.js";
import { SaveContext } from "../../src/application/use-cases/SaveContext.js";
import { ScanProject } from "../../src/application/use-cases/ScanProject.js";
import {
  SelectFiles,
  type CycleSelectionResult,
} from "../../src/application/use-cases/SelectFiles.js";
import { BasicCompressor } from "../../src/infrastructure/compression/BasicCompressor.js";
import { FastGlobScanner } from "../../src/infrastructure/filesystem/FastGlobScanner.js";
import { SecureContextWriter } from "../../src/infrastructure/filesystem/SecureContextWriter.js";
import { SecretSanitizer } from "../../src/infrastructure/security/SecretSanitizer.js";
import {
  createTempRoot,
  removeTempRoot,
  snapshotDirectory,
  writeProjectFile,
} from "../helpers/projectFixture.js";

const AWS_KEY = "AKIAABCDEFGHIJKLMNOP";
const API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456";

function expectUpdated(result: CycleSelectionResult): readonly FileEntry[] {
  expect(result.status).toBe("updated");
  if (result.status !== "updated") {
    throw new Error(`Se esperaba una selección actualizada, no ${result.status}.`);
  }
  return result.entries;
}

function createStack() {
  const compressor = new BasicCompressor();
  const sanitizer = new SecretSanitizer();
  const scanner = new FastGlobScanner();
  const writer = new SecureContextWriter();
  const generateContext = new GenerateContext(compressor, sanitizer);
  return {
    generateContext,
    scanner,
    scanProject: new ScanProject(scanner),
    selectFiles: new SelectFiles(),
    saveContext: new SaveContext(generateContext, writer),
  };
}

describe("Guardado del contexto en el proyecto con infraestructura real", () => {
  let workspace: string;
  let projectRoot: string;

  beforeEach(async () => {
    workspace = await createTempRoot("hermesctx-save-e2e-");
    projectRoot = path.join(workspace, "project");
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeTempRoot(workspace);
  });

  it("guarda el Markdown sanitizado sin modificar ningún otro archivo y queda excluido del escaneo", async () => {
    await writeProjectFile(
      projectRoot,
      "src/index.ts",
      `export const apiKey = "${API_KEY}";\n`,
    );
    await writeProjectFile(
      projectRoot,
      "src/extra.txt",
      `export const aws = "${AWS_KEY}";\n`,
    );
    await writeProjectFile(projectRoot, "README.md", "# Demo\n");
    const before = await snapshotDirectory(projectRoot);

    const { generateContext, scanProject, selectFiles, saveContext } =
      createStack();
    const scanned = await scanProject.execute(projectRoot);
    expect(scanned.map((entry) => entry.path)).toEqual([
      "README.md",
      "src/extra.txt",
      "src/index.ts",
    ]);

    let entries: readonly FileEntry[] = scanned;
    entries = expectUpdated(selectFiles.cycle(entries, "src/index.ts"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/extra.txt"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/extra.txt"));

    const context = await saveContext.execute(projectRoot, entries);
    const target = path.join(projectRoot, CONTEXT_FILE_NAME);

    const saved = await readFile(target, "utf8");
    expect(saved).toBe(context.markdown);
    expect(saved).toBe(generateContext.execute(entries).markdown);
    expect(saved).toContain("# Project Context\n\n## File Tree\n");
    expect(saved).toContain("- src/index.ts");
    expect(saved).toContain("- src/extra.txt");
    expect(saved).not.toContain("README.md");
    expect(saved).not.toContain(API_KEY);
    expect(saved).not.toContain(AWS_KEY);
    expect(saved).toContain("[REDACTED_API_KEY]");
    expect(saved).toContain("[REDACTED_AWS_KEY]");

    // El único cambio en el proyecto es el archivo de contexto generado.
    const after = await snapshotDirectory(projectRoot);
    const { [CONTEXT_FILE_NAME]: savedSnapshot, ...afterWithoutContext } = after;
    expect(savedSnapshot?.type).toBe("file");
    expect(afterWithoutContext).toEqual(before);

    // Un nuevo escaneo nunca incluye el archivo generado, aunque no esté
    // listado en .gitignore.
    const rescanned = await scanProject.execute(projectRoot);
    expect(rescanned.map((entry) => entry.path)).toEqual([
      "README.md",
      "src/extra.txt",
      "src/index.ts",
    ]);
    expect(await readFile(target, "utf8")).toBe(saved);
  });

  it("no sobrescribe sin confirmación y solo reemplaza al confirmar", async () => {
    await writeProjectFile(projectRoot, "src/index.ts", "export const x = 1;\n");
    const target = path.join(projectRoot, CONTEXT_FILE_NAME);
    await writeFile(target, "contenido previo\n");

    const { scanProject, selectFiles, saveContext } = createStack();
    let entries: readonly FileEntry[] = await scanProject.execute(projectRoot);
    entries = expectUpdated(selectFiles.cycle(entries, "src/index.ts"));

    await expect(saveContext.execute(projectRoot, entries)).rejects.toBeInstanceOf(
      ContextFileExistsError,
    );
    expect(await readFile(target, "utf8")).toBe("contenido previo\n");

    const context = await saveContext.execute(projectRoot, entries, {
      overwrite: true,
    });
    expect(await readFile(target, "utf8")).toBe(context.markdown);
    expect(context.markdown).toContain("export const x = 1;");
  });

  it("rechaza symlink y directorio en el destino sin escribir fuera de la raíz", async () => {
    await writeProjectFile(projectRoot, "src/index.ts", "export const x = 1;\n");
    const outside = await writeProjectFile(workspace, "outside.txt", "intacto\n");
    const target = path.join(projectRoot, CONTEXT_FILE_NAME);
    await symlink(outside, target);

    const { scanProject, selectFiles, saveContext } = createStack();
    let entries: readonly FileEntry[] = await scanProject.execute(projectRoot);
    entries = expectUpdated(selectFiles.cycle(entries, "src/index.ts"));

    await expect(
      saveContext.execute(projectRoot, entries, { overwrite: true }),
    ).rejects.toBeInstanceOf(UnsafeContextDestinationError);
    expect(await readFile(outside, "utf8")).toBe("intacto\n");

    await unlink(target);
    await mkdir(target);
    await expect(
      saveContext.execute(projectRoot, entries, { overwrite: true }),
    ).rejects.toBeInstanceOf(UnsafeContextDestinationError);
  });
});
