import { describe, expect, it } from "vitest";
import {
  BasicCompressor,
  describeSvg,
} from "../../src/infrastructure/compression/BasicCompressor.js";

const compressor = new BasicCompressor();

describe("BasicCompressor: TypeScript/JavaScript", () => {
  it("conserva imports, interfaces, tipos y firmas, y elimina cuerpos de funciones y métodos", () => {
    const source = `import { readFile } from "node:fs/promises";
import type { User } from "./types.js";

export interface UserRecord {
  id: string;
  name: string;
}

export type Role = "admin" | "user";

export async function loadUser(id: string): Promise<UserRecord> {
  const bodyOnlySecret = "no-debe-salir";
  return { id, name: bodyOnlySecret };
}

export const formatName = (user: UserRecord): string => {
  return user.name.trim();
};

export const double = (value: number): number => value * 2;

export class UserService {
  private readonly cache = new Map<string, UserRecord>();

  constructor(private readonly loader: (id: string) => Promise<UserRecord>) {}

  async getUser(id: string): Promise<UserRecord> {
    const cached = this.cache.get(id);
    return cached ?? this.loader(id);
  }

  get size(): number {
    return this.cache.size;
  }
}
`;

    const compressed = compressor.compress({
      path: "src/service.ts",
      extension: "ts",
      content: source,
    });

    expect(compressed).toContain('import { readFile } from "node:fs/promises";');
    expect(compressed).toContain('import type { User } from "./types.js";');
    expect(compressed).toContain("export interface UserRecord {\n  id: string;\n  name: string;\n}");
    expect(compressed).toContain('export type Role = "admin" | "user";');
    expect(compressed).toContain(
      "export async function loadUser(id: string): Promise<UserRecord> { /* ... */ }",
    );
    expect(compressed).toContain(
      "export const formatName = (user: UserRecord): string => { /* ... */ };",
    );
    expect(compressed).toContain("export class UserService {");
    expect(compressed).toContain("private readonly cache = new Map<string, UserRecord>();");
    expect(compressed).toContain(
      "constructor(private readonly loader: (id: string) => Promise<UserRecord>) { /* ... */ }",
    );
    expect(compressed).toContain(
      "async getUser(id: string): Promise<UserRecord> { /* ... */ }",
    );
    expect(compressed).toContain("get size(): number { /* ... */ }");

    for (const bodyFragment of [
      "bodyOnlySecret",
      "no-debe-salir",
      "user.name.trim()",
      "this.cache.get(id)",
      "this.cache.size",
      "return cached",
    ]) {
      expect(compressed).not.toContain(bodyFragment);
    }

    // Una expresión arrow sin bloque se conserva íntegra: es conservador.
    expect(compressed).toContain(
      "export const double = (value: number): number => value * 2;",
    );
    expect(compressed.length).toBeLessThan(source.length);
  });

  it("no corrompe alias de tipos con tipos función que devuelven objetos", () => {
    const source = `export type Handler = (input: string) => { ok: boolean; data: string };

export const makeHandler = (prefix: string): Handler => {
  return (input) => ({ ok: true, data: prefix + input });
};
`;
    const compressed = compressor.compress({
      path: "src/handler.ts",
      extension: "ts",
      content: source,
    });

    expect(compressed).toContain(
      "export type Handler = (input: string) => { ok: boolean; data: string };",
    );
    expect(compressed).toContain(
      "export const makeHandler = (prefix: string): Handler => { /* ... */ };",
    );
    expect(compressed).not.toContain("prefix + input");
  });

  it("conserva firmas de sobrecarga y comprime solo la implementación con cuerpo", () => {
    const source = `export function parseValue(value: string): string;
export function parseValue(value: string): string {
  return value.trim();
}
`;
    const compressed = compressor.compress({
      path: "src/parse.ts",
      extension: "ts",
      content: source,
    });

    expect(compressed).toContain("export function parseValue(value: string): string;");
    expect(compressed).toContain(
      "export function parseValue(value: string): string { /* ... */ }",
    );
    expect(compressed).not.toContain("value.trim()");
  });

  it("no comprime métodos anidados dentro de objetos y tolera apóstrofes en TSX", () => {
    const source = `const config = { run() { return 1; } };

export function Card({ title }: { title: string }) {
  return <p>Don't panic, {title}</p>;
}
`;
    const compressed = compressor.compress({
      path: "src/Card.tsx",
      extension: "tsx",
      content: source,
    });

    expect(compressed).toContain("const config = { run() { return 1; } };");
    expect(compressed).toContain(
      "export function Card({ title }: { title: string }) { /* ... */ }",
    );
    expect(compressed).not.toContain("Don't panic");
  });

  it("devuelve el contenido original ante código estructuralmente incompleto", () => {
    const broken = "export function broken() {\n  return 1;\n";
    const compressed = compressor.compress({
      path: "src/broken.ts",
      extension: "ts",
      content: broken,
    });

    expect(compressed).toBe(broken);
  });

  it("no procesa archivos que no son TS/JS/SVG", () => {
    const content = '{"answer": 42}\n';
    expect(
      compressor.compress({ path: "data.json", extension: "json", content }),
    ).toBe(content);
  });
});

describe("BasicCompressor: SVG", () => {
  it("genera una descripción compacta con nombre, dimensiones y viewBox", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <path d="M0 0h24v24H0z" fill="none"/>
  <g><circle cx="12" cy="12" r="10"/></g>
</svg>`;

    const result = compressor.compress({
      path: "assets/icons/logo.svg",
      extension: "svg",
      content: svg,
    });

    expect(result).toBe("SVG logo.svg | width: 24 | height: 24 | viewBox: 0 0 24 24");
    expect(result).not.toContain("<path");
    expect(result).not.toContain("<circle");
    expect(result).not.toContain("M0 0h24");
  });

  it("omite viewBox cuando no existe y toma dimensiones de atributos", () => {
    const result = describeSvg(
      "brand/mark.svg",
      `<svg width='100px' height='50px'><rect width="100" height="50"/></svg>`,
    );

    expect(result).toBe("SVG mark.svg | width: 100px | height: 50px");
    expect(result).not.toContain("viewBox");
    expect(result).not.toContain("<rect");
  });

  it("usa las dimensiones del viewBox si faltan width/height", () => {
    const result = describeSvg(
      "icon.svg",
      `<svg viewBox="0 0 32 16"><path d="M0 0"/></svg>`,
    );

    expect(result).toBe("SVG icon.svg | width: 32 | height: 16 | viewBox: 0 0 32 16");
  });

  it("no devuelve markup pesado aunque el SVG no tenga etiqueta raíz reconocible", () => {
    const result = describeSvg("broken.svg", "<not-svg><path d='x'/></not-svg>");
    expect(result).toBe("SVG broken.svg | width: unknown | height: unknown");
    expect(result).not.toContain("<");
  });
});
