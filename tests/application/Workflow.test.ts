import { describe, expect, it } from "vitest";
import type { FileEntry } from "../../src/domain/entities/FileEntry.js";
import { estimateTokens } from "../../src/domain/value-objects/TokenEstimate.js";
import type { Clipboard } from "../../src/application/ports/Clipboard.js";
import {
  ClipboardUnavailableError,
  NoFilesSelectedError,
  UnconfirmedSqlFileError,
  UnknownSelectionPathError,
} from "../../src/application/errors/ContextErrors.js";
import { CopyContext } from "../../src/application/use-cases/CopyContext.js";
import { GenerateContext } from "../../src/application/use-cases/GenerateContext.js";
import { PreviewFile } from "../../src/application/use-cases/PreviewFile.js";
import { SelectFiles } from "../../src/application/use-cases/SelectFiles.js";
import { BasicCompressor } from "../../src/infrastructure/compression/BasicCompressor.js";
import { SecretSanitizer } from "../../src/infrastructure/security/SecretSanitizer.js";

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
    ...(overrides.compressedTokens !== undefined
      ? { compressedTokens: overrides.compressedTokens }
      : {}),
    ...(overrides.warning !== undefined ? { warning: overrides.warning } : {}),
    ...(overrides.sqlConfirmed !== undefined
      ? { sqlConfirmed: overrides.sqlConfirmed }
      : {}),
  };
}

const AWS_KEY_1 = "AKIAABCDEFGHIJKLMNOP";
const AWS_KEY_2 = "AKIAQRSTUVWXYZ234567";
const API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456";
const GITHUB_TOKEN = `ghp_${"c".repeat(36)}`;

function createWorkflow() {
  const compressor = new BasicCompressor();
  const sanitizer = new SecretSanitizer();
  return {
    compressor,
    sanitizer,
    generateContext: new GenerateContext(compressor, sanitizer),
    previewFile: new PreviewFile(compressor, sanitizer),
    selectFiles: new SelectFiles(),
  };
}

describe("GenerateContext", () => {
  const { compressor, generateContext } = createWorkflow();

  it("incluye exclusivamente archivos seleccionados y calcula estadísticas", () => {
    const included = makeEntry({
      path: "src/included.ts",
      content: "export const included = 1;\n",
      mode: "full",
    });
    const excluded = makeEntry({
      path: "src/excluded.ts",
      content: "export const excluded = 'NO_DEBE_APARECER';\n",
      mode: "none",
    });

    const context = generateContext.execute([included, excluded]);

    expect(context.markdown).toContain("- src/included.ts");
    expect(context.markdown).toContain("### src/included.ts");
    expect(context.markdown).toContain("export const included = 1;");
    expect(context.markdown).not.toContain("excluded.ts");
    expect(context.markdown).not.toContain("NO_DEBE_APARECER");
    expect(context.stats).toMatchObject({
      totalFiles: 2,
      selectedFiles: 1,
      fullFiles: 1,
      compressedFiles: 0,
      originalTokens: included.rawTokens,
      outputTokens: included.rawTokens,
      savedTokens: 0,
      savingsPercent: 0,
      redactedCount: 0,
    });
    expect(context.stats.markdownTokens).toBe(estimateTokens(context.markdown));
  });

  it("sanitiza el documento completo y cuenta todas las coincidencias ocultadas", () => {
    const first = makeEntry({
      path: "src/keys.ts",
      content: [
        `export const aws1 = "${AWS_KEY_1}";`,
        `export const aws2 = "${AWS_KEY_2}";`,
        `export const api = "${API_KEY}";`,
      ].join("\n"),
      mode: "full",
    });
    const second = makeEntry({
      path: "src/connections.ts",
      content: [
        `export const gh = "${GITHUB_TOKEN}";`,
        'export const pg = "postgres://admin:superSecret@db.example.com:5432/app?sslmode=require";',
        'export const mysql = "mysql://root:mysqlSecret@localhost:3306/shop";',
      ].join("\n"),
      mode: "full",
    });

    const context = generateContext.execute([first, second]);

    expect(context.stats.redactedCount).toBe(6);
    for (const secret of [
      AWS_KEY_1,
      AWS_KEY_2,
      API_KEY,
      GITHUB_TOKEN,
      "superSecret",
      "mysqlSecret",
    ]) {
      expect(context.markdown).not.toContain(secret);
    }
    expect(context.markdown.match(/\[REDACTED_AWS_KEY\]/g)).toHaveLength(2);
    expect(context.markdown).toContain("[REDACTED_API_KEY]");
    expect(context.markdown).toContain("[REDACTED_GITHUB_TOKEN]");
    expect(context.markdown).toContain(
      "postgres://admin:[REDACTED_PASSWORD]@db.example.com:5432/app?sslmode=require",
    );
    expect(context.markdown).toContain(
      "mysql://root:[REDACTED_PASSWORD]@localhost:3306/shop",
    );
    expect(context.stats.originalTokens).toBe(first.rawTokens + second.rawTokens);
    expect(context.stats.outputTokens).toBe(first.rawTokens + second.rawTokens);
  });

  it("usa el contenido comprimido y también lo sanitiza antes de devolverlo", () => {
    const content = `export function connect(apiKey = "${API_KEY}"): string {
  const aws = "${AWS_KEY_1}";
  return apiKey + aws;
}
`;
    const entry = makeEntry({
      path: "src/connect.ts",
      content,
      mode: "compressed",
    });
    const skeleton = compressor.compress({
      path: entry.path,
      extension: entry.extension,
      content,
    });

    const context = generateContext.execute([entry]);

    expect(context.markdown).toContain(
      'export function connect(apiKey = "[REDACTED_API_KEY]"): string { /* ... */ }',
    );
    expect(context.markdown).not.toContain(API_KEY);
    expect(context.markdown).not.toContain(AWS_KEY_1);
    expect(context.markdown).not.toContain("return apiKey + aws");
    expect(context.stats.redactedCount).toBe(1);
    expect(context.stats.compressedFiles).toBe(1);
    expect(context.stats.fullFiles).toBe(0);
    expect(context.stats.originalTokens).toBe(entry.rawTokens);
    expect(context.stats.outputTokens).toBe(estimateTokens(skeleton));
    expect(context.stats.savedTokens).toBeGreaterThan(0);
    expect(context.stats.savingsPercent).toBeGreaterThan(0);
  });

  it("rechaza archivos SQL sospechosos sin confirmación explícita", () => {
    const sql = makeEntry({
      path: "db/seed.sql",
      content: "INSERT INTO a VALUES (1);\nINSERT INTO b VALUES (2);\n",
      mode: "full",
      warning: "sql-data",
      sqlConfirmed: false,
    });

    expect(() => generateContext.execute([sql])).toThrow(UnconfirmedSqlFileError);
    try {
      generateContext.execute([sql]);
    } catch (error) {
      expect(error).toBeInstanceOf(UnconfirmedSqlFileError);
      expect((error as UnconfirmedSqlFileError).path).toBe("db/seed.sql");
    }

    const confirmed: FileEntry = { ...sql, sqlConfirmed: true };
    const context = generateContext.execute([confirmed]);
    expect(context.markdown).toContain("### db/seed.sql");
    expect(context.markdown).toContain("INSERT INTO b VALUES (2);");
  });

  it("falla si no hay archivos seleccionados", () => {
    const entry = makeEntry({
      path: "src/only-excluded.ts",
      content: "export const x = 1;",
      mode: "none",
    });

    expect(() => generateContext.execute([entry])).toThrow(NoFilesSelectedError);
    expect(() => generateContext.execute([])).toThrow(NoFilesSelectedError);
  });
});

describe("SelectFiles", () => {
  const { selectFiles } = createWorkflow();

  it("cicla none -> full -> compressed -> none sin mutar las entradas originales", () => {
    const original = makeEntry({ path: "src/a.ts", content: "export const a = 1;" });
    const snapshot = { ...original };

    const first = selectFiles.cycle([original], "src/a.ts");
    expect(first.status).toBe("updated");
    if (first.status !== "updated") return;
    expect(first.mode).toBe("full");
    expect(first.entries[0]?.mode).toBe("full");
    expect(first.entries[0]).not.toBe(original);
    expect(original).toEqual(snapshot);

    const second = selectFiles.cycle(first.entries, "src/a.ts");
    expect(second.status).toBe("updated");
    if (second.status !== "updated") return;
    expect(second.entries[0]?.mode).toBe("compressed");

    const third = selectFiles.cycle(second.entries, "src/a.ts");
    expect(third.status).toBe("updated");
    if (third.status !== "updated") return;
    expect(third.entries[0]?.mode).toBe("none");
    expect(original.mode).toBe("none");
    expect(first.entries[0]?.mode).toBe("full");
  });

  it("exige confirmación explícita para SQL sospechoso y la revoca al excluirlo", () => {
    const sql = makeEntry({
      path: "db/seed.sql",
      content: "INSERT INTO a VALUES (1);\nINSERT INTO b VALUES (2);",
      warning: "sql-data",
    });

    const pending = selectFiles.cycle([sql], "db/seed.sql");
    expect(pending.status).toBe("confirmation-required");
    if (pending.status !== "confirmation-required") return;
    expect(pending.entries[0]?.mode).toBe("none");
    expect(pending.entries[0]?.sqlConfirmed).not.toBe(true);

    // Confirmar sin pasar por la confirmación pendiente no es posible desde
    // el ciclo normal: sigue pendiente mientras no se confirme.
    expect(selectFiles.cycle(pending.entries, "db/seed.sql").status).toBe(
      "confirmation-required",
    );

    const confirmed = selectFiles.confirmSqlInclusion([sql], "db/seed.sql");
    expect(confirmed[0]).toMatchObject({
      mode: "full",
      sqlConfirmed: true,
      warning: "sql-data",
    });
    expect(sql.mode).toBe("none");

    const compressed = selectFiles.cycle(confirmed, "db/seed.sql");
    expect(compressed.status).toBe("updated");
    if (compressed.status !== "updated") return;
    expect(compressed.entries[0]).toMatchObject({
      mode: "compressed",
      sqlConfirmed: true,
    });

    const excluded = selectFiles.cycle(compressed.entries, "db/seed.sql");
    expect(excluded.status).toBe("updated");
    if (excluded.status !== "updated") return;
    expect(excluded.entries[0]).toMatchObject({
      mode: "none",
      sqlConfirmed: false,
    });

    // Al volver a intentar incluirla, se requiere confirmar de nuevo.
    expect(selectFiles.cycle(excluded.entries, "db/seed.sql").status).toBe(
      "confirmation-required",
    );
  });

  it("rechaza rutas que no pertenecen al conjunto escaneado", () => {
    expect(() => selectFiles.cycle([], "no-existe.ts")).toThrow(
      UnknownSelectionPathError,
    );
    expect(() => selectFiles.confirmSqlInclusion([], "no-existe.sql")).toThrow(
      UnknownSelectionPathError,
    );
  });
});

describe("PreviewFile", () => {
  const { previewFile } = createWorkflow();

  it("sanitiza la vista previa en modo completo", () => {
    const entry = makeEntry({
      path: "src/secret.ts",
      content: `const key = "${AWS_KEY_1}";\n`,
      mode: "full",
      warning: "sql-data",
    });

    const preview = previewFile.execute(entry);

    expect(preview.content).toBe('const key = "[REDACTED_AWS_KEY]";\n');
    expect(preview.content).not.toContain(AWS_KEY_1);
    expect(preview.redactedCount).toBe(1);
    expect(preview.tokens).toBe(estimateTokens(preview.content));
    expect(preview).toMatchObject({
      path: "src/secret.ts",
      mode: "full",
      language: "ts",
      warning: "sql-data",
    });
  });

  it("en modo excluido muestra información y nunca el contenido original", () => {
    const entry = makeEntry({
      path: "src/secret.ts",
      content: `const key = "${AWS_KEY_1}";\n`,
      mode: "none",
      warning: "sql-data",
    });

    const preview = previewFile.execute(entry);

    expect(preview.content).toContain("Archivo excluido");
    expect(preview.content).not.toContain(AWS_KEY_1);
    expect(preview.content).not.toContain("const key");
    expect(preview.tokens).toBe(0);
    expect(preview.redactedCount).toBe(0);
    expect(preview.warning).toBe("sql-data");
  });

  it("en modo comprimido comprime primero y sanitiza después", () => {
    const entry = makeEntry({
      path: "src/connect.ts",
      content: `export function connect(apiKey = "${API_KEY}"): string {\n  const body = "no-debe-verse";\n  return body;\n}\n`,
      mode: "compressed",
    });

    const preview = previewFile.execute(entry);

    expect(preview.content).toContain(
      'export function connect(apiKey = "[REDACTED_API_KEY]"): string { /* ... */ }',
    );
    expect(preview.content).not.toContain(API_KEY);
    expect(preview.content).not.toContain("no-debe-verse");
    expect(preview.redactedCount).toBe(1);
    expect(preview.mode).toBe("compressed");
  });
});

describe("CopyContext", () => {
  const { generateContext, compressor, sanitizer } = createWorkflow();

  function createClipboard(behavior: "ok" | "fail"): {
    clipboard: Clipboard;
    writes: string[];
  } {
    const writes: string[] = [];
    const clipboard: Clipboard = {
      writeText: async (text: string) => {
        if (behavior === "fail") {
          throw new Error("portapapeles no disponible");
        }
        writes.push(text);
      },
    };
    return { clipboard, writes };
  }

  it("entrega al portapapeles exactamente el Markdown sanitizado de GenerateContext", async () => {
    const { clipboard, writes } = createClipboard("ok");
    const copyContext = new CopyContext(generateContext, clipboard);

    const full = makeEntry({
      path: "src/env.ts",
      content: [
        `export const aws = "${AWS_KEY_1}";`,
        'export const db = "postgres://admin:superSecret@db.example.com:5432/app";',
      ].join("\n"),
      mode: "full",
    });
    const compressed = makeEntry({
      path: "src/connect.ts",
      content: `export function connect(apiKey = "${API_KEY}") {\n  return apiKey;\n}\n`,
      mode: "compressed",
    });
    const entries = [full, compressed];
    const expected = generateContext.execute(entries);

    const result = await copyContext.execute(entries);
    const written = writes[0];

    expect(writes).toHaveLength(1);
    expect(written).toBe(expected.markdown);
    expect(written).toBe(result.markdown);
    expect(result.stats.redactedCount).toBe(3);

    if (written === undefined) {
      throw new Error("El portapapeles no recibió contenido.");
    }
    for (const secret of [AWS_KEY_1, "superSecret", API_KEY]) {
      expect(written).not.toContain(secret);
    }
    expect(written).toContain("[REDACTED_AWS_KEY]");
    expect(written).toContain(
      "postgres://admin:[REDACTED_PASSWORD]@db.example.com:5432/app",
    );
    expect(written).toContain('apiKey = "[REDACTED_API_KEY]"');
    // El Markdown escrito coincide con una segunda generación sanitizada.
    expect(written).toBe(
      generateContext.execute(entries).markdown,
    );
    // Sanity check: el sanitizador real es el usado por el caso de uso.
    expect(sanitizer.sanitize(AWS_KEY_1).sanitizedText).toBe("[REDACTED_AWS_KEY]");
    expect(
      compressor.compress({
        path: compressed.path,
        extension: compressed.extension,
        content: compressed.content,
      }),
    ).toContain("apiKey");
  });

  it("no escribe en el portapapeles si no hay archivos seleccionados", async () => {
    const { clipboard, writes } = createClipboard("ok");
    const copyContext = new CopyContext(generateContext, clipboard);
    const entries = [
      makeEntry({ path: "src/a.ts", content: `const k = "${AWS_KEY_1}";`, mode: "none" }),
    ];

    await expect(copyContext.execute(entries)).rejects.toBeInstanceOf(
      NoFilesSelectedError,
    );
    expect(writes).toHaveLength(0);
  });

  it("no escribe en el portapapeles si un SQL sospechoso no fue confirmado", async () => {
    const { clipboard, writes } = createClipboard("ok");
    const copyContext = new CopyContext(generateContext, clipboard);
    const entries = [
      makeEntry({
        path: "db/seed.sql",
        content: "INSERT INTO a VALUES (1);\nINSERT INTO b VALUES (2);",
        mode: "full",
        warning: "sql-data",
        sqlConfirmed: false,
      }),
    ];

    await expect(copyContext.execute(entries)).rejects.toBeInstanceOf(
      UnconfirmedSqlFileError,
    );
    expect(writes).toHaveLength(0);
  });

  it("traduce un fallo del portapapeles a ClipboardUnavailableError", async () => {
    const { clipboard, writes } = createClipboard("fail");
    const copyContext = new CopyContext(generateContext, clipboard);
    const entries = [
      makeEntry({ path: "src/a.ts", content: `const k = "${AWS_KEY_1}";`, mode: "full" }),
    ];

    await expect(copyContext.execute(entries)).rejects.toBeInstanceOf(
      ClipboardUnavailableError,
    );
    expect(writes).toHaveLength(0);
  });
});
