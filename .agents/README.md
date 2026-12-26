# Historial de cambios de hermesctx

- **Última actualización:** 2026-12-26
- **Directorio:** `/home/sollague/Proyects/hermesctx`
- **Estado:** implementación funcional completa, typecheck limpio y 129 pruebas en verde. El proyecto todavía no está inicializado como repositorio Git ni tiene commits ni remoto.
- **Origen:** el directorio estaba vacío; todos los archivos del proyecto fueron creados desde cero.

Este documento registra todo lo implementado y verificado hasta ahora para que otro agente o desarrollador pueda continuar sin reconstruir el contexto.

## 1. Resumen funcional

`hermesctx` es una aplicación local CLI/TUI en Node.js, TypeScript ESM y React/Ink que:

1. Escanea en modo solo lectura el proyecto ubicado en `process.cwd()`.
2. Bloquea archivos sensibles antes de leerlos, independientemente de `.gitignore`.
3. Aplica `.gitignore`, exclusiones predeterminadas, filtros de binarios y límite de tamaño.
4. Permite ciclar cada archivo entre `none → full → compressed → none`.
5. Exige confirmación explícita para archivos `.sql` sospechosos de contener un volcado de datos.
6. Muestra una vista previa siempre sanitizada según el modo seleccionado.
7. Genera un documento Markdown con estructura fija (`# Project Context`, `## File Tree`, `## Files`).
8. Sanitiza el documento completo antes de calcular el resumen o copiarlo.
9. Copia al portapapeles local únicamente el Markdown sanitizado mediante el caso de uso `CopyContext`.
10. No usa red, telemetría, APIs externas, ejecución de scripts del proyecto ni escritura dentro del proyecto.

## 2. Configuración del proyecto creada

### `package.json`

- Paquete `hermesctx` `0.1.0`, privado, `"type": "module"`.
- `engines.node >= 20`.
- Scripts:
  - `dev`: `tsx src/index.tsx`
  - `start`: `tsx src/index.tsx`
  - `typecheck`: `tsc --noEmit`
  - `test`: `vitest run`
  - `test:watch`: `vitest`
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

Generado con `npm install`; fija el árbol de dependencias instalado. `node_modules` quedó instalado localmente y está excluido de Git.

### `tsconfig.json`

- `target: ES2022`
- `module: NodeNext`, `moduleResolution: NodeNext`
- `jsx: react-jsx`
- `strict: true`
- `noUncheckedIndexedAccess: true`
- `esModuleInterop: true`, `skipLibCheck: true`, `noEmit: true`
- Incluye `src`, `tests` y `vitest.config.ts`.
- Todos los imports relativos del código usan extensión `.js`.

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
```

Pendiente sugerido antes del primer commit (todavía no aplicado): añadir `.env`, `.env.*` y `!.env.example`. Las pruebas, el código y la demo no escriben archivos `.env` dentro del repositorio.

### `README.md`

Documentación en español con:

- Requisitos e instalación.
- Uso mediante `npm run dev` y `npx tsx src/index.tsx`.
- Paneles, atajos y mensajes.
- Ciclo de selección y confirmación SQL.
- Formato Markdown generado.
- Arquitectura y reglas de dependencia.
- Modelo de seguridad.
- Limitaciones honestas: sanitización por patrones, heurística SQL textual, compresor heurístico, estimación de tokens, solo `.gitignore` raíz, ventana TOCTOU residual, dependencia del portapapeles del sistema y posible actualización de `atime`.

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
  - `ports/ContentCompressor.ts`: `compress({ path, extension, content })`.
  - `ports/ContentSanitizer.ts`: `sanitize(text): SanitizationResult`.

- **Errores (`errors/ContextErrors.ts`)**
  - `NoFilesSelectedError` → `"No hay archivos seleccionados."`
  - `UnconfirmedSqlFileError` con `path`.
  - `UnknownSelectionPathError` con `path`.
  - `ClipboardUnavailableError` → `"No se pudo acceder al portapapeles."`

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
  - Recibe por props `rootDir`, `scanProject`, `selectFiles`, `previewFile`, `generateContext`, `copyContext`.
  - Escanea al montar; `loading` y `scanError` controlan estados de carga/error.
  - Estado de presentación: `entries`, `loading`, `scanError`, `focus`, `pendingSqlPath`, `message`, `previewScroll`, `copying`.
  - Vista previa y estadísticas se derivan con `useMemo` desde el estado actual:
    - `preview = previewFile.execute(currentEntry)`.
    - `stats = generateContext.execute(entries).stats` (o estadísticas vacías si no hay selección/error esperado).
    - `selectedFileCount` se calcula directamente desde `entries` con `isIncluded`.
  - Atajos:
    - `q` o `Ctrl+C`: salir.
    - `Tab`: alternar foco Archivos/Vista previa.
    - `j`/`↓`, `k`/`↑`: mover cursor en Archivos o desplazar una línea en Vista previa.
    - `Espacio`: ciclar modo del archivo bajo el cursor.
    - `y`: copiar solo si hay seleccionados y no hay confirmación SQL pendiente.
    - Con confirmación SQL pendiente: `Enter` confirma, `Esc` cancela, `y` mantiene el bloqueo; el resto de teclas se ignoran salvo salida.
  - Manejo de errores de copia:
    - `ClipboardUnavailableError` → `"No se pudo acceder al portapapeles."`
    - `UnconfirmedSqlFileError` → aviso de confirmación SQL.
    - `NoFilesSelectedError` → `"No hay archivos seleccionados."`
    - Otro → `"No se pudo generar el contexto."`
  - Mensaje de éxito dinámico: `Copiado correctamente.`, `Copiado (1 secreto ocultado).` o `Copiado (N secretos ocultados).`
  - Los mensajes se limpian automáticamente a los 4 segundos.
  - Layout ajustado a filas/columnas de la terminal con `useTerminalSize`; una fila menos que la terminal para evitar scroll por el newline final de Ink.

- **`FileTreePanel.tsx`**
  - Lista archivos con rango visible, cursor y foco.
  - Estados: `[ ]`, `[x]`, `[~]`, y `[!]` en amarillo para `warning === "sql-data"`.

- **`PreviewPanel.tsx`**
  - Muestra exclusivamente `FilePreview.content`, ya sanitizado.
  - Cabecera con modo, ruta, lenguaje, tokens y secretos ocultados en la vista.
  - Aviso amarillo para SQL sospechoso.
  - Scroll por líneas y estados de carga/error.

- **`StatusBar.tsx`**
  - Resumen con totales, seleccionados, completos, comprimidos, tokens originales → salida, ahorro porcentual, secretos ocultados, foco, actividad y atajos disponibles.
  - Prioriza la línea de confirmación SQL pendiente; oculta `y copiar` cuando no se puede copiar.
  - Exporta `STATUS_BAR_HEIGHT = 7`.

- **`hooks/useFileNavigation.ts`**
  - Mantiene el índice del cursor dentro de `[0, count - 1]`.
  - Expone `selectedIndex` y `move(delta)`.

- **`hooks/useTerminalSize.ts`**
  - Lee `stdout.columns`/`stdout.rows` con valores por defecto 80×24 y escucha el evento `resize`.

- **`text.ts`**
  - Mensajes `UI_MESSAGES`, `copySuccessMessage`, `redactedLabel`, `formatInteger`, `formatSavings`, `splitContentLines`.
  - Símbolos/etiquetas/colores de modo: `modeSymbol`, `modeLabel`, `modeColor`.

- **`types.ts`**
  - `PanelFocus`, `MessageTone`, `StatusMessage`, `FileRow`.

### 3.5 Composition root (`src/index.tsx`)

- Importa explícitamente `React`.
- Instancia:
  - `FastGlobScanner`, `BasicCompressor`, `SecretSanitizer`, `ClipboardyAdapter`.
  - `ScanProject`, `SelectFiles`, `PreviewFile`, `GenerateContext`, `CopyContext`.
- Renderiza `<App rootDir={process.cwd()} ... />` con `exitOnCtrlC: false`; la salida por `Ctrl+C` la gestiona `useInput`.

## 4. Pruebas creadas (`tests/`)

Helper **`tests/helpers/projectFixture.ts`**:

- `createTempRoot` / `removeTempRoot` con `mkdtemp` en el directorio temporal del sistema.
- `writeProjectFile` y `createSymlink`.
- `snapshotDirectory`: huella recursiva con tipo, tamaño, `mtimeMs`, SHA-256 del contenido y destino de symlinks; no incluye `atime`.

Archivos de prueba (10, 129 tests al último typecheck):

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
   - Mensajes exactos requeridos, mensaje de éxito con 0/1/2/12 secretos, formato de ahorro y símbolos/etiquetas.
10. **`tests/architecture/Architecture.test.ts`**
    - Usa el compilador de TypeScript para extraer imports.
    - Verifica imports relativos terminados en `.js`.
    - Verifica dirección de dependencias entre capas.
    - Verifica dependencias externas permitidas por capa y pureza del dominio/aplicación.
    - Prohíbe módulos de red y `child_process` en `src`.
    - Verifica que solo `ClipboardyAdapter.ts` importa `clipboardy`.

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
- `npm test` → **10 archivos, 129 pruebas aprobadas**.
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
- No se añadió dependencia de testing de componentes Ink; la TUI se validó con PTY y los textos con pruebas unitarias.

## 8. Estado actual y pendientes

- Funcionalidad y documentación completas.
- Repositorio Git **no inicializado** todavía; no hay commits ni remoto configurado.
- `.gitignore` aún no incluye patrones de `.env`.
- Pasos pendientes acordados con el usuario:
  1. Ampliar `.gitignore` con `.env`, `.env.*` y `!.env.example`.
  2. `git init -b main`.
  3. `git add .` y revisar que no se incluya `node_modules` ni secretos.
  4. Primer commit.
  5. Crear repositorio remoto (previsto `sollague/hermesctx` en GitHub, privado por defecto) y hacer push.
- Este mismo directorio `.agents/` debe incluirse en el primer commit si se desea conservar la documentación para agentes.
- Nota para pruebas manuales: `hermesctx` no contiene `.env.example` ni `.svg` propios; para ver esos casos hay que ejecutar la herramienta desde `/tmp/opencode/hermesctx-sample` o desde otro proyecto que sí los tenga.

## 9. Actualización: licencia, captura para README y publicación en GitHub (2026-12-26)

### Estado de Git

- Repositorio local inicializado con ramas `main` y `develop` en el commit inicial `7bb5997` (`feat: implement hermesctx local context generator TUI`).
- Remoto `origin`: `git@github.com:sollague/hermesctx.git` (repositorio privado en GitHub, rama predeterminada `main`).
- `.gitignore` actualizado con `.env`, `.env.*` y `!.env.example`.
- Se añadió `LICENSE` con licencia MIT (`Copyright (c) 2026 Sollague`).
- Metadatos en `package.json`: `license: MIT`, `author`, `repository`, `homepage`, `bugs`; `package-lock.json` sincronizado con `npm install --package-lock-only --ignore-scripts`.

### Documentación e imagen

- `docs/assets/hermesctx-demo.png`: captura real de la TUI renderizada desde una sesión `tmux` de 132×34 sobre un proyecto de ejemplo aislado en `/tmp/opencode/hermesctx-screenshot`.
  - Se generó capturando la salida ANSI real de la aplicación (`tmux capture-pane -p -e`) y renderizándola a PNG (1292×856) con Pillow y JetBrains Mono, incluyendo marco de ventana.
  - La captura muestra `.env` bloqueado, `.env.example`, `README.md`, SVG en modo comprimido, SQL con `[!]` confirmado y `src/config.ts` completo con secretos redactados en la vista previa.
- `README.md`:
  - Badges de licencia MIT, Node.js >= 20, TypeScript 5.x y 129 pruebas pasando.
  - Imagen de la TUI al inicio con pie explicativo.
  - Nueva sección `## Licencia` al final.
- `package.json` y `package-lock.json` actualizados para declarar la licencia MIT y los metadatos del repositorio.

### Publicación

- Los cambios se confirman en `develop`, se integran en `main` y se publica la versión `v0.1.0` como tag y release de GitHub.
