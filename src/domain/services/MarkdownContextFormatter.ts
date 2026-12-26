export interface MarkdownSourceFile {
  path: string;
  extension: string;
  /** Contenido elegido (completo o comprimido). GenerateContext lo sanitiza después. */
  content: string;
}

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: "ts",
  tsx: "tsx",
  mts: "ts",
  cts: "ts",
  js: "js",
  jsx: "jsx",
  mjs: "js",
  cjs: "js",
  json: "json",
  jsonc: "jsonc",
  md: "markdown",
  mdx: "mdx",
  css: "css",
  scss: "scss",
  sass: "sass",
  less: "less",
  html: "html",
  htm: "html",
  xml: "xml",
  svg: "xml",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  ini: "ini",
  conf: "ini",
  sql: "sql",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  fish: "fish",
  ps1: "powershell",
  py: "python",
  rb: "ruby",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  cs: "csharp",
  php: "php",
  swift: "swift",
  scala: "scala",
  dart: "dart",
  lua: "lua",
  r: "r",
  vue: "vue",
  svelte: "svelte",
  graphql: "graphql",
  gql: "graphql",
  proto: "protobuf",
  prisma: "prisma",
  tf: "hcl",
  ex: "elixir",
  exs: "elixir",
  erl: "erlang",
  clj: "clojure",
  hs: "haskell",
  sol: "solidity",
  groovy: "groovy",
  gradle: "groovy",
  csv: "csv",
  txt: "text",
};

/** Determina el lenguaje del bloque de código a partir de la extensión. */
export function languageForExtension(extension: string): string {
  const normalized = extension.replace(/^\./, "").toLowerCase();
  return LANGUAGE_BY_EXTENSION[normalized] ?? "text";
}

function fenceFor(content: string): string {
  const runs = content.match(/`+/g) ?? [];
  const longestRun = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longestRun + 1));
}

/**
 * Formateador Markdown puro. No conoce archivos, sanitizadores ni el estado
 * de selección: recibe exclusivamente los archivos que deben incluirse.
 */
export function formatProjectMarkdown(files: readonly MarkdownSourceFile[]): string {
  const lines: string[] = ["# Project Context", "", "## File Tree", ""];

  for (const file of files) {
    lines.push(`- ${file.path}`);
  }

  lines.push("", "## Files", "");

  for (const file of files) {
    const fence = fenceFor(file.content);
    const language = languageForExtension(file.extension);
    const body = file.content.endsWith("\n") ? file.content : `${file.content}\n`;

    lines.push(`### ${file.path}`, "", `${fence}${language}`, body + fence, "");
  }

  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}
