import { mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  FastGlobScanner,
  extensionOf,
} from "../../src/infrastructure/filesystem/FastGlobScanner.js";
import {
  UnsafeFileAccessError,
} from "../../src/infrastructure/filesystem/SecureFileReader.js";
import {
  createSymlink,
  createTempRoot,
  removeTempRoot,
  snapshotDirectory,
  writeProjectFile,
} from "../helpers/projectFixture.js";

describe("FastGlobScanner", () => {
  let workspace: string;
  let projectRoot: string;
  let outsideRoot: string;

  beforeEach(async () => {
    workspace = await createTempRoot();
    projectRoot = path.join(workspace, "project");
    outsideRoot = path.join(workspace, "outside");
    await mkdir(projectRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeTempRoot(workspace);
  });

  it("combina .gitignore, exclusiones, lista negra, binarios, tamaño y heurística SQL sin modificar archivos", async () => {
    await writeProjectFile(
      projectRoot,
      ".gitignore",
      [
        "ignored.txt",
        "ignored-dir/",
        ".env",
        "!.env",
        "credentials.json",
        "!credentials.json",
        "private.key",
        "!private.key",
      ].join("\n"),
    );

    // Debe incluirse (excepción .env.example) aunque su contenido tenga secretos.
    await writeProjectFile(
      projectRoot,
      ".env.example",
      "AWS_ACCESS_KEY_ID=AKIAABCDEFGHIJKLMNOP\n",
    );
    await writeProjectFile(projectRoot, "README.md", "# Demo\n");
    await writeProjectFile(projectRoot, "src/app.ts", "export const app = true;\n");
    await writeProjectFile(projectRoot, "docs/note.md", "nota\n");
    await writeProjectFile(projectRoot, "scripts/notes.txt", "INSERT INTO a VALUES (1);\nINSERT INTO b VALUES (2);\n");
    await writeProjectFile(projectRoot, "sql/schema.sql", "CREATE TABLE users (id INT);\n");
    await writeProjectFile(
      projectRoot,
      "sql/seed.sql",
      "INSERT INTO users (id) VALUES (1);\ninsert\n  into logs (id) VALUES (2);\n",
    );
    await writeProjectFile(projectRoot, "sql/single.sql", "INSERT INTO users (id) VALUES (1);\n");
    await writeProjectFile(projectRoot, "assets/logo.svg", '<svg width="8" height="8"><path d="M0 0"/></svg>');
    await writeProjectFile(projectRoot, "empty-file", "");
    await writeProjectFile(projectRoot, "text-noext", "texto plano sin NUL");
    await writeProjectFile(projectRoot, "binary-noext", Buffer.from([0x41, 0x00, 0x42, 0x43]));
    await writeProjectFile(projectRoot, "logo.png", "contenido que no se lee");
    await writeProjectFile(projectRoot, "PHOTO.PNG", "mayúsculas también se filtran");
    await writeProjectFile(
      projectRoot,
      "exact-limit.ts",
      "b".repeat(DEFAULT_MAX_FILE_SIZE_BYTES),
    );
    await writeProjectFile(
      projectRoot,
      "big.ts",
      "a".repeat(DEFAULT_MAX_FILE_SIZE_BYTES + 1),
    );

    // Lista negra: nunca deben aparecer, aunque .gitignore los negue.
    const blockedFiles: Record<string, string> = {
      ".env": "SECRET=1",
      ".env.local": "SECRET=2",
      ".npmrc": "//registry/:_authToken=secret",
      "credentials.json": '{"token":"secret"}',
      "private.key": "-----BEGIN PRIVATE KEY-----",
      "certs/server.pem": "-----BEGIN CERTIFICATE-----",
      "serviceAccount-prod.json": '{"private_key":"secret"}',
      "state.dump": "dump",
      "app.log": "log",
      "data/app.db": "db",
      "backup.sql.gz": "gz",
      "ignored.txt": "ignorado por gitignore",
      "ignored-dir/hidden.ts": "ignorado por gitignore",
    };
    for (const [relativePath, content] of Object.entries(blockedFiles)) {
      await writeProjectFile(projectRoot, relativePath, content);
    }

    // Exclusiones predeterminadas.
    const defaultExcluded: Record<string, string> = {
      "node_modules/pkg/index.js": "module.exports = 1;",
      ".git/config": "[core]",
      "dist/bundle.js": "bundle",
      "build/out.js": "out",
      "coverage/lcov.info": "coverage",
      "package-lock.json": "{}",
      "pnpm-lock.yaml": "lockfileVersion: 9",
      "yarn.lock": "# lock",
      "bun.lockb": "binary lock",
      "Cargo.lock": "[[package]]",
    };
    for (const [relativePath, content] of Object.entries(defaultExcluded)) {
      await writeProjectFile(projectRoot, relativePath, content);
    }

    const before = await snapshotDirectory(projectRoot);
    const scanner = new FastGlobScanner();
    const entries = await scanner.scan(projectRoot);
    const after = await snapshotDirectory(projectRoot);

    expect(after).toEqual(before);

    const paths = entries.map((entry) => entry.path);
    expect(paths).toEqual([
      ".env.example",
      ".gitignore",
      "README.md",
      "assets/logo.svg",
      "docs/note.md",
      "empty-file",
      "exact-limit.ts",
      "scripts/notes.txt",
      "sql/schema.sql",
      "sql/seed.sql",
      "sql/single.sql",
      "src/app.ts",
      "text-noext",
    ]);

    for (const entry of entries) {
      expect(entry.mode).toBe("none");
      expect(entry.rawTokens).toBe(Math.ceil(entry.content.length / 4));
      expect(entry.compressed).toBeUndefined();
    }

    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    expect(byPath.get(".env.example")?.content).toContain("AKIAABCDEFGHIJKLMNOP");
    expect(byPath.get("empty-file")?.content).toBe("");
    expect(byPath.get("empty-file")?.rawTokens).toBe(0);
    expect(byPath.get("exact-limit.ts")?.content.length).toBe(DEFAULT_MAX_FILE_SIZE_BYTES);
    expect(byPath.get("src/app.ts")?.extension).toBe("ts");
    expect(byPath.get(".gitignore")?.extension).toBe("");

    expect(byPath.get("sql/seed.sql")?.warning).toBe("sql-data");
    expect(byPath.get("sql/schema.sql")?.warning).toBeUndefined();
    expect(byPath.get("sql/single.sql")?.warning).toBeUndefined();
    expect(byPath.get("scripts/notes.txt")?.warning).toBeUndefined();
  });

  it("aplica un límite de tamaño configurable también a archivos sin extensión", async () => {
    await writeProjectFile(projectRoot, "small.txt", "1234567890");
    await writeProjectFile(projectRoot, "large.txt", "x".repeat(33));
    await writeProjectFile(projectRoot, "noext-large", "y".repeat(33));
    await writeProjectFile(projectRoot, "noext-ok", "z".repeat(32));
    await writeProjectFile(projectRoot, "noext-binary", Buffer.from([0x41, 0x00, 0x42]));

    const scanner = new FastGlobScanner({ maxFileSizeBytes: 32 });
    const entries = await scanner.scan(projectRoot);

    expect(entries.map((entry) => entry.path)).toEqual(["noext-ok", "small.txt"]);
  });

  it("rechaza archivos y directorios enlazados simbólicamente sin tocar el exterior", async () => {
    const outsideSecret = await writeProjectFile(
      outsideRoot,
      "outside-secret.txt",
      "SECRETO_EXTERNO",
    );
    await writeProjectFile(outsideRoot, "nested/outside.ts", "export const outside = 1;");
    await writeProjectFile(projectRoot, "safe.ts", "export const safe = 1;");

    await createSymlink(path.join(projectRoot, "leak.ts"), outsideSecret, "file");
    await createSymlink(path.join(projectRoot, "linked-dir"), outsideRoot, "dir");
    const outsideBefore = await snapshotDirectory(outsideRoot);

    const entries = await new FastGlobScanner().scan(projectRoot);

    expect(entries.map((entry) => entry.path)).toEqual(["safe.ts"]);
    expect(entries[0]?.content).not.toContain("SECRETO_EXTERNO");
    expect(await snapshotDirectory(outsideRoot)).toEqual(outsideBefore);
  });

  it("falla de forma segura si la raíz no existe o no es un directorio", async () => {
    const scanner = new FastGlobScanner();
    await expect(scanner.scan(path.join(workspace, "no-existe"))).rejects.toBeInstanceOf(
      UnsafeFileAccessError,
    );

    const fileRoot = await writeProjectFile(workspace, "archivo.txt", "no soy directorio");
    await expect(scanner.scan(fileRoot)).rejects.toBeInstanceOf(UnsafeFileAccessError);
  });

  it("calcula extensiones en minúsculas y reconoce archivos sin extensión", () => {
    expect(extensionOf("src/App.TSX")).toBe("tsx");
    expect(extensionOf("config/.env.local")).toBe("local");
    expect(extensionOf(".gitignore")).toBe("");
    expect(extensionOf("Makefile")).toBe("");
    expect(extensionOf("archive.tar.gz")).toBe("gz");
  });
});
