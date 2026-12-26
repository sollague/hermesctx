import { describe, expect, it } from "vitest";
import { SecurityPolicy } from "../../src/domain/policies/SecurityPolicy.js";

describe("SecurityPolicy", () => {
  const policy = new SecurityPolicy();

  it.each([
    ".env",
    ".env.local",
    ".env.production",
    ".env.staging",
    "config/.env",
    "apps/api/.env.test",
    ".env.example.bak",
    ".env.example.local",
    "docs/.env.example.md",
    "server.pem",
    "certs/private.key",
    "cert.p12",
    "cert.pfx",
    "id_rsa",
    "ssh/id_ed25519",
    "credentials.json",
    "config/credentials.json",
    "serviceAccount.json",
    "serviceAccount-prod.json",
    "nested/serviceAccountDev.json",
    ".npmrc",
    "packages/app/.npmrc",
    ".pypirc",
    "kubeconfig",
    "ops/kubeconfig",
    "backup.sql.gz",
    "db/schema.sql.gz",
    "database.dump",
    "old.bak",
    "app.sqlite",
    "app.sqlite3",
    "data/app.db",
    "logs/app.log",
    "CREDENTIALS.JSON",
    "CONFIG\\.ENV",
    "C:\\project\\config\\.env",
  ])("bloquea el archivo sensible %s", (filePath) => {
    expect(policy.isSensitiveFile(filePath)).toBe(true);
  });

  it.each([
    ".env.example",
    "config/.env.example",
    "README.md",
    "src/environment.ts",
    "src/keyboard.ts",
    "src/credentials.ts",
    "credentials.json.md",
    "serviceAccount.md",
    "serviceAccount.json.md",
    "backup.sql",
    "database.dump.txt",
    "app.sqlite.readme",
    "logger.ts",
    "docs/.npmrc.md",
  ])("permite el archivo no sensible %s", (filePath) => {
    expect(policy.isSensitiveFile(filePath)).toBe(false);
  });

  it("solo permite la excepción exacta .env.example, también en subdirectorios", () => {
    expect(policy.isAllowedEnvExample(".env.example")).toBe(true);
    expect(policy.isAllowedEnvExample("config/.env.example")).toBe(true);
    expect(policy.isSensitiveFile(".env.example")).toBe(false);
    expect(policy.isSensitiveFile("config/.env.example")).toBe(false);
    expect(policy.isSensitiveFile(".env.example.bak")).toBe(true);
    expect(policy.isSensitiveFile(".env.example.pem")).toBe(true);
  });

  it("bloquea descendientes de directorios sensibles aunque el archivo final sea .env.example", () => {
    for (const sensitiveDescendant of [
      "credentials.json/.env.example",
      "secrets/.env/notes.md",
      "archive.dump/data.txt",
      "config/.env/README.md",
    ]) {
      expect(policy.isSensitiveFile(sensitiveDescendant)).toBe(true);
      expect(policy.isAllowedEnvExample(sensitiveDescendant)).toBe(false);
    }

    // Un directorio llamado .env.example no es un secreto en sí mismo.
    expect(policy.isSensitiveFile("config/.env.example/README.md")).toBe(false);
  });
});
