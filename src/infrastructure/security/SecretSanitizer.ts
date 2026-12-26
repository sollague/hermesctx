import type { ContentSanitizer } from "../../application/ports/ContentSanitizer.js";
import type { SanitizationResult } from "../../domain/value-objects/SanitizationResult.js";

/**
 * Regla de redacción extensible. `pattern` puede incluir flags (se fuerza
 * siempre el flag global) y `replacement` admite referencias $1, $2, etc.
 */
export interface RedactionRule {
  readonly id: string;
  readonly pattern: RegExp;
  readonly replacement: string;
}

const PASSWORD_MASK = "[REDACTED_PASSWORD]";

function connectionRule(id: "postgres" | "mysql" | "mongodb"): RedactionRule {
  const schemes: Readonly<Record<typeof id, string>> = {
    postgres: "postgres(?:ql)?",
    mysql: "mysql",
    mongodb: "mongodb(?:\\+srv)?",
  };

  return {
    id: `connection-${id}`,
    // Conserva esquema, usuario y resto de la URI; oculta solo la contraseña.
    pattern: new RegExp(
      `(${schemes[id]}://)([^/\\s:@]*):([^@\\s/]+)@`,
      "gi",
    ),
    replacement: `$1$2:${PASSWORD_MASK}@`,
  };
}

export const DEFAULT_REDACTION_RULES: readonly RedactionRule[] = [
  connectionRule("postgres"),
  connectionRule("mysql"),
  connectionRule("mongodb"),
  {
    id: "private-key-block",
    pattern:
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: "[REDACTED_PRIVATE_KEY]",
  },
  {
    // Si el bloque está truncado o no tiene marca END, se redacta desde la
    // cabecera hasta el final para no filtrar la clave incompleta.
    id: "private-key-unterminated",
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*$/g,
    replacement: "[REDACTED_PRIVATE_KEY]",
  },
  {
    id: "aws-access-key",
    pattern: /AKIA[0-9A-Z]{16}/g,
    replacement: "[REDACTED_AWS_KEY]",
  },
  {
    id: "api-key",
    // Superset del patrón mínimo solicitado: admite "-" y "_" para cubrir
    // formatos habituales tipo sk-proj-... sin dejar sufijos expuestos.
    pattern: /sk-[a-zA-Z0-9_-]{20,}/g,
    replacement: "[REDACTED_API_KEY]",
  },
  {
    id: "github-token",
    pattern: /ghp_[a-zA-Z0-9]{36,}/g,
    replacement: "[REDACTED_GITHUB_TOKEN]",
  },
];

function toGlobalPattern(pattern: RegExp): RegExp {
  const flags = pattern.flags.replace(/[gy]/g, "");
  return new RegExp(pattern.source, `${flags}g`);
}

/**
 * Servicio de sanitización independiente y sin estado compartido.
 * Acepta reglas adicionales por constructor para ampliar patrones en el futuro.
 */
export class SecretSanitizer implements ContentSanitizer {
  private readonly rules: readonly RedactionRule[];

  constructor(rules: readonly RedactionRule[] = DEFAULT_REDACTION_RULES) {
    this.rules = [...rules];
  }

  sanitize(text: string): SanitizationResult {
    let sanitizedText = text;
    let redactedCount = 0;

    for (const rule of this.rules) {
      // Cada invocación crea su propia RegExp para no compartir lastIndex.
      const pattern = toGlobalPattern(rule.pattern);
      const matches = sanitizedText.match(pattern);
      if (matches === null) {
        continue;
      }

      redactedCount += matches.length;
      sanitizedText = sanitizedText.replace(pattern, rule.replacement);
    }

    return { sanitizedText, redactedCount };
  }
}
