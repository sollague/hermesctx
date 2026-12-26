import { describe, expect, it } from "vitest";
import {
  formatProjectMarkdown,
  languageForExtension,
} from "../../src/domain/services/MarkdownContextFormatter.js";

describe("MarkdownContextFormatter", () => {
  it("genera la estructura Markdown esperada con árbol y bloques por lenguaje", () => {
    const markdown = formatProjectMarkdown([
      {
        path: "src/index.ts",
        extension: "ts",
        content: "export const answer = 42;\n",
      },
      {
        path: "src/ui/App.tsx",
        extension: "tsx",
        content: "export const App = () => null;",
      },
    ]);

    expect(markdown).toBe(
      [
        "# Project Context",
        "",
        "## File Tree",
        "",
        "- src/index.ts",
        "- src/ui/App.tsx",
        "",
        "## Files",
        "",
        "### src/index.ts",
        "",
        "```ts",
        "export const answer = 42;",
        "```",
        "",
        "### src/ui/App.tsx",
        "",
        "```tsx",
        "export const App = () => null;",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("determina el lenguaje a partir de la extensión", () => {
    expect(languageForExtension("ts")).toBe("ts");
    expect(languageForExtension("TSX")).toBe("tsx");
    expect(languageForExtension(".py")).toBe("python");
    expect(languageForExtension("sql")).toBe("sql");
    expect(languageForExtension("yml")).toBe("yaml");
    expect(languageForExtension("unknown-ext")).toBe("text");
    expect(languageForExtension("")).toBe("text");
  });

  it("usa un fence más largo si el contenido incluye triples backticks", () => {
    const markdown = formatProjectMarkdown([
      {
        path: "docs/snippet.md",
        extension: "md",
        content: "```ts\nconst x = 1;\n```\n",
      },
    ]);

    expect(markdown).toContain("````markdown\n```ts\nconst x = 1;\n```\n````");
  });

  it("incluye exclusivamente los archivos recibidos", () => {
    const markdown = formatProjectMarkdown([
      { path: "selected.ts", extension: "ts", content: "selected" },
    ]);

    expect(markdown).toContain("- selected.ts");
    expect(markdown).toContain("### selected.ts");
    expect(markdown).not.toContain("excluded.ts");
  });
});
