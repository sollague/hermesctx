/**
 * Política centralizada de archivos sensibles.
 *
 * Es una lista negra obligatoria: el escáner la aplica siempre, antes de leer
 * contenido y con independencia de .gitignore o de cualquier preferencia.
 * La única excepción es el nombre exacto .env.example, que puede escanearse
 * (su contenido sigue pasando por la sanitización obligatoria).
 */
const SENSITIVE_BASENAME_PATTERNS: readonly RegExp[] = [
  /^\.env(?:\..+)?$/i,
  /\.(?:pem|key|p12|pfx)$/i,
  /^id_rsa$/i,
  /^id_ed25519$/i,
  /^credentials\.json$/i,
  /^serviceaccount.*\.json$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^kubeconfig$/i,
  /\.(?:sql\.gz|dump|bak|sqlite|sqlite3|db|log)$/i,
];

const ENV_EXAMPLE_BASENAME = ".env.example";

export class SecurityPolicy {
  /** Normaliza una ruta relativa para compararla de forma estable. */
  private normalize(relativePath: string): { normalized: string; basename: string } {
    const normalized = relativePath
      .replace(/\\/g, "/")
      .replace(/^\.\/+/, "")
      .replace(/\/+/g, "/")
      .replace(/\/$/, "")
      .toLowerCase();
    const segments = normalized.split("/");
    return {
      normalized,
      basename: segments[segments.length - 1] ?? "",
    };
  }

  /**
   * Indica si el archivo debe quedar bloqueado. Acepta tanto un nombre de
   * archivo como una ruta relativa (con "/" o "\").
   */
  isSensitiveFile(relativePath: string): boolean {
    const { basename, normalized } = this.normalize(relativePath);
    if (basename.length === 0) {
      return false;
    }

    // Defensa adicional: componentes de ruta que son en sí mismos nombres
    // sensibles (por ejemplo, un directorio llamado "credentials.json").
    // Se comprueba antes de la excepción para que un .env.example dentro de
    // un directorio sensible tampoco quede expuesto.
    const segments = normalized.split("/");
    const parentIsSensitive = segments
      .slice(0, -1)
      .some(
        (segment) =>
          segment !== ENV_EXAMPLE_BASENAME &&
          SENSITIVE_BASENAME_PATTERNS.some((pattern) => pattern.test(segment)),
      );
    if (parentIsSensitive) {
      return true;
    }

    if (basename === ENV_EXAMPLE_BASENAME) {
      return false;
    }

    return SENSITIVE_BASENAME_PATTERNS.some((pattern) => pattern.test(basename));
  }

  /** Indica si un archivo es un .env.example permitido por la excepción. */
  isAllowedEnvExample(relativePath: string): boolean {
    return (
      this.normalize(relativePath).basename === ENV_EXAMPLE_BASENAME &&
      !this.isSensitiveFile(relativePath)
    );
  }
}

export const defaultSecurityPolicy = new SecurityPolicy();
