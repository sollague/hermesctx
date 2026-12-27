import { describe, expect, it } from "vitest";
import type { FileEntry } from "../../src/domain/entities/FileEntry.js";
import { estimateTokens } from "../../src/domain/value-objects/TokenEstimate.js";
import {
  ContextFileExistsError,
  ContextFileWriteError,
  NoFilesSelectedError,
  UnconfirmedSqlFileError,
  UnsafeContextDestinationError,
} from "../../src/application/errors/ContextErrors.js";
import type {
  ContextFileWriteOptions,
  ContextFileWriter,
} from "../../src/application/ports/ContextFileWriter.js";
import { GenerateContext } from "../../src/application/use-cases/GenerateContext.js";
import { SaveContext } from "../../src/application/use-cases/SaveContext.js";
import { BasicCompressor } from "../../src/infrastructure/compression/BasicCompressor.js";
import { SecretSanitizer } from "../../src/infrastructure/security/SecretSanitizer.js";

const AWS_KEY = "AKIAABCDEFGHIJKLMNOP";
const API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456";

function makeEntry(
  overrides: Partial<FileEntry> & Pick<FileEntry, "path">,
): FileEntry {
  const content = overrides.content ?? "";
  const inferredExtension = overrides.path.includes(".")
    ? (overrides.path.split(".").pop() ?? "").toLowerCase()
    : "";
  return {
    path: overrides.path,
    extension: overrides.extension ?? inferredExtension,
    content,
    rawTokens: overrides.rawTokens ?? estimateTokens(content),
    mode: overrides.mode ?? "none",
    ...(overrides.compressed !== undefined
      ? { compressed: overrides.compressed }
      : {}),
    ...(overrides.warning !== undefined ? { warning: overrides.warning } : {}),
    ...(overrides.sqlConfirmed !== undefined
      ? { sqlConfirmed: overrides.sqlConfirmed }
      : {}),
  };
}

function createWriter(behavior: {
  fail?: Error;
} = {}): {
  writer: ContextFileWriter;
  writes: Array<{
    rootDir: string;
    content: string;
    options: ContextFileWriteOptions | undefined;
  }>;
} {
  const writes: Array<{
    rootDir: string;
    content: string;
    options: ContextFileWriteOptions | undefined;
  }> = [];
  const writer: ContextFileWriter = {
    write: async (rootDir, content, options) => {
      if (behavior.fail !== undefined) {
        throw behavior.fail;
      }
      writes.push({ rootDir, content, options });
    },
  };
  return { writer, writes };
}

function createSaveContext(writer: ContextFileWriter) {
  const compressor = new BasicCompressor();
  const sanitizer = new SecretSanitizer();
  const generateContext = new GenerateContext(compressor, sanitizer);
  return {
    generateContext,
    saveContext: new SaveContext(generateContext, writer),
  };
}

describe("SaveContext", () => {
  it("guarda exactamente el Markdown sanitizado de los archivos seleccionados", async () => {
    const { writer, writes } = createWriter();
    const { generateContext, saveContext } = createSaveContext(writer);
    const full = makeEntry({
      path: "src/env.ts",
      content: `export const aws = "${AWS_KEY}";\n`,
      mode: "full",
    });
    const compressed = makeEntry({
      path: "src/connect.ts",
      content: `export function connect(apiKey = "${API_KEY}") {\n  return apiKey;\n}\n`,
      mode: "compressed",
    });
    const excluded = makeEntry({
      path: "src/excluded.ts",
      content: "export const noDebeAparecer = true;\n",
      mode: "none",
    });
    const entries = [full, compressed, excluded];

    const result = await saveContext.execute("/proyecto", entries);

    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual({
      rootDir: "/proyecto",
      content: generateContext.execute(entries).markdown,
      options: { overwrite: false },
    });
    expect(result.markdown).toBe(writes[0]?.content);
    expect(writes[0]?.content).not.toContain(AWS_KEY);
    expect(writes[0]?.content).not.toContain(API_KEY);
    expect(writes[0]?.content).not.toContain("noDebeAparecer");
    expect(writes[0]?.content).toContain("[REDACTED_AWS_KEY]");
    expect(writes[0]?.content).toContain("[REDACTED_API_KEY]");
    expect(writes[0]?.content).not.toContain("excluded.ts");
  });

  it("pasa overwrite=true solo cuando se confirma explícitamente", async () => {
    const { writer, writes } = createWriter();
    const { saveContext } = createSaveContext(writer);
    const entry = makeEntry({
      path: "src/a.ts",
      content: "export const a = 1;\n",
      mode: "full",
    });

    await saveContext.execute("/proyecto", [entry], { overwrite: true });

    expect(writes[0]?.options).toEqual({ overwrite: true });
  });

  it("no escribe si no hay archivos seleccionados", async () => {
    const { writer, writes } = createWriter();
    const { saveContext } = createSaveContext(writer);
    const entries = [
      makeEntry({
        path: "src/a.ts",
        content: "export const a = 1;\n",
        mode: "none",
      }),
    ];

    await expect(saveContext.execute("/proyecto", entries)).rejects.toBeInstanceOf(
      NoFilesSelectedError,
    );
    expect(writes).toHaveLength(0);
  });

  it("no escribe si hay un SQL sospechoso sin confirmar", async () => {
    const { writer, writes } = createWriter();
    const { saveContext } = createSaveContext(writer);
    const entries = [
      makeEntry({
        path: "db/seed.sql",
        content: "INSERT INTO a VALUES (1);\nINSERT INTO b VALUES (2);\n",
        mode: "full",
        warning: "sql-data",
        sqlConfirmed: false,
      }),
    ];

    await expect(saveContext.execute("/proyecto", entries)).rejects.toBeInstanceOf(
      UnconfirmedSqlFileError,
    );
    expect(writes).toHaveLength(0);
  });

  it("propaga los errores de destino existente y de destino no seguro", async () => {
    const exists = createWriter({
      fail: new ContextFileExistsError("hermesctx-context.md"),
    });
    const entries = [
      makeEntry({
        path: "src/a.ts",
        content: "export const a = 1;\n",
        mode: "full",
      }),
    ];

    await expect(
      createSaveContext(exists.writer).saveContext.execute("/proyecto", entries),
    ).rejects.toBeInstanceOf(ContextFileExistsError);
    expect(exists.writes).toHaveLength(0);

    const unsafe = createWriter({
      fail: new UnsafeContextDestinationError("hermesctx-context.md"),
    });
    await expect(
      createSaveContext(unsafe.writer).saveContext.execute("/proyecto", entries),
    ).rejects.toBeInstanceOf(UnsafeContextDestinationError);
  });

  it("envuelve errores desconocidos del escritor en ContextFileWriteError", async () => {
    const failure = new Error("disco lleno");
    const { writer } = createWriter({ fail: failure });
    const entries = [
      makeEntry({
        path: "src/a.ts",
        content: "export const a = 1;\n",
        mode: "full",
      }),
    ];

    await expect(
      createSaveContext(writer).saveContext.execute("/proyecto", entries),
    ).rejects.toMatchObject({
      name: "ContextFileWriteError",
      cause: failure,
    });
    await expect(
      createSaveContext(writer).saveContext.execute("/proyecto", entries),
    ).rejects.toBeInstanceOf(ContextFileWriteError);
  });
});
