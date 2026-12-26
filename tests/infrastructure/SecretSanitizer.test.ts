import { describe, expect, it } from "vitest";
import {
  DEFAULT_REDACTION_RULES,
  SecretSanitizer,
  type RedactionRule,
} from "../../src/infrastructure/security/SecretSanitizer.js";

describe("SecretSanitizer", () => {
  const sanitizer = new SecretSanitizer();

  it("oculta claves, tokens y contraseñas de conexión conservando el resto de la URI", () => {
    const awsKey = "AKIAABCDEFGHIJKLMNOP";
    const apiKey = "sk-abcdefghijklmnopqrstuvwxyz123456";
    const githubToken = `ghp_${"a".repeat(36)}`;
    const input = [
      `AWS_ACCESS_KEY_ID=${awsKey}`,
      `OPENAI_API_KEY=${apiKey}`,
      `GITHUB_TOKEN=${githubToken}`,
      "DATABASE_URL=postgres://admin:s3cr3t@db.example.com:5432/app?sslmode=require",
      "MYSQL_URL=mysql://root:mysqlPass@localhost:3306/shop",
      "MONGO_URL=mongodb://mongoUser:mongoPass@cluster.example.net/db",
    ].join("\n");

    const result = sanitizer.sanitize(input);

    expect(result.redactedCount).toBe(6);
    expect(result.sanitizedText).toBe(
      [
        "AWS_ACCESS_KEY_ID=[REDACTED_AWS_KEY]",
        "OPENAI_API_KEY=[REDACTED_API_KEY]",
        "GITHUB_TOKEN=[REDACTED_GITHUB_TOKEN]",
        "DATABASE_URL=postgres://admin:[REDACTED_PASSWORD]@db.example.com:5432/app?sslmode=require",
        "MYSQL_URL=mysql://root:[REDACTED_PASSWORD]@localhost:3306/shop",
        "MONGO_URL=mongodb://mongoUser:[REDACTED_PASSWORD]@cluster.example.net/db",
      ].join("\n"),
    );
    for (const secret of [
      awsKey,
      apiKey,
      githubToken,
      "s3cr3t",
      "mysqlPass",
      "mongoPass",
    ]) {
      expect(result.sanitizedText).not.toContain(secret);
    }
  });

  it.each(["RSA ", "EC ", "OPENSSH ", "", "ENCRYPTED "])(
    "redacta bloques PEM multilínea con cabecera '%sPRIVATE KEY'",
    (label) => {
      const pemBlock = [
        `-----BEGIN ${label}PRIVATE KEY-----`,
        "MIIEowIBAAKCAQEA0verySecretBase64Line",
        "anotherSecretLine==",
        `-----END ${label}PRIVATE KEY-----`,
      ].join("\n");
      const result = sanitizer.sanitize(`antes\n${pemBlock}\ndespués`);

      expect(result.redactedCount).toBe(1);
      expect(result.sanitizedText).toBe("antes\n[REDACTED_PRIVATE_KEY]\ndespués");
      expect(result.sanitizedText).not.toContain("BEGIN");
      expect(result.sanitizedText).not.toContain("MIIEow");
    },
  );

  it("redacta una clave PEM truncada desde la cabecera hasta el final", () => {
    const input =
      "config:\n-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\nsin marca de cierre";

    const result = sanitizer.sanitize(input);

    expect(result.redactedCount).toBe(1);
    expect(result.sanitizedText).toBe("config:\n[REDACTED_PRIVATE_KEY]");
    expect(result.sanitizedText).not.toContain("MIIEvQ");
  });

  it("cuenta cada coincidencia ocultada, no los archivos o llamadas", () => {
    const input = [
      "AKIAABCDEFGHIJKLMNOP",
      "AKIAQRSTUVWXYZ234567",
      "sk-abcdefghijklmnopqrstuvwx",
      `ghp_${"b".repeat(36)}`,
    ].join("\n");

    const result = sanitizer.sanitize(input);

    expect(result.redactedCount).toBe(4);
    expect(result.sanitizedText).not.toMatch(/AKIA|sk-|ghp_/);
  });

  it("conserva usuario, host, puerto, base y parámetros al enmascarar contraseñas", () => {
    const input = [
      "postgresql://user:p%40ss@db.internal:5432/app?schema=public",
      "postgres://user@db.internal/app",
      "mongodb+srv://appUser:secretPass@cluster0.example.net/app?retryWrites=true",
      "mysql://root:pass-with-words@127.0.0.1:3306/shop",
    ].join("\n");

    const result = sanitizer.sanitize(input);

    expect(result.redactedCount).toBe(3);
    expect(result.sanitizedText).toBe(
      [
        "postgresql://user:[REDACTED_PASSWORD]@db.internal:5432/app?schema=public",
        "postgres://user@db.internal/app",
        "mongodb+srv://appUser:[REDACTED_PASSWORD]@cluster0.example.net/app?retryWrites=true",
        "mysql://root:[REDACTED_PASSWORD]@127.0.0.1:3306/shop",
      ].join("\n"),
    );
  });

  it("enmascara la contraseña completa aunque contenga otro patrón sensible", () => {
    const result = sanitizer.sanitize(
      "mysql://user:AKIAABCDEFGHIJKLMNOP@db.example.com/app",
    );

    expect(result.redactedCount).toBe(1);
    expect(result.sanitizedText).toBe(
      "mysql://user:[REDACTED_PASSWORD]@db.example.com/app",
    );
    expect(result.sanitizedText).not.toContain("AKIA");
  });

  it("no modifica textos sin secretos", () => {
    const input = "const answer = 42;\n// sin secretos aquí\n";
    const result = sanitizer.sanitize(input);

    expect(result.sanitizedText).toBe(input);
    expect(result.redactedCount).toBe(0);
  });

  it("admite reglas adicionales y fuerza el flag global", () => {
    const slackRule: RedactionRule = {
      id: "slack-token",
      pattern: /xoxb-[0-9]{4}-[A-Za-z0-9]+/,
      replacement: "[REDACTED_SLACK_TOKEN]",
    };
    const customSanitizer = new SecretSanitizer([
      ...DEFAULT_REDACTION_RULES,
      slackRule,
    ]);

    const result = customSanitizer.sanitize(
      "a=xoxb-1234-abc b=xoxb-5678-def key=AKIAABCDEFGHIJKLMNOP",
    );

    expect(result.redactedCount).toBe(3);
    expect(result.sanitizedText).toBe(
      "a=[REDACTED_SLACK_TOKEN] b=[REDACTED_SLACK_TOKEN] key=[REDACTED_AWS_KEY]",
    );
  });
});
