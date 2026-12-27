# Historial de cambios de hermesctx

- **Última actualización:** 2026-12-27
- **Directorio:** raíz del repositorio local de `hermesctx`
- **Estado:** implementación funcional completa (incluye filtro de archivos por nombre/ruta, guardado del contexto en `hermesctx-context.md` y paquete npm/CI), typecheck limpio y 153 pruebas en verde. Repositorio Git **público** en GitHub como `sollague/hermesctx`, con ramas `main` y `develop`, tags/releases `v0.1.0` y `v0.2.0`, licencia MIT y logo vectorial. PR #1 fusionado en `main` (`19159d8`); commit de versión `c0b3c02`; CI en verde con Node 20/22/24. Rama activa: `main`. Versión **`0.2.0` publicada en npm** (`latest: 0.2.0`), autor `Sollague <asollague@gmail.com>` y release `v0.2.0` en GitHub.
- **Origen:** el directorio estaba vacío; todos los archivos del proyecto fueron creados desde cero.

Este documento registra todo lo implementado y verificado hasta ahora para que otro agente o desarrollador pueda continuar sin reconstruir el contexto.

## 1. Resumen funcional

`hermesctx` es una aplicación local CLI/TUI en Node.js, TypeScript ESM y React/Ink que:

1. Escanea en modo solo lectura el proyecto ubicado en `process.cwd()`.
2. Bloquea archivos sensibles antes de leerlos, independientemente de `.gitignore`.
3. Aplica `.gitignore`, exclusiones predeterminadas, filtros de binarios y límite de tamaño.
4. Permite filtrar en tiempo real la lista de archivos por nombre o ruta relativa, sin distinguir mayúsculas, conservando la selección de los archivos ocultos.
5. Permite ciclar cada archivo entre `none → full → compressed → none`.
6. Exige confirmación explícita para archivos `.sql` sospechosos de contener un volcado de datos.
7. Muestra una vista previa siempre sanitizada según el modo seleccionado.
8. Genera un documento Markdown con estructura fija (`# Project Context`, `## File Tree`, `## Files`).
9. Sanitiza el documento completo antes de calcular el resumen, copiarlo o guardarlo.
10. Copia al portapapeles local únicamente el Markdown sanitizado mediante el caso de uso `CopyContext`.
11. Guarda ese mismo Markdown sanitizado en `hermesctx-context.md` (raíz del proyecto) mediante `SaveContext` y `SecureContextWriter`, solo con la acción explícita `Ctrl+S` y con confirmación si el archivo ya existe; el archivo generado queda excluido del escaneo.
12. No usa red, telemetría, APIs externas ni ejecución de scripts del proyecto. La única escritura dentro del proyecto es `hermesctx-context.md` bajo `Ctrl+S`; el resto del flujo es de solo lectura.

## 2. Configuración del proyecto creada

### `package.json`

- Paquete `hermesctx` `0.2.0`, sin `"private"`, `"type": "module"`.
- `engines.node >= 20`.
- `bin`: `hermesctx` → `dist/index.js` (el JavaScript compilado conserva el shebang `#!/usr/bin/env node`).
- `files`: `dist`, `docs/assets/hermesctx-logo.svg` y `SECURITY.md`; npm añade `package.json`, `README.md` y `LICENSE`. El tarball no incluye `src/`, `tests/`, `.agents/` ni `node_modules`.
- Scripts:
  - `dev`: `tsx src/index.tsx`
  - `build`: limpia `dist/`, ejecuta `tsc -p tsconfig.build.json` y marca `dist/index.js` como ejecutable (`0755`).
  - `start`: `node dist/index.js`
  - `typecheck`: `tsc --noEmit`
  - `test`: `vitest run`
  - `test:watch`: `vitest`
  - `prepack`: `npm run build`
  - `prepublishOnly`: `npm run typecheck && npm test`
- Dependencias:
  - `clipboardy ^5.3.2`
  - `fast-glob ^3.3.3`
  - `ignore ^7.0.18`
  - `ink ^6.8.0`
  - `react ^19.3.1`
- Dependencias de desarrollo:
  - `@types/node ^26.6.12`
  - `@types/react ^19.3.4`
  - `tsx ^4.23.16`
  - `typescript ^5.9.3`
  - `vitest ^4.1.12`

### `package-lock.json`

Generado con `npm install`; fija el árbol de dependencias instalado. Sincronizado tras el cambio de `bin` a `dist/index.js`. `node_modules` está excluido de Git y del tarball.

### `tsconfig.json`

- `target: ES2022`
- `module: NodeNext`, `moduleResolution: NodeNext`
- `jsx: react-jsx`
- `strict: true`
- `noUncheckedIndexedAccess: true`
- `esModuleInterop: true`, `skipLibCheck: true`, `noEmit: true`
- Incluye `src`, `tests` y `vitest.config.ts`.
- Todos los imports relativos del código usan extensión `.js`.

### `tsconfig.build.json`

- Extiende `tsconfig.json`.
- `noEmit: false`, `rootDir: src`, `outDir: dist`, `declaration: false`, `sourceMap: false`.
- Incluye solo `src`; compila a JavaScript ESM en `dist/`.
- `src/index.tsx` empieza con `#!/usr/bin/env node` y `dist/index.js` conserva ese shebang.

### `vitest.config.ts`

- Entorno `node`.
- Patrón de pruebas: `tests/**/*.test.ts`.
- `restoreMocks: true`.

### `.gitignore`

Contenido actual:

```gitignore
node_modules/
dist/
coverage/
*.log
.DS_Store

# Secretos locales
.env
.env.*
!.env.example

# Contexto local generado por hermesctx
hermesctx-context.md
```

Las pruebas, el código y la demo no escriben archivos `.env` dentro del repositorio. `hermesctx-context.md` ya no se rastrea en Git.

### `README.md`

Documentación en español con:

- Logo vectorial centrado al inicio y badges de licencia, CI, Node.js, TypeScript y pruebas.
- Requisitos e instalación global desde npm (`npm install --global hermesctx`) y uso desde el repositorio.
- Uso del comando `hermesctx` desde la raíz de otra aplicación.
- Compilación con `npm run build`, ejecución con `npm start`, `npm pack --dry-run` y `prepack`/`prepublishOnly`.
- Paneles, atajos y mensajes.
- Filtro de archivos y guardado en `hermesctx-context.md` (confirmación de sobrescritura, destino seguro, exclusión del escaneo).
- Ciclo de selección y confirmación SQL.
- Formato Markdown generado.
- Arquitectura y reglas de dependencia; mención a `tsconfig.build.json` y `dist/index.js`.
- Modelo de seguridad: escritura acotada al archivo de contexto generado y portapapeles.
- Limitaciones honestas: sanitización por patrones, heurística SQL textual, compresor heurístico, estimación de tokens, solo `.gitignore` raíz, ventana TOCTOU residual, dependencia del portapapeles del sistema, archivo guardado desactualizable/no atómico, posible actualización de `atime` y compatibilidad de plataformas no verificada fuera de Linux.
- Soporte, política de seguridad y licencia.

### `SECURITY.md`

- Canal de reporte privado: aviso de seguridad de GitHub o `asollague@gmail.com`, sin issues públicos ni secretos reales.
- Alcance de vulnerabilidades y limitaciones conocidas fuera de alcance.
- Sin SLA ni recompensas.

### `.github/workflows/ci.yml`

- Se ejecuta en `push` y `pull_request` hacia `main` y `develop`.
- Matriz Node `20`, `22` y `24` en `ubuntu-latest`.
- Pasos: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm pack --dry-run` y prueba de instalación global del tarball en un prefijo temporal, comprobando el bin `hermesctx` ejecutable y el shebang de `dist/index.js`.

## 3. Arquitectura implementada

Composición manual en `src/index.tsx`; sin contenedor de inyección de dependencias. Dirección de dependencias:

```text
presentation → application → domain
infrastructure → application (puertos) + domain
src/index.tsx → composition root (conoce todas las capas)
```

### 3.1 Dominio puro (`src/domain`)

Sin dependencias externas ni acceso a archivos.

- **`entities/FileEntry.ts`**
  - Campos: `path`, `extension`, `content`, `rawTokens`, `mode`, `warning?`, `compressed?`, `compressedTokens?`, `sqlConfirmed?`.
  - `content` contiene el texto crudo en memoria y nunca debe mostrarse ni copiarse sin sanitizar.

- **`entities/ProjectContext.ts`**
  - `ContextStats`: `totalFiles`, `selectedFiles`, `fullFiles`, `compressedFiles`, `originalTokens`, `outputTokens`, `savedTokens`, `savingsPercent`, `markdownTokens`, `redactedCount`.
  - `ProjectContext`: `markdown` y `stats`.
  - `createEmptyContextStats(totalFiles = 0)`.

- **`value-objects/IncludeMode.ts`**
  - Tipo `IncludeMode = "none" | "full" | "compressed"`.
  - `nextIncludeMode`: `none → full → compressed → none`.
  - `isIncluded`: distinto de `none`.

- **`value-objects/TokenEstimate.ts`**
  - `estimateTokens(content) = Math.ceil(content.length / 4)`.

- **`value-objects/SanitizationResult.ts`**
  - `sanitizedText` y `redactedCount` (coincidencias, no archivos).

- **`policies/SecurityPolicy.ts`**
  - Lista negra obligatoria:
    - `.env`, `.env.*` (solo excepción exacta `.env.example`).
    - `*.pem`, `*.key`, `*.p12`, `*.pfx`.
    - `id_rsa`, `id_ed25519`.
    - `credentials.json`, `serviceAccount*.json`.
    - `.npmrc`, `.pypirc`, `kubeconfig`.
    - `*.sql.gz`, `*.dump`, `*.bak`, `*.sqlite`, `*.sqlite3`, `*.db`, `*.log`.
  - Normaliza mayúsculas/minúsculas, `\` y `/`, `./`, barras repetidas y barra final.
  - `isSensitiveFile(relativePath)` bloquea también descendientes de directorios cuyo nombre coincide con un patrón sensible.
  - La comprobación de directorios padre se hace antes de la excepción `.env.example`, de modo que `credentials.json/.env.example` queda bloqueado.
  - `isAllowedEnvExample(relativePath)` solo devuelve `true` para el nombre exacto permitido y fuera de padres sensibles.
  - Exporta `defaultSecurityPolicy`.

- **`policies/SqlDataHeuristic.ts`**
  - Solo para rutas terminadas en `.sql` (sin distinguir mayúsculas).
  - Cuenta `/\bINSERT\s+INTO\b/gi`; devuelve `"sql-data"` si hay 2 o más apariciones.
  - Limitación documentada: es textual, no un parser SQL.

- **`services/MarkdownContextFormatter.ts`**
  - `formatProjectMarkdown(files)` genera `# Project Context`, `## File Tree`, lista `- ruta` y `## Files` con `### ruta` y bloque cercado.
  - `languageForExtension(extension)` mapea extensiones habituales a lenguaje; desconocidas a `text`.
  - El fence usa más backticks si el contenido ya contiene secuencias de backticks.
  - Solo formatea los archivos recibidos; no filtra selección.

### 3.2 Aplicación (`src/application`)

- **Puertos**
  - `ports/FileScanner.ts`: `scan(rootDir): Promise<FileEntry[]>`.
  - `ports/Clipboard.ts`: `writeText(text): Promise<void>`.
  - `ports/ContextFileWriter.ts`: `CONTEXT_FILE_NAME = "hermesctx-context.md"`; `write(rootDir, content, { overwrite? }): Promise<void>`. El nombre es fijo, no se acepta una ruta arbitraria.
  - `ports/ContentCompressor.ts`: `compress({ path, extension, content })`.
  - `ports/ContentSanitizer.ts`: `sanitize(text): SanitizationResult`.

- **Errores (`errors/ContextErrors.ts`)**
  - `NoFilesSelectedError` → `"No hay archivos seleccionados."`
  - `UnconfirmedSqlFileError` con `path`.
  - `UnknownSelectionPathError` con `path`.
  - `ClipboardUnavailableError` → `"No se pudo acceder al portapapeles."`
  - `ContextFileExistsError` con `fileName`.
  - `UnsafeContextDestinationError` con `fileName`.
  - `ContextFileWriteError` para fallos de escritura/raíz inválida.

- **`use-cases/ScanProject.ts`**
  - Delega en `FileScanner.scan(rootDir)`.

- **`use-cases/SelectFiles.ts`**
  - `cycle(entries, path)` devuelve `{ status: "updated", entries, path, mode }` o `{ status: "confirmation-required", entries, path }`.
  - No muta las entradas originales.
  - Si el siguiente modo incluye un archivo `sql-data` sin `sqlConfirmed === true`, devuelve confirmación pendiente sin cambiar el modo.
  - `confirmSqlInclusion(entries, path)` incluye el SQL pendiente en modo `full` con `sqlConfirmed: true`.
  - Al volver a `none`, un SQL sospechoso pierde la confirmación (`sqlConfirmed: false`) y vuelve a pedirla si se intenta incluir otra vez.
  - Lanza `UnknownSelectionPathError` para rutas ausentes.

- **`use-cases/PreviewFile.ts`**
  - `FilePreview`: `path`, `mode`, `language`, `content`, `tokens`, `redactedCount`, `warning?`.
  - En modo `none` devuelve un mensaje informativo sanitizado, sin contenido del archivo.
  - En `full` usa `entry.content`; en `compressed` usa `entry.compressed` o comprime bajo demanda.
  - Siempre pasa el contenido elegido por `ContentSanitizer`.

- **`use-cases/GenerateContext.ts`**
  - Filtra archivos con modo distinto de `none`; si no hay ninguno lanza `NoFilesSelectedError`.
  - Si algún seleccionado tiene `warning === "sql-data"` y no `sqlConfirmed === true`, lanza `UnconfirmedSqlFileError` antes de generar.
  - Para cada seleccionado:
    - `full`: usa contenido crudo y `rawTokens`.
    - `compressed`: usa `entry.compressed` o comprime; calcula tokens del comprimido.
  - `originalTokens` suma `rawTokens` de todos los seleccionados; `outputTokens` suma el contenido realmente elegido.
  - Genera Markdown con `formatProjectMarkdown` y luego sanitiza el documento completo una sola vez.
  - Calcula `savedTokens = originalTokens - outputTokens` y `savingsPercent` redondeado a 1 decimal (puede ser negativo).
  - `markdownTokens` es la estimación del Markdown sanitizado.
  - `redactedCount` es el del documento sanitizado final.

- **`use-cases/CopyContext.ts`**
  - Único caso de uso que llama a `Clipboard.writeText`.
  - Primero ejecuta `GenerateContext`; si falla, no escribe nada.
  - Entrega exclusivamente `context.markdown`.
  - Convierte cualquier fallo del portapapeles en `ClipboardUnavailableError`.

- **`use-cases/SaveContext.ts`**
  - Único caso de uso que escribe en el proyecto.
  - Recibe `rootDir`, `entries` y `{ overwrite?: boolean }`.
  - Primero ejecuta `GenerateContext`; si falla (sin selección o SQL sin confirmar), no toca el sistema de archivos.
  - Delega en `ContextFileWriter.write(rootDir, context.markdown, { overwrite })`, siempre con el Markdown sanitizado.
  - Propaga `ContextFileExistsError` y `UnsafeContextDestinationError`; envuelve errores desconocidos en `ContextFileWriteError`.
  - Devuelve el `ProjectContext` generado.

### 3.3 Infraestructura (`src/infrastructure`)

- **`security/SecretSanitizer.ts`**
  - Implementa `ContentSanitizer`.
  - Exporta `RedactionRule` y `DEFAULT_REDACTION_RULES`, ampliables por constructor.
  - Fuerza flag global en cada invocación creando una `RegExp` nueva sin compartir `lastIndex`.
  - Orden y reemplazos:
    1. Conexiones `postgres://`, `postgresql://`, `mysql://`, `mongodb://`, `mongodb+srv://`: conserva esquema, usuario, host, puerto, base y parámetros; reemplaza la contraseña por `[REDACTED_PASSWORD]`.
    2. Bloque PEM privado completo (`-----BEGIN ... PRIVATE KEY-----` a `-----END ... PRIVATE KEY-----`) → `[REDACTED_PRIVATE_KEY]`.
    3. Cabecera PEM privada truncada/sin cierre → `[REDACTED_PRIVATE_KEY]` desde la cabecera hasta el final.
    4. AWS `AKIA[0-9A-Z]{16}` → `[REDACTED_AWS_KEY]`.
    5. API keys `sk-[a-zA-Z0-9_-]{20,}` → `[REDACTED_API_KEY]`.
    6. GitHub `ghp_[a-zA-Z0-9]{36,}` → `[REDACTED_GITHUB_TOKEN]`.
  - Las reglas de conexión van antes que los tokens genéricos para redactar y contar la contraseña de la URI una sola vez.

- **`compression/TypeScriptSkeleton.ts`**
  - Tokenizador heurístico conservador para TS/JS/TSX/JSX.
  - Reemplaza cuerpos `{ ... }` de funciones, métodos de clase y arrow functions con bloque por `{ /* ... */ }`.
  - Conserva imports, interfaces, alias de tipo, firmas, propiedades y sobrecargas.
  - Devuelve `null` ante estructuras no reconocidas para que el adaptador conserve el original.
  - No es un parser completo; tiene limitaciones con sintaxis compleja, decoradores, JSX atípico y expresiones fuera de declaraciones.

- **`compression/BasicCompressor.ts`**
  - Extensiones de script: `ts`, `tsx`, `mts`, `cts`, `js`, `jsx`, `mjs`, `cjs`.
  - TS/JS: `buildTypeScriptSkeleton(content) ?? content`.
  - SVG: `describeSvg` devuelve `SVG <nombre> | width: ... | height: ... [| viewBox: ...]`; usa dimensiones del `viewBox` si faltan `width`/`height` y omite elementos gráficos pesados.
  - Resto de extensiones: devuelve el contenido sin cambios.
  - Exporta `describeSvg`.

- **`filesystem/SecureFileReader.ts`**
  - `SecureFileReader.create(rootDir)` valida y canonicaliza la raíz con `realpath` + `lstat`, exigiendo directorio.
  - `resolveWithinRoot` rechaza rutas vacías, NUL, `\`, absolutas POSIX/Windows, componentes vacíos, `.` y `..`, y comprueba contención canónica.
  - `inspectComponents` hace `lstat` componente a componente, rechaza symlinks en cualquier posición, exige directorios intermedios y archivo regular final.
  - `openValidated`:
    - Resuelve `realpath` y verifica contención.
    - Abre con `O_RDONLY | O_NOFOLLOW` (cuando la constante existe).
    - Convierte `ELOOP` en `UnsafeFileAccessError`.
    - Compara `dev`/`ino` del descriptor con la inspección previa.
    - Revalida componentes y `realpath` después de abrir.
    - Falla de forma cerrada ante cualquier discrepancia.
  - `readUtf8(relativePath, maxBytes)`:
    - Comprueba tamaño con `fstat` antes de cargar en memoria.
    - Lee como máximo `size + 1` bytes para detectar crecimiento.
    - Detecta reducción o crecimiento comparando bytes leídos con el tamaño esperado.
    - Lanza `FileTooLargeError` o `FileChangedDuringReadError`.
  - `readPrefix(relativePath, maxBytes)` lee solo el prefijo necesario.
  - `tryReadUtf8` devuelve `null` únicamente ante `ENOENT`; otros errores se propagan.
  - `contains(absolutePath)` comprueba contención canónica sin confundir prefijos de nombres.

- **`filesystem/SecureContextWriter.ts`**
  - Implementa `ContextFileWriter`.
  - Valida y canonicaliza la raíz reutilizando `SecureFileReader.create`; resuelve solo `path.resolve(rootPath, CONTEXT_FILE_NAME)` y comprueba contención.
  - Inspecciona el destino con `lstat`:
    - symlink → `UnsafeContextDestinationError` (incluso con `overwrite`).
    - directorio u otro tipo no regular → `UnsafeContextDestinationError`.
    - archivo regular existente sin `overwrite` → `ContextFileExistsError`.
  - Abre con `O_NOFOLLOW`; para archivo nuevo usa `O_CREAT | O_EXCL` (modo `0600`); para existente abre sin truncar primero.
  - Verifica `fstat` (archivo regular), revalida `lstat` del camino y compara `dev`/`ino`; solo después trunca (si existía) y escribe el contenido UTF-8.
  - Traduce errores de `open`/escritura/raíz inválida a `ContextFileWriteError`; `EEXIST` a `ContextFileExistsError`; `ELOOP` a destino no seguro.
  - No usa archivos temporales ni rutas arbitrarias: la única ruta escrita es `hermesctx-context.md`.

- **`filesystem/FastGlobScanner.ts`**
  - `DEFAULT_MAX_FILE_SIZE_BYTES = 512 * 1024`, `MAX_GITIGNORE_BYTES = 1024 * 1024`, `BINARY_SNIFF_BYTES = 512`.
  - `BINARY_EXTENSIONS` como `ReadonlySet<string>` en O(1): imágenes, vídeo, audio, fuentes, comprimidos, ejecutables, documentos, etc. (no incluye `svg`).
  - `DEFAULT_EXCLUSION_PATTERNS`: `node_modules`, `.git`, `dist`, `build`, `coverage`, lockfiles habituales y patrón de llaves con las extensiones binarias para `fast-glob`.
  - `extensionOf(relativePath)` en minúsculas sin punto; cadena vacía si no hay extensión.
  - Flujo de `scan(rootDir)`:
    1. Crea `SecureFileReader` para la raíz.
    2. Lee `.gitignore` raíz de forma segura (si existe y no está vacío) y lo carga en `ignore`.
    3. Ejecuta `fast-glob` con `dot: true`, `onlyFiles: true`, `followSymbolicLinks: false`, `braceExpansion: true`, `suppressErrors: true` e `ignore` predeterminado.
    4. Ordena candidatos lexicográficamente.
    5. Por archivo, aísla errores e intenta procesarlo:
       - Descarta `hermesctx-context.md` en la raíz (exclusión obligatoria aunque no esté en `.gitignore`).
       - `SecurityPolicy` primero.
       - `.gitignore` después.
       - Descarte O(1) por `BINARY_EXTENSIONS`.
       - Sin extensión: `readPrefix` de 512 bytes y descarte si contiene NUL; descarte si supera el límite.
       - Lectura completa segura con `readUtf8` y límite.
       - `detectSqlDataWarning`.
    6. Devuelve `FileEntry` con modo inicial `none`, `rawTokens`, `extension` y `warning` opcional.
  - Limitación: solo lee el `.gitignore` de la raíz; no `.gitignore` anidados, `.git/info/exclude` ni exclusiones globales.
  - Una fallo de raíz o de `.gitignore` falla de forma cerrada; un error de archivo individual se omite.

- **`clipboard/ClipboardyAdapter.ts`**
  - Implementa `Clipboard`.
  - `writeText(text)` delega en `clipboardy.write(text)`.
  - No sanitiza ni conoce el dominio; la sanitización ya ocurrió en `GenerateContext`.

### 3.4 Presentación (`src/presentation/tui`)

- **`App.tsx`**
  - Recibe por props `rootDir`, `scanProject`, `selectFiles`, `previewFile`, `generateContext`, `copyContext`, `saveContext`.
  - Escanea al montar; `loading` y `scanError` controlan estados de carga/error.
  - Estado de presentación: `entries`, `loading`, `scanError`, `focus`, `filterQuery`, `pendingSqlPath`, `pendingOverwrite`, `message`, `previewScroll`, `copying`, `saving`.
  - Lista visible derivada con `useMemo`: `filteredEntries = filterFilesByQuery(entries, filterQuery)`. El cursor y la vista previa operan sobre esa lista; las estadísticas, la copia y el guardado siguen usando `entries` completas para conservar los archivos seleccionados ocultos por el filtro.
  - Vista previa y estadísticas se derivan con `useMemo` desde el estado actual:
    - `preview = previewFile.execute(currentEntry)` con `currentEntry = filteredEntries[selectedFileIndex]`.
    - `stats = generateContext.execute(entries).stats` (o estadísticas vacías si no hay selección/error esperado).
    - `selectedFileCount` se calcula directamente desde `entries` con `isIncluded`.
  - Atajos:
    - `Ctrl+C`: salir siempre. `q`: salir salvo cuando el foco está en Archivos y el filtro tiene texto (en ese caso se añade al filtro).
    - `Tab`: alternar foco Archivos/Vista previa.
    - `↑`/`↓`: mover cursor en Archivos (lista filtrada) o desplazar una línea en Vista previa. Se eliminaron `j` y `k` como navegación; ahora se escriben en el filtro.
    - `Espacio`: ciclar modo del archivo visible bajo el cursor.
    - Escribir en Archivos: añade caracteres al filtro; `Backspace` borra el último; `Esc` limpia el filtro (o cancela una confirmación SQL/sobrescritura pendiente).
    - `y`: copiar cuando el foco está en Vista previa o el filtro está vacío; con filtro no vacío y foco en Archivos se añade al filtro (para copiar: `Tab` y luego `y`).
    - `Ctrl+S`: guardar el contexto en `hermesctx-context.md` con cualquier foco y aunque el filtro tenga texto. Si no hay selección muestra `No hay archivos seleccionados.`.
    - Con confirmación SQL pendiente: `Enter` confirma, `Esc` cancela, `y` mantiene el bloqueo; `Ctrl+S` y el resto de teclas se ignoran salvo salida.
    - Con confirmación de sobrescritura pendiente (`pendingOverwrite`): `Enter` ejecuta el guardado con `overwrite: true`, `Esc` cancela sin tocar el archivo, `q` sale; el resto de teclas se ignoran para que no interfieran con la confirmación SQL ni con la selección.
  - Manejo de errores de copia:
    - `ClipboardUnavailableError` → `"No se pudo acceder al portapapeles."`
    - `UnconfirmedSqlFileError` → aviso de confirmación SQL.
    - `NoFilesSelectedError` → `"No hay archivos seleccionados."`
    - Otro → `"No se pudo generar el contexto."`
  - Manejo de errores de guardado:
    - `ContextFileExistsError` → abre confirmación de sobrescritura (`pendingOverwrite`) y muestra `Confirmación requerida: hermesctx-context.md ya existe. Enter sobrescribe · Esc cancela.`
    - `UnsafeContextDestinationError` → `"No se pudo guardar: hermesctx-context.md no es un archivo regular seguro."`
    - `ContextFileWriteError` u otro → `"No se pudo guardar el contexto en hermesctx-context.md."`
    - Éxito → `"Contexto guardado en hermesctx-context.md."`
    - Si `GenerateContext` falla por SQL sin confirmar o sin selección, no se escribe nada y se muestra el aviso correspondiente.
  - Mensaje de éxito de copia dinámico: `Copiado correctamente.`, `Copiado (1 secreto ocultado).` o `Copiado (N secretos ocultados).`
  - Los mensajes se limpian automáticamente a los 4 segundos.
  - Layout ajustado a filas/columnas de la terminal con `useTerminalSize`; una fila menos que la terminal para evitar scroll por el newline final de Ink. Con la fila de filtro añadida, `visibleFileRows = mainHeight - 4`.

- **`FileTreePanel.tsx`**
  - Lista archivos con rango visible, cursor y foco sobre la lista ya filtrada.
  - Muestra una fila `Filtro` con la consulta actual, cursor `▌` cuando el panel tiene foco y el texto de ayuda `escribe para filtrar` cuando está vacío.
  - Estados: `[ ]`, `[x]`, `[~]`, y `[!]` en amarillo para `warning === "sql-data"`. Si no hay coincidencias, muestra `Sin coincidencias.`.

- **`PreviewPanel.tsx`**
  - Muestra exclusivamente `FilePreview.content`, ya sanitizado.
  - Cabecera con modo, ruta, lenguaje, tokens y secretos ocultados en la vista.
  - Aviso amarillo para SQL sospechoso.
  - Scroll por líneas y estados de carga/error.

- **`StatusBar.tsx`**
  - Resumen con totales, seleccionados, completos, comprimidos, tokens originales → salida, ahorro porcentual, secretos ocultados, foco, actividad y atajos disponibles.
  - Atajos dinámicos según foco y filtro: `↑/↓` en lugar de `j/k`, indicación `Escribe para filtrar` en Archivos vacío, `Ctrl+S guardar`, y `Esc limpiar` + `Ctrl+S guardar` + `Ctrl+C salir` cuando hay filtro activo.
  - Acepta `pendingConfirmation: "sql" | "overwrite" | null` y `saving`; muestra la actividad correspondiente a cada confirmación o guardado en curso.
  - Prioriza la línea de confirmación SQL/sobrescritura pendiente; oculta `y copiar` cuando no se puede copiar.
  - Exporta `STATUS_BAR_HEIGHT = 7`.

- **`fileFilter.ts`**
  - `matchesFileQuery(path, query)`: coincidencia parcial sin distinguir mayúsculas contra la ruta relativa y el nombre; recorta espacios de la consulta.
  - `filterFilesByQuery(files, query)`: devuelve una lista nueva filtrada sin mutar la original; con consulta vacía o solo espacios devuelve todos los elementos.

- **`hooks/useFileNavigation.ts`**
  - Mantiene el índice del cursor dentro de `[0, count - 1]`.
  - Expone `selectedIndex`, `move(delta)` y `reset()`; `App` llama a `reset()` al cambiar el filtro para volver al primer resultado.

- **`hooks/useTerminalSize.ts`**
  - Lee `stdout.columns`/`stdout.rows` con valores por defecto 80×24 y escucha el evento `resize`.

- **`text.ts`**
  - Mensajes `UI_MESSAGES` (incluye `saveConfirmation`, `saveSuccess`, `saveError`, `unsafeSaveDestination`), `copySuccessMessage`, `redactedLabel`, `formatInteger`, `formatSavings`, `splitContentLines`.
  - Símbolos/etiquetas/colores de modo: `modeSymbol`, `modeLabel`, `modeColor`.

- **`types.ts`**
  - `PanelFocus`, `PendingConfirmation = "sql" | "overwrite"`, `MessageTone`, `StatusMessage`, `FileRow`.

### 3.5 Composition root (`src/index.tsx`)

- Importa explícitamente `React`.
- Instancia:
  - `FastGlobScanner`, `SecureContextWriter`, `BasicCompressor`, `SecretSanitizer`, `ClipboardyAdapter`.
  - `ScanProject`, `SelectFiles`, `PreviewFile`, `GenerateContext`, `CopyContext`, `SaveContext`.
- Renderiza `<App rootDir={process.cwd()} ... />` con `exitOnCtrlC: false`; la salida por `Ctrl+C` la gestiona `useInput`.

## 4. Pruebas creadas (`tests/`)

Helper **`tests/helpers/projectFixture.ts`**:

- `createTempRoot` / `removeTempRoot` con `mkdtemp` en el directorio temporal del sistema.
- `writeProjectFile` y `createSymlink`.
- `snapshotDirectory`: huella recursiva con tipo, tamaño, `mtimeMs`, SHA-256 del contenido y destino de symlinks; no incluye `atime`.

Archivos de prueba (14, 153 tests al último typecheck):

1. **`tests/domain/SecurityPolicy.test.ts`**
   - Bloqueo de todos los patrones sensibles, normalización de mayúsculas y rutas Windows.
   - Excepción exacta `.env.example` en raíz y subdirectorios.
   - Bloqueo de descendientes de directorios sensibles, incluso `.env.example`.
2. **`tests/domain/MarkdownContextFormatter.test.ts`**
   - Estructura Markdown exacta, árbol, fences por lenguaje, fence más largo con backticks y exclusión de no seleccionados.
3. **`tests/infrastructure/SecretSanitizer.test.ts`**
   - AWS, API key, GitHub, PEM completos y truncados, URIs PostgreSQL/MySQL/MongoDB, conteo de coincidencias, conservación de resto de URI, contraseña con otro token dentro y reglas personalizadas.
4. **`tests/infrastructure/BasicCompressor.test.ts`**
   - Esqueleto TS/JS: imports, interfaces, tipos, funciones, arrow functions, clases, métodos, getters, sobrecargas, alias de tipo, TSX, código incompleto y extensiones no soportadas.
   - SVG: dimensiones, `viewBox`, atributos con comillas simples/dobles, fallback y ausencia de markup pesado.
5. **`tests/infrastructure/FastGlobScanner.test.ts`**
   - Integración con `.gitignore`, lista negra innegociable, exclusiones predeterminadas, binarios, sniff de NUL, límite de 512 KB, heurística SQL, extensiones y raíz inválida.
   - Verificación de instantánea del proyecto antes/después y de que el exterior de symlinks no se toca.
6. **`tests/infrastructure/SecureFileReader.test.ts`**
   - Lectura regular, límite de tamaño, rutas de escape/absolutas/no canónicas, NUL, symlinks finales/intermedios/internos, `.gitignore` ausente vs symlink, raíz inválida y ENOENT.
7. **`tests/application/Workflow.test.ts`**
   - `GenerateContext`: solo seleccionados, estadísticas, sanitización del documento, compresión, SQL sin confirmar, sin selección.
   - `SelectFiles`: ciclo sin mutación, confirmación SQL, revocación al excluir, rutas desconocidas.
   - `PreviewFile`: sanitización por modo, modo excluido sin contenido crudo, compresión + sanitización.
   - `CopyContext`: entrega exactamente el Markdown sanitizado, no escribe si falla la generación o falta confirmación SQL, traduce error de portapapeles.
8. **`tests/application/EndToEnd.test.ts`**
   - Proyecto temporal con archivos reales y adaptadores reales (`FastGlobScanner`, `BasicCompressor`, `SecretSanitizer`), portapapeles simulado en memoria.
   - Escaneo, selección, compresión, confirmación SQL, vista previa, copia, estadísticas (`redactedCount: 2`, `savedTokens > 0`), mensaje `Copiado (2 secretos ocultados).` y proyecto intacto antes/después.
9. **`tests/presentation/Text.test.ts`**
   - Mensajes exactos requeridos (incluidos guardado y error de destino no seguro), mensaje de éxito de copia con 0/1/2/12 secretos, formato de ahorro y símbolos/etiquetas.
10. **`tests/architecture/Architecture.test.ts`**
    - Usa el compilador de TypeScript para extraer imports y conservar el fuente.
    - Verifica imports relativos terminados en `.js`.
    - Verifica dirección de dependencias entre capas.
    - Verifica dependencias externas permitidas por capa y pureza del dominio/aplicación.
    - Prohíbe módulos de red y `child_process` en `src`.
    - Verifica que solo `ClipboardyAdapter.ts` importa `clipboardy`.
    - Verifica que las operaciones de escritura (`writeFile`, `truncate`, `O_WRONLY`, `O_CREAT`, etc.) solo aparecen en `infrastructure/filesystem/SecureContextWriter.ts`.
    - Verifica que `ContextFileWriter` solo lo importan el caso de uso `SaveContext`, el adaptador `SecureContextWriter` y `FastGlobScanner` (para la exclusión), no `CopyContext`.
11. **`tests/presentation/FileFilter.test.ts`**
    - Consulta vacía o solo espacios devuelve todos los archivos.
    - Coincidencia parcial por nombre sin distinguir mayúsculas.
    - Coincidencia por ruta relativa (`src/`, `src/lib/`).
    - Recorte de espacios, lista vacía sin coincidencias, no mutación y preservación del orden.
12. **`tests/infrastructure/SecureContextWriter.test.ts`**
    - Escritura exacta en `hermesctx-context.md` de la raíz.
    - Rechazo sin `overwrite` conservando contenido; sobrescritura con `overwrite: true`.
    - Rechazo de symlink (sin tocar su destino) y de directorio incluso con `overwrite`.
    - Raíz inválida, archivo como raíz y contenido no textual se traducen a `ContextFileWriteError` sin escribir.
13. **`tests/application/SaveContext.test.ts`**
    - Guarda exactamente el Markdown sanitizado de `GenerateContext` con solo archivos seleccionados.
    - Pasa `overwrite: true` solo al confirmar; no escribe sin selección ni con SQL sin confirmar.
    - Propaga existencia/destino no seguro y envuelve errores desconocidos en `ContextFileWriteError`.
14. **`tests/application/SaveContextEndToEnd.test.ts`**
    - Infraestructura real: solo cambia `hermesctx-context.md`, el contenido coincide con `GenerateContext`, secretos redactados, `README.md` excluido.
    - El archivo generado queda excluido de un nuevo escaneo sin `.gitignore`.
    - Sin confirmación no sobrescribe; con `overwrite: true` reemplaza; symlink y directorio se rechazan sin tocar fuera de la raíz.

## 5. Correcciones y ajustes realizados durante el desarrollo

1. **`SqlDataHeuristic.ts`**: `String.match` devuelve `null`, no `undefined`; se corrigió la comprobación para evitar error de TypeScript con `strict`.
2. **Imports de presentación**: `text.ts` y `types.ts` tenían un nivel de `../` de más; se corrigieron a `../../domain/...`.
3. **`React is not defined` al ejecutar la TUI desde otro directorio**: `tsx` no encontraba el `tsconfig` del proyecto al ejecutarse desde la carpeta de muestra y usaba JSX clásico. Se añadió `import React` explícito en `src/index.tsx` y en todos los `.tsx` de presentación, manteniendo `jsx: react-jsx`.
4. **Ajustes de expectativas en pruebas de `SecureFileReader`**: se corrigieron tamaños esperados de `"hola mundo"` (10 bytes) y prefijo `"hola "` (5 bytes).
5. **`SecurityPolicy`**: durante la revisión final se movió la comprobación de componentes padre antes de la excepción `.env.example` para bloquear descendientes de directorios sensibles; se añadió prueba específica.
6. **TUI con estado derivado**: se eliminaron estados/efectos separados para vista previa y estadísticas; ahora se derivan con `useMemo` del archivo actual y de `entries`. El conteo de seleccionados para habilitar `y` se calcula directamente desde `entries`, evitando una ventana breve con estadísticas desactualizadas.
7. **Prueba de arquitectura**: se corrigió la resolución de rutas relativas para trabajar desde `src/` (los módulos se guardan como `application/...`, no `src/application/...`).
8. **Prueba E2E**: se ajustó una aserción que comprobaba ausencia de una subcadena que sí forma parte del esqueleto comprimido válido.

## 6. Verificaciones ejecutadas

- `npm install` → correcto, 0 vulnerabilidades reportadas.
- `npm run typecheck` → correcto.
- `npm test` → **14 archivos, 153 pruebas aprobadas**.
- Pruebas manuales/automatizadas en PTY real:
  - `npm run dev` + `q` → renderiza y sale con código 0.
  - `npx tsx src/index.tsx` + `q` → renderiza y sale con código 0.
  - `npm run dev` + `Ctrl+C` → salida limpia con código 0.
  - TUI sobre `/tmp/opencode/hermesctx-sample`:
    - `y` sin selección muestra `No hay archivos seleccionados.`
    - `.env` bloqueado; `.env.example` visible y con `[REDACTED_AWS_KEY]`.
    - SVG: primer `Espacio` → completo; segundo → `[~]` con `SVG icon.svg | width: 48 | height: 48 | viewBox: 0 0 48 48` y sin `<circle>`.
    - SQL `[!]`: `Espacio` muestra `Confirmación requerida: archivo SQL.`, no revela `INSERT` y bloquea `y`; `Enter` confirma y muestra el contenido.
    - TS: API key redactada en vista previa; conexión PostgreSQL con `[REDACTED_PASSWORD]`; AWS redactado.
    - `y` con portapapeles falso → mensaje `Copiado (4 secretos ocultados).` y Markdown de 1218 caracteres capturado sin secretos crudos.
    - Ruta sin display/portapapeles → `No se pudo acceder al portapapeles.`
  - Validación del filtro en TUI real sobre `/tmp/opencode/hermesctx-filter-demo` con sesiones `tmux`:
    - Escritura directa `users` deja solo `src/lib/users.ts`, conserva la selección previa de `.env.example` y mantiene `1 seleccionados`.
    - `Espacio` sobre el resultado filtrado lo incluye en modo completo; `Esc` limpia el filtro y conserva las dos selecciones.
    - Filtro por ruta `src/` muestra 3 archivos; `↓`/`↑` mueven el cursor y actualizan la vista previa.
    - `j` se escribe en el filtro (`src/j`), muestra `Sin coincidencias.` y conserva la selección; `Backspace` recupera `src/`.
    - Filtro `seed`, `Espacio` sobre `db/seed.sql [!]` muestra `Confirmación requerida: archivo SQL.` y `Enter` confirma la inclusión.
    - Con filtro activo, `y` se añade al filtro (`seedy`); `Esc` limpia y `q` sale limpiamente.
    - Con `xsel` falso en `PATH`: seleccionar `.env.example`, filtrar `users`, seleccionar `src/lib/users.ts`, pulsar `Tab` + `y` copia `Copiado (1 secreto ocultado).` y el Markdown incluye ambos seleccionados (aunque `.env.example` esté oculto), sin `README.md`, `db/seed.sql` ni secretos crudos.
    - Con filtro activo y foco en Archivos, `q` se añade al filtro (`usersq`) y no cierra; `Tab` devuelve el foco y `Ctrl+C` cierra limpiamente.
  - Validación del guardado en TUI real sobre `/tmp/opencode/hermesctx-save-demo` con sesiones `tmux`:
    - Seleccionar `.env.example` y `src/index.ts` (completo), pulsar `s`: mensaje `Contexto guardado en hermesctx-context.md.`, archivo creado solo en la raíz, Markdown sanitizado con ambos archivos, sin `README.md` ni secretos crudos.
    - Segundo `s`: estado `Confirmación requerida: hermesctx-context.md ya existe.` y atajos `Enter sobrescribir · Esc cancelar · q salir`; `Espacio` no modifica la selección; `Esc` cancela y conserva el contenido previo.
    - Cambiar la selección y confirmar con `Enter`: sobrescribe con el nuevo Markdown (sin `.env.example`).
    - Filtro `seed` + `Espacio` sobre SQL `[!]`: confirmación SQL; `s` no guarda ni cambia el archivo; `Esc` cancela SQL y `Enter` tras nuevo `Espacio` confirma la inclusión.
    - Con filtro no vacío y foco en Archivos, `s` se añade al filtro (`seeds`), muestra `Sin coincidencias.` y no guarda; `Esc` + `q` sale limpiamente.
    - Sustituir el destino por un directorio y pulsar `s`: mensaje `No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.`, sin mensaje de éxito; `Ctrl+C` sale limpiamente.
- Scripts de verificación usados (fuera del repositorio, en `/tmp/opencode`, no deben commitearse):
  - `check_tui_success.py`: usa un `xsel` falso en PATH; no toca el portapapeles real del usuario.
  - `check_tui.py`: prueba la ruta de fallo sin display.
  - `check_commands.py`: prueba `npm run dev`, `npx tsx src/index.tsx` y `Ctrl+C`.
  - Salida de ejemplo del portapapeles: `/tmp/opencode/hermesctx-clipboard-output.md`.
  - Proyecto de muestra: `/tmp/opencode/hermesctx-sample`.

## 7. Decisiones de diseño destacadas

- `FileEntry` conserva el contenido crudo en memoria, pero la presentación nunca lo recibe: solo recibe `FilePreview` y `ContextStats`.
- La confirmación SQL es estado de dominio (`sqlConfirmed`) además de estado de UI (`pendingSqlPath`); `GenerateContext` vuelve a exigirla aunque se llame fuera de la TUI.
- El documento Markdown se formatea antes de sanitizar y se sanitiza una sola vez; así también se redactan secretos que pudieran quedar en rutas o metadatos del documento.
- El modo `compressed` se calcula bajo demanda; no se cachea en `FileEntry` desde los casos de uso.
- El contador de secretos ocultados es por coincidencia, no por archivo; las reglas de conexión se ejecutan antes para no duplicar conteo.
- `SecurityPolicy` es una lista negra obligatoria, pero `.env.example` sigue pasando por sanitización.
- El guardado reutiliza `GenerateContext` como única fuente del Markdown sanitizado; `SaveContext` no vuelve a formatear ni consume `FileEntry.content`.
- La confirmación de sobrescritura es un estado de UI (`pendingOverwrite`) separado de `pendingSqlPath`; el adaptador vuelve a exigir `overwrite: true` y nunca sobrescribe silenciosamente.
- La exclusión de `hermesctx-context.md` se aplica en `FastGlobScanner` por nombre fijo en la raíz, no depende de `.gitignore`.
- No se añadió dependencia de testing de componentes Ink; la TUI se validó con PTY y los textos con pruebas unitarias.

## 8. Estado actual

> Nota histórica: este estado corresponde al 2026-12-26. El estado vigente tras la corrección y la preparación del paquete está en las secciones 13 y 14.

- Funcionalidad, pruebas y documentación completas.
- Repositorio Git inicializado con ramas `main` y `develop`, ambas publicadas en `origin` y apuntando al mismo commit (`1af3d5e`). Rama activa: `develop`.
- Remoto `origin`: `https://github.com/sollague/hermesctx.git` (repositorio privado en GitHub, rama predeterminada `main`, licencia MIT reconocida).
- `.gitignore` incluye `.env`, `.env.*` y `!.env.example`.
- `.agents/` está incluido en el repositorio; este documento se actualiza con cada hito.
- Tag anotado `v0.1.0` y release de GitHub publicados en `https://github.com/sollague/hermesctx/releases/tag/v0.1.0`, apuntando al commit `1af3d5e`.
- `docs/assets/` contiene únicamente `hermesctx-logo.svg`; la captura inicial de la TUI fue retirada.
- Filtro de archivos implementado en `src/presentation/tui/fileFilter.ts`, `App.tsx`, `FileTreePanel.tsx`, `StatusBar.tsx` y `hooks/useFileNavigation.ts`; `j`/`k` ya no navegan, se usan `↑`/`↓`.
- Guardado del contexto implementado con `SaveContext`, puerto `ContextFileWriter`, adaptador `SecureContextWriter`, atajo `Ctrl+S`, confirmación de sobrescritura `Enter`/`Esc` y exclusión de `hermesctx-context.md` en `FastGlobScanner`.
- `npm run typecheck` y `npm test` (14 archivos, 153 pruebas) en verde tras el último cambio.
- Cambios locales pendientes de commit en `develop`: actualización previa de `.agents/README.md`, funcionalidad del filtro, funcionalidad de guardado, `README.md` y las pruebas nuevas (`FileFilter`, `SecureContextWriter`, `SaveContext`, `SaveContextEndToEnd`). No hay cambios en `main` desde `1af3d5e` ni en el tag `v0.1.0`.
- No hay tareas funcionales pendientes acordadas. Próximos pasos posibles: confirmar y subir filtro + guardado a `develop` (y decidir si se integran en `main`/nueva versión), nuevas funcionalidades en ramas creadas desde `develop`, actualización del compresor/sanitizador y nuevas versiones con tags posteriores.
- Nota para pruebas manuales: `hermesctx` no contiene `.env.example` ni `.svg` propios; para ver esos casos hay que ejecutar la herramienta desde `/tmp/opencode/hermesctx-sample` o desde otro proyecto que sí los tenga.

## 9. Actualización: licencia, logo para README y publicación en GitHub (2026-12-26)

### Estado de Git

- Repositorio local inicializado con ramas `main` y `develop`; commit inicial `7bb5997` (`feat: implement hermesctx local context generator TUI`) y después `f27785f` (`docs: add MIT license, README screenshot and project metadata`) y `1af3d5e` (`docs: replace TUI screenshot with hermesctx vector logo`).
- Remoto `origin`: `https://github.com/sollague/hermesctx.git` (repositorio privado en GitHub, rama predeterminada `main`). Originalmente se configuró por SSH (`git@github.com:sollague/hermesctx.git`); se cambió a HTTPS porque el agente SSH no tenía identidades válidas y `gh` ya tenía configurado el credential helper para HTTPS.
- `.gitignore` actualizado con `.env`, `.env.*` y `!.env.example`.
- Se añadió `LICENSE` con licencia MIT (`Copyright (c) 2026 Sollague`).
- Metadatos en `package.json`: `license: MIT`, `author`, `repository`, `homepage`, `bugs`; `package-lock.json` sincronizado con `npm install --package-lock-only --ignore-scripts`.

### Documentación e imagen

- `docs/assets/hermesctx-logo.svg`: logotipo vectorial de `hermesctx` (520×148), con icono de terminal alado, marca nominal y lema «Contexto local y sanitizado para LLMs». Sustituye a la captura inicial de la TUI, que se retiró a petición del usuario porque lo que quería era un logo.
  - Se validó su renderizado a PNG con ImageMagick/Librsvg antes de publicarlo.
- `README.md`:
  - Badges de licencia MIT, Node.js >= 20, TypeScript 5.x y pruebas pasando (129 en ese momento; 135 tras el filtro).
  - Logo vectorial centrado al inicio, con texto alternativo descriptivo.
  - Nueva sección `## Licencia` al final.
- `package.json` y `package-lock.json` actualizados para declarar la licencia MIT y los metadatos del repositorio.

### Publicación

- Los cambios se confirman en `develop`, se integran en `main` y se publica la versión `v0.1.0` como tag anotado y release de GitHub (`https://github.com/sollague/hermesctx/releases/tag/v0.1.0`).
- Tras sustituir la captura por el logo, el tag anotado `v0.1.0` se movió (force-push del tag, de `7d73ffa` a `c866f90`) y apunta al commit `1af3d5e` de `main`; el release queda asociado a ese commit.
- `main` y `develop` quedaron sincronizadas con `origin` en `1af3d5e` y el árbol de trabajo limpio en ese momento; los cambios posteriores (actualización de este documento y filtro de archivos) están pendientes de commit.

## 10. Funcionalidad nueva: filtro de archivos (2026-12-26)

### Comportamiento

- Con foco en Archivos, escribir directamente filtra la lista en tiempo real.
- La consulta coincide parcialmente, sin distinguir mayúsculas, con el nombre y con la ruta relativa (`users`, `src/lib/`, `App.tsx`).
- `↑`/`↓` navegan por la lista filtrada; se eliminó la navegación con `j`/`k` (ahora se escriben en el filtro).
- `Backspace` borra el último carácter y `Esc` limpia el filtro; `Esc` sigue cancelando una confirmación SQL pendiente.
- Al cambiar el filtro el cursor vuelve al primer resultado; la selección de archivos ocultos se conserva y la copia incluye todos los seleccionados, no solo los visibles.
- El filtro se mantiene al cambiar el foco a Vista previa, pero solo se edita con foco en Archivos.
- Conflicto resuelto con atajos existentes:
  - `Espacio`, `Tab`, flechas y `Enter` conservan su función.
  - Con foco en Archivos y filtro no vacío, `y` y `q` se añaden al filtro; para copiar se pulsa `Tab` + `y` y para salir `Ctrl+C` o `Esc` + `q`.
  - Con filtro vacío, `y` copia y `q` sale; Mayús (`Y`/`Q`) permite iniciar una búsqueda con esas letras.
  - `Ctrl+C` sale siempre.
- La barra de estado muestra atajos contextuales: `Escribe para filtrar` con foco en Archivos vacío, y `Esc limpiar` + `Ctrl+C salir` con filtro activo.

### Archivos modificados

- `src/presentation/tui/fileFilter.ts` (nuevo): `matchesFileQuery` y `filterFilesByQuery`.
- `src/presentation/tui/hooks/useFileNavigation.ts`: añadido `reset()`.
- `src/presentation/tui/App.tsx`: estado `filterQuery`, lista `filteredEntries`, manejo de teclado con flechas/filtro, `handleFilterChange`, ciclo sobre archivo visible y mensaje `Sin coincidencias.`.
- `src/presentation/tui/FileTreePanel.tsx`: fila de filtro con cursor y ayuda; rango sobre la lista filtrada.
- `src/presentation/tui/StatusBar.tsx`: prop `filterActive` y atajos dinámicos sin `j/k`.
- `README.md`: sección «Filtro de archivos», tabla de atajos actualizada y cobertura de pruebas.
- `tests/presentation/FileFilter.test.ts` (nuevo): 6 pruebas del filtrado puro.
- `.agents/README.md`: documentación actualizada con el filtro y el estado del repositorio.

### Verificación

- `npm run typecheck`: correcto.
- `npm test`: 11 archivos, 135 pruebas aprobadas.
- Pruebas reales en `tmux` del flujo de filtro, flechas, `Backspace`, `Esc`, `j` como texto, confirmación SQL, copia con selección oculta mediante `xsel` falso y salida con `q`/`Ctrl+C`.

## 11. Funcionalidad nueva: guardado en `hermesctx-context.md` (2026-12-26)

> Nota histórica: esta sección describe el atajo inicial `s`; fue sustituido por `Ctrl+S` en la sección 12.

### Comportamiento

- Atajo `s` con foco en Vista previa o con foco en Archivos y filtro vacío: guarda el contexto en `hermesctx-context.md` en la raíz escaneada.
- El contenido es exactamente `context.markdown` de `GenerateContext`: solo archivos seleccionados, modo completo/comprimido y sanitizado.
- Si no hay selección o hay un SQL sin confirmar, `GenerateContext` falla y no se escribe ni se crea ningún archivo.
- Si el destino ya existe:
  - `SaveContext` recibe `overwrite: false` y lanza `ContextFileExistsError`; la TUI entra en `pendingOverwrite`.
  - Se muestra `Confirmación requerida: hermesctx-context.md ya existe. Enter sobrescribe · Esc cancela.`.
  - `Enter` reintenta con `overwrite: true`; `Esc` cancela dejando el archivo intacto.
  - La confirmación de sobrescritura es independiente de `pendingSqlPath`; cada estado modal bloquea los atajos ajenos.
- Destino fijo: `CONTEXT_FILE_NAME = "hermesctx-context.md"`; no se acepta ninguna ruta de usuario.
- Destino seguro:
  - Se rechazan symlinks, directorios y tipos no regulares con `UnsafeContextDestinationError`, incluso con `overwrite: true`.
  - Se usa raíz canónica de `SecureFileReader`, contención de ruta, `lstat`, `O_NOFOLLOW`, `O_CREAT | O_EXCL` para archivos nuevos, verificación `fstat` y de `dev`/`ino` del camino antes de truncar/escribir.
  - Errores de apertura/escritura/raíz inválida se traducen a `ContextFileWriteError`.
- Al completar: `Contexto guardado en hermesctx-context.md.`.
- Al fallar: `No se pudo guardar el contexto en hermesctx-context.md.` o `No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.`.
- `FastGlobScanner` excluye siempre `hermesctx-context.md` de la raíz, aunque no esté en `.gitignore`.
- No se modifica ni genera `AGENTS.md`; el usuario debe pedir explícitamente al agente que lea `hermesctx-context.md` y regenerarlo tras cambios.
- Conflicto con el filtro: con foco en Archivos y filtro no vacío, `s` se añade al filtro; para guardar se usa `Tab` + `s` o se limpia primero con `Esc`.

### Archivos nuevos/modificados

- `src/application/ports/ContextFileWriter.ts` (nuevo): nombre fijo y puerto.
- `src/application/use-cases/SaveContext.ts` (nuevo): caso de uso de guardado.
- `src/application/errors/ContextErrors.ts`: errores de existencia, destino no seguro y escritura.
- `src/infrastructure/filesystem/SecureContextWriter.ts` (nuevo): escritor confinado y seguro.
- `src/infrastructure/filesystem/FastGlobScanner.ts`: exclusión obligatoria de `hermesctx-context.md`.
- `src/index.tsx`: composición de `SecureContextWriter` y `SaveContext`.
- `src/presentation/tui/App.tsx`, `StatusBar.tsx`, `text.ts`, `types.ts`: atajo `s`, estado `saving`, modal `pendingOverwrite`, mensajes y atajos contextuales.
- `README.md`: sección «Guardar el contexto en el proyecto», atajos, modelo de seguridad con escritura acotada, limitaciones y pruebas.
- Pruebas nuevas: `tests/infrastructure/SecureContextWriter.test.ts`, `tests/application/SaveContext.test.ts`, `tests/application/SaveContextEndToEnd.test.ts`; ampliadas `tests/presentation/Text.test.ts` y `tests/architecture/Architecture.test.ts`.
- `.agents/README.md`: esta sección y estado actualizado.

### Verificación

- `npm run typecheck`: correcto.
- `npm test`: 14 archivos, 153 pruebas aprobadas.
- Pruebas reales en `tmux` del guardado, confirmación/cancelación de sobrescritura con `Enter`/`Esc`, bloqueo durante SQL pendiente, rechazo de directorio como destino y salida con `q`/`Ctrl+C`.

## 12. Cambio de atajo de guardado a `Ctrl+S` (2026-12-26)

- El guardado ya no se activa con la tecla `s`; ahora se usa `Ctrl+S`.
- `Ctrl+S` funciona con foco en Archivos o en Vista previa y aunque el filtro tenga texto, porque no es un carácter imprimible del filtro.
- La `s` normal vuelve a escribirse en el filtro cuando el foco está en Archivos.
- Las confirmaciones SQL y de sobrescritura siguen bloqueando `Ctrl+S` mientras están pendientes.
- Actualizados `App.tsx` (manejo de teclado), `StatusBar.tsx` (mensaje de contexto listo y atajos contextuales), `README.md` y este documento.
- Verificación: `npm run typecheck`, `npm test` (14 archivos, 153 pruebas) y validación en `tmux` de `Ctrl+S` con y sin filtro activo, cancelación/confirmación de sobrescritura y bloqueo durante SQL pendiente.

## 13. Corrección de `hermesctx-context.md` publicado por error y auditoría (2026-12-27)

### Corrección aplicada

- El commit `9175b2c` de `develop` había incluido por error `hermesctx-context.md` (archivo generado de 5106 bytes, 206 líneas, permisos `600`). Se revisó su contenido: solo contenía fragmentos de código del proyecto ya sanitizados, sin secretos reales.
- Se añadió `hermesctx-context.md` a `.gitignore`.
- Se ejecutó `git rm --cached hermesctx-context.md`, conservando la copia local en disco.
- Se comprobó con `git check-ignore -v` y `git add -A --dry-run` que el archivo ya no puede volver a añadirse al índice.
- Nuevo commit local en `develop`: `4a0b867` (`fix: stop tracking generated hermesctx context`). No se reescribió historial ni se tocaron `main`, `v0.1.0` ni los tags/releases existentes.
- No se hizo push todavía: `origin/develop` sigue en `9175b2c` hasta autorización explícita.

### Auditoría de solo lectura

- Repositorio de GitHub `sollague/hermesctx`: público. `main` y `origin/main` siguen en `1af3d5e`; el README público de `main` aún no refleja filtro ni `Ctrl+S` hasta integrar `develop`.
- Se escaneó todo el historial Git (`git log -p --all`) buscando patrones de claves AWS, claves tipo `sk-`, tokens GitHub, bloques PEM privados, contraseñas en URIs, tokens Slack y tokens npm. No se encontraron secretos reales: todas las coincidencias corresponden a datos ficticios de pruebas bajo `tests/`.
- `package.json` contiene el correo del autor `asollague@gmail.com` y los commits usan la misma identidad local (`sollague <asollague@gmail.com>`). Se mantuvo porque el usuario pidió conservar su autoría y metadatos de autor.
- El nombre `hermesctx` sigue devolviendo 404 en el registro npm en la consulta previa a la publicación; debe verificarse de nuevo justo antes de publicar.
- Se eliminó del historial/documentación actual la ruta local absoluta que figuraba en la cabecera de este documento; quedan referencias públicas a `sollague` y a URLs de GitHub.
- Se añadió `SECURITY.md` con canal de reporte privado y alcance.

## 14. Preparación del paquete npm e integración continua (2026-12-27)

### Cambios realizados

- `src/index.tsx`: añadido shebang `#!/usr/bin/env node`; TypeScript lo conserva en `dist/index.js`.
- `tsconfig.build.json` (nuevo): compila solo `src/` a `dist/` con `noEmit: false`, `rootDir: src`, `outDir: dist`; mantiene `strict`, ESM/NodeNext y JSX.
- `package.json`:
  - Retirado `"private": true`.
  - `bin.hermesctx` apunta a `dist/index.js`.
  - `files`: `dist`, `docs/assets/hermesctx-logo.svg`, `SECURITY.md` (npm añade `package.json`, `README.md`, `LICENSE`).
  - `build` limpia `dist/`, ejecuta `tsc -p tsconfig.build.json` y marca `dist/index.js` ejecutable.
  - `start` ejecuta `node dist/index.js`; `prepack` compila antes de empaquetar y `prepublishOnly` ejecuta typecheck y pruebas.
- `package-lock.json`: sincronizado con el nuevo `bin`.
- `.github/workflows/ci.yml` (nuevo): CI en Node 20, 22 y 24 con `npm ci`, typecheck, pruebas, build, `npm pack --dry-run` e instalación global del tarball en prefijo temporal.
- `SECURITY.md` (nuevo): política de reporte de vulnerabilidades.
- `README.md`: instalación global con `npm install --global hermesctx`, uso de `hermesctx` desde la raíz de otra aplicación, compilación/paquete, CI, soporte, política de seguridad y limitación de plataformas verificadas.
- `.agents/README.md`: actualizado con esta sección, la anterior y el estado del empaquetado.

### Verificación del paquete

- `npm run typecheck`: correcto.
- `npm test`: 14 archivos, 153 pruebas aprobadas.
- `npm run build`: correcto; `dist/index.js` conserva `#!/usr/bin/env node`.
- `npm pack --dry-run`: tarball `hermesctx-0.1.0.tgz` de 42 archivos, 37.0 kB (133.3 kB descomprimido); contiene solo `dist/` (37 archivos JS), `LICENSE`, `README.md`, `SECURITY.md`, `docs/assets/hermesctx-logo.svg` y `package.json`. No contiene `src/`, `tests/`, `.agents/`, `node_modules/`, `hermesctx-context.md` ni rutas del repositorio local.
- Instalación global de prueba en prefijo temporal `/tmp/opencode/hermesctx-prueba-prefix`: `bin/hermesctx` es ejecutable y apunta a `dist/index.js`.
- Validación en TUI real con el comando global instalado desde `/tmp/opencode/hermesctx-package-demo`:
  - Escaneo de la carpeta actual y filtro por nombre/ruta con `↑`/`↓` y `Espacio`.
  - `Ctrl+S` con filtro activo guarda `hermesctx-context.md` sanitizado solo con los seleccionados; `s` normal se escribe en el filtro.
  - Segunda pulsación de `Ctrl+S` abre confirmación de sobrescritura; `Esc` conserva el contenido y `Enter` desde Vista previa sobrescribe.
  - Confirmación SQL pendiente bloquea `Ctrl+S`.
  - Reescaneo posterior excluye `hermesctx-context.md` aunque no esté en `.gitignore` del proyecto demo.
  - Copia con `xsel` falso: mensaje y contenido sanitizados, sin secretos crudos.
  - Destino directorio y destino symlink: rechazados con `No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.`; el symlink no modifica su objetivo.
  - Salida limpia con `q` y `Ctrl+C`; `AGENTS.md` y el resto del proyecto demo permanecen intactos.
- Pruebas manuales auxiliares generadas fuera del repositorio en `/tmp/opencode`; `dist/` está ignorado por Git.

### Pendiente antes de la autorización final (resuelto en la sección 16)

- Hacer push de `develop` (commits `4a0b867` y el de preparación del paquete) y abrir/actualizar PR hacia `main`: completado con el PR #1 fusionado en `main`.
- Confirmar si el correo del autor se mantiene o se sustituye por un alias/noreply: confirmado `Sollague <asollague@gmail.com>`.
- Confirmar versión de publicación, tag/release y publicación en npm: confirmado y publicado `0.2.0` (ver sección 16).

## 15. Preparación local de la versión 0.2.0 (2026-12-27)

- PR #1 (`develop` → `main`) fusionado en GitHub; `main` y `origin/main` en `19159d8`. CI en verde en Node 20, 22 y 24.
- `main` local actualizado con `git pull --ff-only origin main` y rama activa cambiada a `main`.
- Versión actualizada a `0.2.0` en `package.json` y `package-lock.json` mediante `npm version 0.2.0 --no-git-tag-version`.
- Se mantuvieron `author: Sollague <asollague@gmail.com>`, licencia MIT, `bin` a `dist/index.js`, ausencia de `private` y scripts de build/publicación.
- Añadido `CHANGELOG.md` con las notas de `0.2.0` y `0.1.0`; README enlaza el changelog.
- Comprobaciones ejecutadas: `npm ci` (164 paquetes auditados, 0 vulnerabilidades), `npm run typecheck`, `npm test` (14 archivos, 153 pruebas), `npm run build` y `npm pack --dry-run`. El tarball `hermesctx-0.2.0.tgz` tiene 42 archivos, 37.1 kB (133.4 kB descomprimido), `dist/index.js` con permisos `755` y shebang correcto; no incluye `src/`, `tests/`, `.agents/`, `node_modules/` ni `hermesctx-context.md`.
- Tarball real empaquetado en `/tmp/opencode/hermesctx-release/hermesctx-0.2.0.tgz` e instalado globalmente en `/tmp/opencode/hermesctx-release-prefix`; `bin/hermesctx` ejecutable y apuntando a `dist/index.js`.
- Validación en TUI real desde `/tmp/opencode/hermesctx-release-demo` sin `DISPLAY` (guardado independiente del portapapeles): escaneo de `process.cwd()`, filtro por nombre/ruta, flechas, selección, `Ctrl+S` con filtro activo, `s` normal en el filtro, confirmación/cancelación de sobrescritura, bloqueo por SQL, sobrescritura desde Vista previa, exclusión del contexto generado en reescaneo, rechazo de directorio y symlink, salida con `q`/`Ctrl+C` y `AGENTS.md` intacto.
- `npm whoami` devolvió `ENEEDAUTH` durante la preparación inicial; el usuario resolvió el acceso con la cuenta nueva `sollague-dev`. Durante la preparación `npm view hermesctx` devolvía 404; tras la publicación el registro sirve `0.2.0` como `latest`.
- El usuario confirmó el correo del autor `Sollague <asollague@gmail.com>`, la versión `0.2.0`, la publicación pública y autorizó el bloque final de commit, push, publicación npm, tag y release.
- Los cambios de preparación quedaron en el commit de versión `c0b3c02` en `main`.

## 16. Publicación de la versión 0.2.0 (2026-12-27)

- Commit de versión `c0b3c02 chore(release): v0.2.0` en `main`; push a `origin/main` y CI en verde para Node 20, 22 y 24 (run `52068202840`).
- Cuenta npm utilizada: `sollague-dev`. Autor del paquete conservado: `Sollague <asollague@gmail.com>`.
- La publicación pasó por staged publishing de npm: se creó el placeholder público `0.0.0-stage` y luego `0.2.0` quedó publicada como `latest`.
- Verificación en el registro: `npm view hermesctx` devuelve versión `0.2.0`, `latest: 0.2.0`, autor correcto, licencia MIT y tarball de 42 archivos (37.1 kB).
- Instalación global desde el registro en prefijo temporal `/tmp/opencode/hermesctx-published-prefix` y validación en TUI real desde `/tmp/opencode/hermesctx-published-demo`: escaneo de `process.cwd()`, filtro por nombre/ruta, flechas, selección, `Ctrl+S`, `s` normal en el filtro, confirmación/cancelación de sobrescritura, bloqueo SQL, sobrescritura desde Vista previa, exclusión del archivo generado y `AGENTS.md` intacto.
- Tag anotado `v0.2.0` apuntando a `c0b3c02`, subido a `origin`; release de GitHub `hermesctx v0.2.0` publicado en https://github.com/sollague/hermesctx/releases/tag/v0.2.0.
- La versión `0.0.0-stage` permanece como versión histórica del placeholder de staged publishing; el dist-tag `latest` apunta a `0.2.0`.
- Token granular temporal `hermesctx-publish-2` revocado; `npm token list` quedó en 0 tokens granulares. Sesión de login temporal cerrada con `npm logout` (revoca el token de login) y `~/.npmrc` eliminado; copia temporal del token eliminada. No se guarda ningún token en el repositorio.
