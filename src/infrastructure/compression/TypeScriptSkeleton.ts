/**
 * Esqueleto heurístico de TypeScript/JavaScript.
 *
 * No es un parser completo: tokeniza de forma conservadora para localizar
 * llaves que delimitan cuerpos de funciones, métodos de clase y arrow
 * functions. Si algo no se puede analizar con seguridad devuelve null y el
 * adaptador conserva el contenido original. Los tipos, interfaces, imports,
 * firmas y miembros de clase no se modifican.
 */

type TokenType =
  | "identifier"
  | "number"
  | "string"
  | "template"
  | "regex"
  | "punct";

interface Token {
  type: TokenType;
  value: string;
  start: number;
  end: number;
}

interface Replacement {
  start: number;
  end: number;
}

const BODY_PLACEHOLDER = "{ /* ... */ }";

const REGEX_PRECEDING_KEYWORDS: ReadonlySet<string> = new Set([
  "return",
  "throw",
  "case",
  "delete",
  "void",
  "typeof",
  "instanceof",
  "in",
  "of",
  "yield",
  "await",
  "else",
  "do",
  "new",
]);

const STATEMENT_START_KEYWORDS: ReadonlySet<string> = new Set([
  "const",
  "let",
  "var",
  "type",
  "interface",
  "export",
  "import",
  "function",
  "class",
  "enum",
  "namespace",
  "module",
  "declare",
  "abstract",
  "async",
]);

const TYPE_ONLY_LEADING_MODIFIERS: ReadonlySet<string> = new Set([
  "export",
  "default",
  "declare",
  "abstract",
]);

const TYPE_ONLY_KEYWORDS: ReadonlySet<string> = new Set([
  "type",
  "interface",
  "import",
  "enum",
  "namespace",
  "module",
]);

const TYPE_LITERAL_PRECEDING_TOKENS: ReadonlySet<string> = new Set([
  ":",
  "|",
  "&",
  "<",
  ",",
  "(",
  "[",
  "=>",
  "?",
]);

function isIdentifierStart(char: string): boolean {
  return /[A-Za-z_$]/.test(char);
}

function isIdentifierPart(char: string): boolean {
  return /[A-Za-z0-9_$]/.test(char);
}

function readQuoted(source: string, start: number, quote: string): number {
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "\n" || char === "\r") {
      return -1;
    }
    if (char === quote) {
      return index + 1;
    }
    index += 1;
  }
  return -1;
}

function skipLineComment(source: string, index: number): number {
  let cursor = index;
  while (cursor < source.length && source[cursor] !== "\n") {
    cursor += 1;
  }
  return cursor;
}

function readInterpolation(source: string, start: number): number {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    const char = source[index];
    if (char === "`") {
      const end = readTemplate(source, index);
      if (end === -1) {
        return -1;
      }
      index = end;
      continue;
    }
    if (char === "'" || char === '"') {
      const end = readQuoted(source, index, char);
      index = end === -1 ? index + 1 : end;
      continue;
    }
    if (char === "/" && source[index + 1] === "/") {
      index = skipLineComment(source, index + 2);
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) {
        return -1;
      }
      index = end + 2;
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
    index += 1;
  }
  return -1;
}

function readTemplate(source: string, start: number): number {
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "`") {
      return index + 1;
    }
    if (char === "$" && source[index + 1] === "{") {
      const end = readInterpolation(source, index + 2);
      if (end === -1) {
        return -1;
      }
      index = end;
      continue;
    }
    index += 1;
  }
  return -1;
}

function readRegex(source: string, start: number): number {
  let index = start + 1;
  let inCharClass = false;
  while (index < source.length) {
    const char = source[index];
    if (char === "\n" || char === "\r") {
      return -1;
    }
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "[") {
      inCharClass = true;
    } else if (char === "]") {
      inCharClass = false;
    } else if (char === "/" && !inCharClass) {
      index += 1;
      while (index < source.length && /[a-z]/i.test(source[index] ?? "")) {
        index += 1;
      }
      return index;
    }
    index += 1;
  }
  return -1;
}

function canStartRegex(previous: Token | undefined): boolean {
  if (previous === undefined) {
    return true;
  }
  if (previous.type === "identifier") {
    return REGEX_PRECEDING_KEYWORDS.has(previous.value);
  }
  if (previous.type !== "punct") {
    return false;
  }
  return ![")", "]", "}", "++", "--"].includes(previous.value);
}

function tokenize(source: string): Token[] | null {
  const tokens: Token[] = [];
  let index = 0;

  if (source.startsWith("#!")) {
    index = skipLineComment(source, 2);
  }

  while (index < source.length) {
    const char = source[index];
    if (char === undefined) {
      break;
    }

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === "/" && source[index + 1] === "/") {
      index = skipLineComment(source, index + 2);
      continue;
    }

    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) {
        return null;
      }
      index = end + 2;
      continue;
    }

    if (char === "'" || char === '"') {
      const end = readQuoted(source, index, char);
      if (end === -1) {
        // TSX puede contener apóstrofes en texto JSX: se trata como signo.
        tokens.push({ type: "punct", value: char, start: index, end: index + 1 });
        index += 1;
        continue;
      }
      tokens.push({
        type: "string",
        value: source.slice(index, end),
        start: index,
        end,
      });
      index = end;
      continue;
    }

    if (char === "`") {
      const end = readTemplate(source, index);
      if (end === -1) {
        return null;
      }
      tokens.push({
        type: "template",
        value: source.slice(index, end),
        start: index,
        end,
      });
      index = end;
      continue;
    }

    const previous = tokens[tokens.length - 1];
    if (char === "/" && canStartRegex(previous)) {
      const end = readRegex(source, index);
      if (end !== -1) {
        tokens.push({
          type: "regex",
          value: source.slice(index, end),
          start: index,
          end,
        });
        index = end;
        continue;
      }
    }

    if (isIdentifierStart(char)) {
      let end = index + 1;
      while (end < source.length && isIdentifierPart(source[end] ?? "")) {
        end += 1;
      }
      tokens.push({
        type: "identifier",
        value: source.slice(index, end),
        start: index,
        end,
      });
      index = end;
      continue;
    }

    if (/[0-9]/.test(char) || (char === "." && /[0-9]/.test(source[index + 1] ?? ""))) {
      let end = index + 1;
      while (end < source.length && /[0-9A-Za-z_.]/.test(source[end] ?? "")) {
        end += 1;
      }
      tokens.push({
        type: "number",
        value: source.slice(index, end),
        start: index,
        end,
      });
      index = end;
      continue;
    }

    if (char === "=" && source[index + 1] === ">") {
      tokens.push({ type: "punct", value: "=>", start: index, end: index + 2 });
      index += 2;
      continue;
    }

    if (char === "." && source[index + 1] === "." && source[index + 2] === ".") {
      tokens.push({ type: "punct", value: "...", start: index, end: index + 3 });
      index += 3;
      continue;
    }

    tokens.push({ type: "punct", value: char, start: index, end: index + 1 });
    index += 1;
  }

  return tokens;
}

function findMatching(
  tokens: readonly Token[],
  openIndex: number,
  openValue: string,
  closeValue: string,
): number {
  let depth = 0;
  for (let index = openIndex; index < tokens.length; index += 1) {
    const value = tokens[index]?.value;
    if (value === openValue) {
      depth += 1;
    } else if (value === closeValue) {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function skipBalancedAngles(tokens: readonly Token[], start: number): number {
  let depth = 0;
  for (let index = start; index < tokens.length; index += 1) {
    const value = tokens[index]?.value;
    if (value === "<") {
      depth += 1;
    } else if (value === ">") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    } else if (depth === 0) {
      return -1;
    }
  }
  return -1;
}

function hasLineBreak(source: string, from: number, to: number): boolean {
  return source.slice(from, to).includes("\n");
}

function canEndExpression(token: Token): boolean {
  if (token.type === "punct") {
    return [")", "]", "}", "++", "--"].includes(token.value);
  }
  return true;
}

function isTypeOnlyClause(
  tokens: readonly Token[],
  clauseStart: number,
  equalsIndex: number,
): boolean {
  let index = clauseStart;
  while (
    index < equalsIndex &&
    tokens[index]?.type === "identifier" &&
    TYPE_ONLY_LEADING_MODIFIERS.has(tokens[index]?.value ?? "")
  ) {
    index += 1;
  }
  const keyword = tokens[index];
  return keyword?.type === "identifier" && TYPE_ONLY_KEYWORDS.has(keyword.value);
}

function findFunctionBodyOpen(
  tokens: readonly Token[],
  functionIndex: number,
): number {
  let index = functionIndex + 1;
  if (tokens[index]?.value === "*") {
    index += 1;
  }
  if (tokens[index]?.type === "identifier") {
    index += 1;
  }
  if (tokens[index]?.value === "<") {
    index = skipBalancedAngles(tokens, index);
    if (index === -1) {
      return -1;
    }
  }
  if (tokens[index]?.value !== "(") {
    return -1;
  }

  const paramsClose = findMatching(tokens, index, "(", ")");
  if (paramsClose === -1) {
    return -1;
  }

  index = paramsClose + 1;
  const first = tokens[index]?.value;
  if (first === "{") {
    return index;
  }
  if (first !== ":") {
    return -1;
  }

  // Tipo de retorno: se acepta solo si no contiene literales de tipo con
  // llaves, para no confundir el cuerpo con un objeto de tipo.
  index += 1;
  let parens = 0;
  let brackets = 0;
  let angles = 0;
  for (; index < tokens.length; index += 1) {
    const value = tokens[index]?.value;
    if (value === "(") {
      parens += 1;
    } else if (value === ")") {
      if (parens === 0) {
        return -1;
      }
      parens -= 1;
    } else if (value === "[") {
      brackets += 1;
    } else if (value === "]") {
      if (brackets === 0) {
        return -1;
      }
      brackets -= 1;
    } else if (value === "<") {
      angles += 1;
    } else if (value === ">") {
      if (angles > 0) {
        angles -= 1;
      }
    } else if (value === "{") {
      if (parens === 0 && brackets === 0 && angles === 0) {
        return index;
      }
      return -1;
    } else if (value === "}" || value === ";") {
      return -1;
    }
  }
  return -1;
}

function findArrowBodyAfterAssignment(
  tokens: readonly Token[],
  equalsIndex: number,
): number {
  let index = equalsIndex + 1;
  if (tokens[index]?.value === "async") {
    index += 1;
  }
  if (tokens[index]?.value === "<") {
    index = skipBalancedAngles(tokens, index);
    if (index === -1) {
      return -1;
    }
  }

  const paramStart = tokens[index];
  if (paramStart?.value === "(") {
    const close = findMatching(tokens, index, "(", ")");
    if (close === -1) {
      return -1;
    }
    index = close + 1;
  } else if (paramStart?.type === "identifier") {
    index += 1;
  } else {
    return -1;
  }

  if (tokens[index]?.value === ":") {
    index += 1;
    while (index < tokens.length) {
      const value = tokens[index]?.value;
      if (value === "=>") {
        break;
      }
      if (value === "{" || value === "}" || value === ";") {
        return -1;
      }
      index += 1;
    }
  }

  if (tokens[index]?.value !== "=>" || tokens[index + 1]?.value !== "{") {
    return -1;
  }
  return index + 1;
}

function findClassBodyOpen(
  tokens: readonly Token[],
  classIndex: number,
): number {
  let parens = 0;
  let brackets = 0;
  let angles = 0;

  for (let index = classIndex + 1; index < tokens.length; index += 1) {
    const value = tokens[index]?.value;
    if (value === "(") {
      parens += 1;
    } else if (value === ")") {
      if (parens === 0) {
        return -1;
      }
      parens -= 1;
    } else if (value === "[") {
      brackets += 1;
    } else if (value === "]") {
      if (brackets === 0) {
        return -1;
      }
      brackets -= 1;
    } else if (value === "<") {
      angles += 1;
    } else if (value === ">") {
      if (angles > 0) {
        angles -= 1;
      }
    } else if (value === "{") {
      if (parens > 0 || brackets > 0 || angles > 0) {
        const close = findMatching(tokens, index, "{", "}");
        if (close === -1) {
          return -1;
        }
        index = close;
        continue;
      }
      return index;
    } else if (value === ";" && parens === 0 && brackets === 0) {
      return -1;
    }
  }
  return -1;
}

function isMemberStartToken(token: Token): boolean {
  if (token.type === "identifier" || token.type === "string" || token.type === "number") {
    return true;
  }
  return ["[", "*", "#"].includes(token.value);
}

function isMethodNameEnd(token: Token): boolean {
  if (token.type === "identifier" || token.type === "string" || token.type === "number") {
    return true;
  }
  return ["]", ">", "?", "!"].includes(token.value);
}

interface ParamRange {
  open: number;
  close: number;
}

function findMethodParams(header: readonly Token[]): ParamRange | null {
  let angles = 0;
  let brackets = 0;
  let index = 0;

  while (index < header.length) {
    const token = header[index];
    const value = token?.value;
    if (token === undefined) {
      break;
    }

    if (value === "[") {
      brackets += 1;
      index += 1;
      continue;
    }
    if (value === "]") {
      if (brackets === 0) {
        return null;
      }
      brackets -= 1;
      index += 1;
      continue;
    }

    if (brackets === 0) {
      if (value === "<") {
        angles += 1;
        index += 1;
        continue;
      }
      if (value === ">") {
        if (angles > 0) {
          angles -= 1;
        }
        index += 1;
        continue;
      }

      if (angles === 0) {
        if (value === ";" || value === "{" || value === "}" || value === "=") {
          return null;
        }
        if (value === "(") {
          const previous = header[index - 1];
          const previousIsName = previous !== undefined && isMethodNameEnd(previous);
          let depth = 1;
          let cursor = index + 1;
          while (cursor < header.length && depth > 0) {
            const inner = header[cursor]?.value;
            if (inner === "(") {
              depth += 1;
            } else if (inner === ")") {
              depth -= 1;
            }
            cursor += 1;
          }
          if (depth !== 0) {
            return null;
          }
          if (previousIsName) {
            return { open: index, close: cursor - 1 };
          }
          // Paréntesis que no son la lista de parámetros (por ejemplo, una
          // anotación de tipo de campo): se saltan completos.
          index = cursor;
          continue;
        }
      }
    }

    index += 1;
  }

  return null;
}

type ClassBraceKind = "method" | "arrow" | "other";

function classifyClassBrace(header: readonly Token[]): ClassBraceKind {
  if (header.length === 0) {
    return "other";
  }

  const last = header[header.length - 1];
  if (
    last?.value === "=>" &&
    header.some((token) => token.value === "=")
  ) {
    return "arrow";
  }

  const params = findMethodParams(header);
  if (params === null) {
    return "other";
  }

  const rest = header.slice(params.close + 1);
  if (rest.length === 0) {
    if (last?.value === ":") {
      return "other";
    }
    return "method";
  }

  if (rest[0]?.value !== ":") {
    return "other";
  }
  if (rest.some((token) => ["{", "}", ";", "="].includes(token.value))) {
    return "other";
  }
  if (
    last === undefined ||
    TYPE_LITERAL_PRECEDING_TOKENS.has(last.value) ||
    rest.length < 2
  ) {
    return "other";
  }

  return "method";
}

function collectClassReplacements(
  tokens: readonly Token[],
  start: number,
  end: number,
  source: string,
): Replacement[] | null {
  const replacements: Replacement[] = [];
  let memberStart = start;
  let index = start;

  while (index < end) {
    const token = tokens[index];
    if (token === undefined) {
      break;
    }

    if (index > memberStart) {
      const previous = tokens[index - 1];
      if (
        previous !== undefined &&
        hasLineBreak(source, previous.end, token.start) &&
        canEndExpression(previous) &&
        isMemberStartToken(token)
      ) {
        memberStart = index;
      }
    }

    if (token.value === ";") {
      index += 1;
      memberStart = index;
      continue;
    }

    if (token.value === "{") {
      const close = findMatching(tokens, index, "{", "}");
      if (close === -1 || close >= end) {
        return null;
      }
      const header = tokens.slice(memberStart, index);
      const kind = classifyClassBrace(header);
      if (kind === "method" || kind === "arrow") {
        replacements.push({
          start: token.start,
          end: tokens[close]?.end ?? token.end,
        });
      }
      index = close + 1;
      memberStart = index;
      continue;
    }

    index += 1;
  }

  return replacements;
}

/**
 * Devuelve el código con cuerpos reemplazados por `{ /* ... *\/ }`, o null si
 * la estructura no se pudo analizar de forma conservadora.
 */
export function buildTypeScriptSkeleton(source: string): string | null {
  const tokens = tokenize(source);
  if (tokens === null || tokens.length === 0) {
    return null;
  }

  const replacements: Replacement[] = [];
  let clauseStart = 0;
  let index = 0;

  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) {
      break;
    }

    if (index > 0) {
      const previous = tokens[index - 1];
      if (
        previous !== undefined &&
        index > clauseStart &&
        hasLineBreak(source, previous.end, token.start) &&
        canEndExpression(previous) &&
        STATEMENT_START_KEYWORDS.has(token.value)
      ) {
        clauseStart = index;
      }
    }

    const value = token.value;

    if (value === ";") {
      index += 1;
      clauseStart = index;
      continue;
    }

    if (token.type === "identifier" && value === "function") {
      const bodyOpen = findFunctionBodyOpen(tokens, index);
      if (bodyOpen !== -1) {
        const bodyClose = findMatching(tokens, bodyOpen, "{", "}");
        if (bodyClose === -1) {
          return null;
        }
        replacements.push({
          start: tokens[bodyOpen]?.start ?? token.start,
          end: tokens[bodyClose]?.end ?? token.end,
        });
        index = bodyClose + 1;
        clauseStart = index;
        continue;
      }
    }

    if (token.type === "identifier" && value === "class") {
      const bodyOpen = findClassBodyOpen(tokens, index);
      if (bodyOpen !== -1) {
        const bodyClose = findMatching(tokens, bodyOpen, "{", "}");
        if (bodyClose === -1) {
          return null;
        }
        const classReplacements = collectClassReplacements(
          tokens,
          bodyOpen + 1,
          bodyClose,
          source,
        );
        if (classReplacements === null) {
          return null;
        }
        replacements.push(...classReplacements);
        index = bodyClose + 1;
        clauseStart = index;
        continue;
      }
    }

    if (value === "=") {
      if (!isTypeOnlyClause(tokens, clauseStart, index)) {
        const bodyOpen = findArrowBodyAfterAssignment(tokens, index);
        if (bodyOpen !== -1) {
          const bodyClose = findMatching(tokens, bodyOpen, "{", "}");
          if (bodyClose === -1) {
            return null;
          }
          replacements.push({
            start: tokens[bodyOpen]?.start ?? token.start,
            end: tokens[bodyClose]?.end ?? token.end,
          });
          index = bodyClose + 1;
          clauseStart = index;
          continue;
        }
      }
      index += 1;
      continue;
    }

    if (value === "(" || value === "[" || value === "{") {
      const closeValue = value === "(" ? ")" : value === "[" ? "]" : "}";
      const close = findMatching(tokens, index, value, closeValue);
      if (close === -1) {
        return null;
      }
      index = close + 1;
      if (value === "{") {
        clauseStart = index;
      }
      continue;
    }

    index += 1;
  }

  if (replacements.length === 0) {
    return source;
  }

  let result = source;
  const ordered = [...replacements].sort((left, right) => left.start - right.start);
  for (let position = ordered.length - 1; position >= 0; position -= 1) {
    const replacement = ordered[position];
    if (replacement === undefined) {
      continue;
    }
    result =
      result.slice(0, replacement.start) +
      BODY_PLACEHOLDER +
      result.slice(replacement.end);
  }

  return result.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n").trim();
}
