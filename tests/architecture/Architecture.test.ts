import ts from "typescript";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

type Layer = "domain" | "application" | "infrastructure" | "presentation";

interface SourceModule {
  relativePath: string;
  layer: Layer | "root";
  specifiers: string[];
  source: string;
}

const WRITE_CAPABLE_PATTERN =
  /\b(?:writeFile|appendFile|createWriteStream|rename|unlink|rmdir|mkdir|chmod|chown|symlink|link|copyFile|cp)\b|\btruncate(?:Sync)?\b(?!-)|O_WRONLY|O_RDWR|O_CREAT|O_TRUNC|O_APPEND/;

const SRC_ROOT = fileURLToPath(new URL("../../src/", import.meta.url));

const ALLOWED_DEPENDENCIES: Readonly<Record<Layer | "root", ReadonlySet<string>>> = {
  domain: new Set(),
  application: new Set(),
  infrastructure: new Set(["fast-glob", "ignore", "clipboardy"]),
  presentation: new Set(["react", "ink"]),
  root: new Set(["react", "ink"]),
};

const ALLOWED_INTERNAL_LAYERS: Readonly<Record<Layer | "root", readonly string[]>> = {
  domain: ["domain"],
  application: ["application", "domain"],
  infrastructure: ["infrastructure", "application", "domain"],
  presentation: ["presentation", "application", "domain"],
  root: ["domain", "application", "infrastructure", "presentation"],
};

const FORBIDDEN_NETWORK_MODULES = new Set([
  "node:http",
  "node:https",
  "node:http2",
  "node:net",
  "node:tls",
  "node:dgram",
  "node:dns",
  "node:child_process",
  "http",
  "https",
  "http2",
  "net",
  "tls",
  "dgram",
  "dns",
  "child_process",
  "axios",
  "node-fetch",
  "undici",
  "ws",
]);

function isSourceFile(name: string): boolean {
  return name.endsWith(".ts") || name.endsWith(".tsx");
}

async function collectSourcePaths(
  relativeDir = "",
): Promise<string[]> {
  const absoluteDir = path.join(SRC_ROOT, relativeDir);
  const entries = await readdir(absoluteDir, { withFileTypes: true });
  const paths: string[] = [];

  for (const entry of entries) {
    const relativePath =
      relativeDir.length === 0 ? entry.name : `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) {
      paths.push(...(await collectSourcePaths(relativePath)));
    } else if (entry.isFile() && isSourceFile(entry.name)) {
      paths.push(relativePath);
    }
  }

  return paths.sort();
}

function resolveLayer(relativePath: string): Layer | "root" {
  const [first] = relativePath.split("/");
  if (
    first === "domain" ||
    first === "application" ||
    first === "infrastructure" ||
    first === "presentation"
  ) {
    return first;
  }
  return "root";
}

function collectModuleSpecifiers(relativePath: string, source: string): string[] {
  const kind = relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    relativePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    kind,
  );
  const specifiers: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    ) {
      const argument = node.arguments[0];
      if (argument !== undefined && ts.isStringLiteral(argument)) {
        specifiers.push(argument.text);
      }
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression !== undefined &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      specifiers.push(node.moduleReference.expression.text);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return specifiers;
}

describe("Arquitectura y límites de seguridad del código fuente", () => {
  let modules: SourceModule[];

  beforeAll(async () => {
    const sourcePaths = await collectSourcePaths();
    modules = await Promise.all(
      sourcePaths.map(async (relativePath) => {
        const source = await readFile(path.join(SRC_ROOT, relativePath), "utf8");
        return {
          relativePath,
          layer: resolveLayer(relativePath),
          specifiers: collectModuleSpecifiers(relativePath, source),
          source,
        };
      }),
    );
  });

  it("encuentra todos los módulos de src y ningún dominio vacío", () => {
    const paths = modules.map((module) => module.relativePath);
    expect(paths).toContain("index.tsx");
    expect(paths).toContain("domain/policies/SecurityPolicy.ts");
    expect(paths).toContain("infrastructure/filesystem/SecureFileReader.ts");
    expect(paths).toContain("presentation/tui/App.tsx");
  });

  it("usa la extensión .js en todos los imports relativos", () => {
    const invalid: string[] = [];

    for (const module of modules) {
      for (const specifier of module.specifiers) {
        if (specifier.startsWith(".") && !specifier.endsWith(".js")) {
          invalid.push(`${module.relativePath}: ${specifier}`);
        }
      }
    }

    expect(invalid).toEqual([]);
  });

  it("respeta la dirección de dependencias entre capas", () => {
    const violations: string[] = [];

    for (const module of modules) {
      for (const specifier of module.specifiers) {
        if (!specifier.startsWith(".")) {
          continue;
        }
        const resolved = path.posix.normalize(
          path.posix.join(path.posix.dirname(module.relativePath), specifier),
        );
        if (
          resolved === ".." ||
          resolved.startsWith("../") ||
          resolved.startsWith("/")
        ) {
          violations.push(
            `${module.relativePath}: import relativo fuera de src (${specifier})`,
          );
          continue;
        }
        const targetLayer = resolveLayer(resolved);
        if (targetLayer === "root") {
          violations.push(
            `${module.relativePath}: importa el punto de composición (${specifier})`,
          );
          continue;
        }
        if (!ALLOWED_INTERNAL_LAYERS[module.layer].includes(targetLayer)) {
          violations.push(
            `${module.relativePath}: ${module.layer} no puede importar ${targetLayer} (${specifier})`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("restringe dependencias externas por capa y mantiene puro el núcleo", () => {
    const violations: string[] = [];

    for (const module of modules) {
      for (const specifier of module.specifiers) {
        if (specifier.startsWith(".")) {
          continue;
        }
        if (
          (module.layer === "infrastructure" || module.layer === "root") &&
          specifier.startsWith("node:")
        ) {
          continue;
        }
        if (!ALLOWED_DEPENDENCIES[module.layer].has(specifier)) {
          violations.push(
            `${module.relativePath}: dependencia externa no permitida "${specifier}"`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("no incorpora clientes de red ni ejecución de scripts propios", () => {
    const violations: string[] = [];

    for (const module of modules) {
      for (const specifier of module.specifiers) {
        if (FORBIDDEN_NETWORK_MODULES.has(specifier)) {
          violations.push(`${module.relativePath}: ${specifier}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("solo el adaptador de portapapeles importa clipboardy", () => {
    const importers = modules
      .filter((module) => module.specifiers.includes("clipboardy"))
      .map((module) => module.relativePath);

    expect(importers).toEqual(["infrastructure/clipboard/ClipboardyAdapter.ts"]);
  });

  it("limita las operaciones de escritura al adaptador del contexto del proyecto", () => {
    const writers = modules
      .filter((module) => WRITE_CAPABLE_PATTERN.test(module.source))
      .map((module) => module.relativePath);

    expect(writers).toEqual([
      "infrastructure/filesystem/SecureContextWriter.ts",
    ]);
  });

  it("mantiene la escritura del contexto aislada en su puerto y caso de uso", () => {
    const portImporters = modules
      .filter((module) =>
        module.specifiers.some((specifier) =>
          specifier.endsWith("/ContextFileWriter.js"),
        ),
      )
      .map((module) => module.relativePath);

    expect(portImporters).toContain("application/use-cases/SaveContext.ts");
    expect(portImporters).toContain(
      "infrastructure/filesystem/SecureContextWriter.ts",
    );
    expect(portImporters).toContain(
      "infrastructure/filesystem/FastGlobScanner.ts",
    );
    expect(portImporters).not.toContain("application/use-cases/CopyContext.ts");
  });
});
