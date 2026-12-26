import { mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FileEntry } from "../../src/domain/entities/FileEntry.js";
import type { Clipboard } from "../../src/application/ports/Clipboard.js";
import { CopyContext } from "../../src/application/use-cases/CopyContext.js";
import { GenerateContext } from "../../src/application/use-cases/GenerateContext.js";
import { PreviewFile } from "../../src/application/use-cases/PreviewFile.js";
import { ScanProject } from "../../src/application/use-cases/ScanProject.js";
import {
  SelectFiles,
  type CycleSelectionResult,
} from "../../src/application/use-cases/SelectFiles.js";
import { BasicCompressor } from "../../src/infrastructure/compression/BasicCompressor.js";
import { FastGlobScanner } from "../../src/infrastructure/filesystem/FastGlobScanner.js";
import { SecretSanitizer } from "../../src/infrastructure/security/SecretSanitizer.js";
import {
  copySuccessMessage,
} from "../../src/presentation/tui/text.js";
import {
  createTempRoot,
  removeTempRoot,
  snapshotDirectory,
  writeProjectFile,
} from "../helpers/projectFixture.js";

const AWS_KEY = "AKIAABCDEFGHIJKLMNOP";
const API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456";
const DB_PASSWORD = "superSecretDbPassword";

function expectUpdated(result: CycleSelectionResult): readonly FileEntry[] {
  expect(result.status).toBe("updated");
  if (result.status !== "updated") {
    throw new Error(`Se esperaba una selección actualizada, no ${result.status}.`);
  }
  return result.entries;
}

describe("Flujo completo con infraestructura real y portapapeles simulado", () => {
  let workspace: string;
  let projectRoot: string;

  beforeEach(async () => {
    workspace = await createTempRoot("hermesctx-e2e-");
    projectRoot = path.join(workspace, "project");
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeTempRoot(workspace);
  });

  it("escanea, confirma SQL, previsualiza y copia solo Markdown sanitizado sin modificar el proyecto", async () => {
    await writeProjectFile(projectRoot, ".env", "TOP_SECRET=no-debe-salir\n");
    await writeProjectFile(
      projectRoot,
      "credentials.json",
      '{"token":"no-debe-salir"}',
    );
    await writeProjectFile(
      projectRoot,
      ".env.example",
      `AWS_ACCESS_KEY_ID=${AWS_KEY}\n`,
    );
    await writeProjectFile(
      projectRoot,
      "README.md",
      "# Demo\n\nEste archivo no se selecciona.\n",
    );
    await writeProjectFile(
      projectRoot,
      "src/index.ts",
      [
        `export const apiKey = "${API_KEY}";`,
        "",
        "export async function main(): Promise<void> {",
        "  const onlyInsideBody = 'no-debe-salir-tampoco';",
        "  console.log(apiKey, onlyInsideBody);",
        "}",
        "",
      ].join("\n"),
    );
    await writeProjectFile(
      projectRoot,
      "src/client.ts",
      [
        "export function buildUrl(): string {",
        `  return "postgres://admin:${DB_PASSWORD}@db.example.com:5432/app";`,
        "}",
        "",
      ].join("\n"),
    );
    await writeProjectFile(
      projectRoot,
      "db/seed.sql",
      [
        "INSERT INTO users (id, name) VALUES (1, 'Ada');",
        "INSERT INTO users (id, name) VALUES (2, 'Grace');",
        "",
      ].join("\n"),
    );

    const before = await snapshotDirectory(projectRoot);

    // Adaptadores reales, salvo el portapapeles que se simula en memoria.
    const compressor = new BasicCompressor();
    const sanitizer = new SecretSanitizer();
    const scanner = new FastGlobScanner();
    const scanProject = new ScanProject(scanner);
    const selectFiles = new SelectFiles();
    const previewFile = new PreviewFile(compressor, sanitizer);
    const generateContext = new GenerateContext(compressor, sanitizer);
    const writes: string[] = [];
    const clipboard: Clipboard = {
      writeText: async (text: string) => {
        writes.push(text);
      },
    };
    const copyContext = new CopyContext(generateContext, clipboard);

    const scanned = await scanProject.execute(projectRoot);
    expect(scanned.map((entry) => entry.path)).toEqual([
      ".env.example",
      "README.md",
      "db/seed.sql",
      "src/client.ts",
      "src/index.ts",
    ]);

    let entries: readonly FileEntry[] = scanned;
    entries = expectUpdated(selectFiles.cycle(entries, ".env.example"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/index.ts"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/index.ts"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/client.ts"));
    entries = expectUpdated(selectFiles.cycle(entries, "src/client.ts"));

    const needsSqlConfirmation = selectFiles.cycle(entries, "db/seed.sql");
    expect(needsSqlConfirmation.status).toBe("confirmation-required");
    if (needsSqlConfirmation.status === "confirmation-required") {
      expect(needsSqlConfirmation.path).toBe("db/seed.sql");
      expect(needsSqlConfirmation.entries).toBe(entries);
    }

    // La vista previa del SQL aún no confirmado no revela su contenido.
    const unconfirmedSql = scanned.find((entry) => entry.path === "db/seed.sql");
    expect(unconfirmedSql?.warning).toBe("sql-data");
    if (unconfirmedSql === undefined) {
      throw new Error("Falta db/seed.sql en el escaneo.");
    }
    const excludedPreview = previewFile.execute(unconfirmedSql);
    expect(excludedPreview.content).not.toContain("INSERT INTO");
    expect(excludedPreview.content).toContain("Archivo excluido");

    entries = selectFiles.confirmSqlInclusion(entries, "db/seed.sql");

    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    expect(byPath.get("README.md")?.mode).toBe("none");
    expect(byPath.get(".env.example")?.mode).toBe("full");
    expect(byPath.get("src/index.ts")?.mode).toBe("compressed");
    expect(byPath.get("src/client.ts")?.mode).toBe("compressed");
    expect(byPath.get("db/seed.sql")).toMatchObject({
      mode: "full",
      sqlConfirmed: true,
    });

    const sqlPreview = previewFile.execute(byPath.get("db/seed.sql") as FileEntry);
    expect(sqlPreview.content).toContain("INSERT INTO users");
    expect(sqlPreview.mode).toBe("full");

    const context = await copyContext.execute(entries);
    const copied = writes[0];

    expect(writes).toHaveLength(1);
    expect(copied).toBe(context.markdown);
    if (copied === undefined) {
      throw new Error("El portapapeles simulado no recibió contenido.");
    }

    // Estructura Markdown y solo archivos seleccionados.
    expect(copied).toContain("# Project Context\n\n## File Tree\n");
    expect(copied).toContain("\n## Files\n");
    expect(copied).toContain("- .env.example");
    expect(copied).toContain("- db/seed.sql");
    expect(copied).toContain("- src/index.ts");
    expect(copied).toContain("- src/client.ts");
    expect(copied).not.toContain("README.md");
    expect(copied).not.toContain("no se selecciona");

    // Secretos y cuerpos comprimidos no llegan al texto copiado.
    for (const forbidden of [
      AWS_KEY,
      API_KEY,
      DB_PASSWORD,
      "no-debe-salir",
      "onlyInsideBody",
      "console.log",
      "return \"postgres://",
      "db.example.com",
    ]) {
      expect(copied).not.toContain(forbidden);
    }
    expect(copied).not.toContain("superSecret");
    expect(copied).toContain("AWS_ACCESS_KEY_ID=[REDACTED_AWS_KEY]");
    expect(copied).toContain(
      'export const apiKey = "[REDACTED_API_KEY]";',
    );
    expect(copied).toContain(
      "export async function main(): Promise<void> { /* ... */ }",
    );
    expect(copied).toContain(
      "export function buildUrl(): string { /* ... */ }",
    );
    expect(copied).toContain("INSERT INTO users (id, name) VALUES (2, 'Grace');");

    // Estadísticas: 2 secretos ocultados en el documento final.
    expect(context.stats).toMatchObject({
      totalFiles: 5,
      selectedFiles: 4,
      fullFiles: 2,
      compressedFiles: 2,
      redactedCount: 2,
    });
    expect(context.stats.savedTokens).toBeGreaterThan(0);
    expect(context.stats.savingsPercent).toBeGreaterThan(0);
    expect(copySuccessMessage(context.stats.redactedCount)).toBe(
      "Copiado (2 secretos ocultados).",
    );

    // La única escritura fue al portapapeles simulado; el proyecto queda intacto.
    expect(await snapshotDirectory(projectRoot)).toEqual(before);
  });
});
