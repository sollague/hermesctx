# hermesctx

[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Vitest](https://img.shields.io/badge/tests-129%20passing-brightgreen.svg)](#pruebas)

Herramienta local de línea de comandos y TUI para inspeccionar un proyecto, elegir qué archivos incluir (completos o comprimidos) y generar un documento Markdown sanitizado listo para pegar como contexto en un LLM.

El principio de diseño es **seguro por defecto**: el proyecto se abre en modo solo lectura, los archivos sensibles se bloquean antes de leerlos, todo secreto conocido se oculta y la única escritura fuera del proyecto es el texto sanitizado enviado al portapapeles local.

![TUI de hermesctx con vista previa sanitizada](docs/assets/hermesctx-demo.png)

La captura muestra la TUI sobre un proyecto de ejemplo: `.env` bloqueado, secretos redactados en la vista previa, SVG en modo comprimido y SQL pendiente de confirmación.

## Requisitos e instalación

- Node.js `>= 20` (probado con Node 24).
- npm.
- Portapapeles del sistema disponible para `clipboardy` (en Linux, `xsel` o `wl-copy`, con servidor X11/Wayland activo; también macOS, Windows, WSL y Termux).

```bash
npm install
```

## Uso

Ejecuta la herramienta desde el directorio del proyecto que quieres analizar:

```bash
npm run dev
# o directamente
npx tsx src/index.tsx
```

La raíz escaneada es el directorio de trabajo actual (`process.cwd()`). No se acepta una ruta arbitraria por parámetro.

Comprobaciones de calidad:

```bash
npm run typecheck
npm test
```

## Interfaz

| Panel | Contenido |
| --- | --- |
| Archivos (izquierda) | Todos los archivos compatibles con `[ ]` excluido, `[x]` completo, `[~]` comprimido y `[!]` en amarillo para posibles volcados SQL. |
| Vista previa (derecha) | Contenido sanitizado del archivo bajo el cursor según su modo. En modo excluido solo muestra un mensaje informativo. |
| Resumen (inferior) | Totales, seleccionados, completos, comprimidos, tokens originales y de salida, ahorro porcentual, secretos ocultados, foco actual y atajos disponibles. |

### Atajos

| Tecla | Acción |
| --- | --- |
| `j` / `↓` | Mover el cursor al siguiente archivo; con foco en la vista previa, desplazar una línea. |
| `k` / `↑` | Mover el cursor al archivo anterior; con foco en la vista previa, desplazar una línea. |
| `Espacio` | Ciclar el archivo bajo el cursor: `none → full → compressed → none`. |
| `Tab` | Alternar el foco entre Archivos y Vista previa. |
| `Enter` | Confirmar la inclusión de un archivo SQL marcado con `[!]` cuando hay una confirmación pendiente. |
| `Esc` | Cancelar una confirmación SQL pendiente. |
| `y` | Copiar el contexto Markdown sanitizado al portapapeles. Solo actúa si hay archivos seleccionados y ninguna confirmación SQL pendiente. |
| `q` / `Ctrl+C` | Salir limpiamente. |

Mientras hay una confirmación SQL pendiente, el resto de atajos de navegación y selección quedan bloqueados hasta pulsar `Enter` o `Esc`.

### Mensajes breves

- `Copiado correctamente.`
- `Copiado (N secretos ocultados).` (en singular, `Copiado (1 secreto ocultado).`)
- `No hay archivos seleccionados.`
- `No se pudo acceder al portapapeles.`
- `Confirmación requerida: archivo SQL.`

## Flujo de selección y SQL

Cada archivo empieza en modo `none`. `Espacio` avanza en el ciclo `none → full → compressed → none`; el contenido completo se toma de la lectura inicial y el comprimido se calcula bajo demanda.

Un archivo `.sql` que contenga dos o más apariciones de `INSERT INTO` (sin distinguir mayúsculas, espacios o saltos de línea) recibe el aviso `sql-data` y se muestra con `[!]`. Mientras no se confirme:

1. No puede incluirse mediante el ciclo normal.
2. `GenerateContext` rechaza el contexto si intentara incluirse sin confirmación.
3. La vista previa en modo excluido no muestra su contenido.

Al pulsar `Espacio` sobre él se abre la confirmación pendiente; `Enter` lo incluye en modo `full`, `Esc` la cancela. Si luego se cicla hasta `none`, la confirmación se revoca y se vuelve a pedir para incluirlo de nuevo.

## Formato Markdown generado

Solo se incluyen archivos seleccionados:

````markdown
# Project Context

## File Tree

- .env.example
- src/index.ts

## Files

### .env.example

```text
AWS_ACCESS_KEY_ID=[REDACTED_AWS_KEY]
```

### src/index.ts

```ts
export const apiKey = "[REDACTED_API_KEY]";
```
````

- El lenguaje del bloque se deriva de la extensión (`ts`, `tsx`, `js`, `python`, `sql`, `yaml`, etc.; `text` si no se reconoce).
- Si el contenido incluye secuencias de backticks, se usa un fence más largo para no romper el bloque.
- El documento completo se sanitiza una sola vez después de formatearlo y antes de calcular estadísticas o copiarlo.

## Arquitectura

Arquitectura hexagonal con composición manual en `src/index.tsx` y dependencias dirigidas hacia el dominio:

```text
src/
├── index.tsx                         # Composition root: adaptadores → puertos → casos de uso → TUI
├── domain/                           # Reglas puras, sin E/S ni dependencias externas
│   ├── entities/                     # FileEntry, ContextStats, ProjectContext
│   ├── policies/                     # SecurityPolicy, SqlDataHeuristic
│   ├── services/                     # MarkdownContextFormatter
│   └── value-objects/                # IncludeMode, TokenEstimate, SanitizationResult
├── application/
│   ├── ports/                        # FileScanner, Clipboard, ContentCompressor, ContentSanitizer
│   ├── errors/                       # Errores de casos de uso
│   └── use-cases/                    # ScanProject, SelectFiles, PreviewFile, GenerateContext, CopyContext
├── infrastructure/
│   ├── filesystem/                   # SecureFileReader, FastGlobScanner
│   ├── security/                     # SecretSanitizer
│   ├── compression/                  # BasicCompressor, TypeScriptSkeleton
│   └── clipboard/                    # ClipboardyAdapter
└── presentation/tui/                 # App, paneles, barra de estado, hooks y textos
```

Reglas de dependencia verificadas por pruebas estáticas:

- `domain` no importa ninguna otra capa ni módulos externos.
- `application` solo depende de `domain` y de sus propios puertos/errores.
- `infrastructure` implementa puertos de `application` y puede usar `domain`.
- `presentation` solo depende de `application`, `domain` y de sí misma; no importa infraestructura ni accede a archivos.
- Solo `ClipboardyAdapter` importa `clipboardy`.
- No se importan clientes de red ni `child_process` desde `src`.
- Todos los imports relativos usan la extensión `.js`.

### Casos de uso

| Caso de uso | Responsabilidad |
| --- | --- |
| `ScanProject` | Delegar el escaneo de solo lectura en el puerto `FileScanner`. |
| `SelectFiles` | Aplicar el ciclo de modos y la confirmación SQL sin mutar las entradas originales. |
| `PreviewFile` | Elegir/comprimir el contenido según el modo y sanitizarlo; en modo excluido devuelve solo un mensaje. |
| `GenerateContext` | Filtrar seleccionados, exigir SQL confirmado, elegir contenido, formatear Markdown, sanitizar el documento y calcular estadísticas. |
| `CopyContext` | Único caso de uso que escribe en `Clipboard`; primero obtiene el contexto de `GenerateContext` y entrega exclusivamente `context.markdown`. |

La TUI no tiene lógica de negocio ni conoce el contenido crudo: recibe `FilePreview` y `ContextStats` ya sanitizados/proyectados y llama a los casos de uso inyectados.

## Modelo de seguridad

### Alcance local y solo lectura

- Sin HTTP, telemetría, API externas ni ejecución de scripts del proyecto.
- El proyecto no se modifica: no hay escritura, borrado, creación de archivos ni cambio de permisos.
- La única escritura externa es el texto sanitizado en el portapapeles local.
- Los archivos se leen en memoria con un máximo de 512 KB por archivo.

### Lista negra obligatoria

`SecurityPolicy` se aplica en el escáner antes de `.gitignore` y antes de leer contenido; no puede desactivarse mediante `.gitignore` ni negociaciones. Bloquea:

- `.env` y `.env.*`, salvo el nombre exacto `.env.example`.
- `*.pem`, `*.key`, `*.p12`, `*.pfx`.
- `id_rsa`, `id_ed25519`.
- `credentials.json`, `serviceAccount*.json`.
- `.npmrc`, `.pypirc`, `kubeconfig`.
- `*.sql.gz`, `*.dump`, `*.bak`, `*.sqlite`, `*.sqlite3`, `*.db`, `*.log`.

`.env.example` puede escanearse, pero su contenido pasa por la misma sanitización obligatoria. También se bloquean descendientes de directorios cuyo nombre coincida con un patrón sensible (por ejemplo, `credentials.json/.env.example`).

### Escaneo

- `fast-glob` con `followSymbolicLinks: false`, `dot: true` y sin seguir enlaces.
- `.gitignore` de la raíz del proyecto leído de forma segura y aplicado con `ignore`.
- Exclusiones predeterminadas: `node_modules`, `.git`, `dist`, `build`, `coverage` y lockfiles habituales (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `Cargo.lock`, etc.).
- `BINARY_EXTENSIONS` como `Set` para descarte O(1) de extensiones binarias conocidas, además de su expansión de llaves en `ignore` de `fast-glob`.
- Archivos sin extensión: lectura de los primeros 512 bytes y descarte si contienen un byte NUL.
- Límite de tamaño de 512 KB (configurable en el adaptador).
- Los errores de un archivo individual (permisos, tamaño, cambio durante la lectura, ruta no confiable) se aíslan y ese archivo se omite; un fallo de raíz o de `.gitignore` falla de forma cerrada.

### Confinamiento de rutas

`SecureFileReader` combina varias capas de defensa y falla de forma cerrada:

1. Valida la raíz con `realpath` + `lstat` y exige que sea un directorio.
2. Rechaza rutas relativas vacías, con NUL, con `\`, absolutas, con componentes `.` o `..`, componentes vacíos o separadores duplicados.
3. Inspecciona cada componente con `lstat` y rechaza cualquier enlace simbólico, exigiendo directorios intermedios y un archivo regular final.
4. Resuelve `realpath` y comprueba contenimiento canónico dentro de la raíz.
5. Abre con `O_RDONLY | O_NOFOLLOW` cuando la plataforma lo soporta.
6. Compara `dev`/`ino` del descriptor con la inspección previa y revalida componentes y `realpath` después de abrir.
7. Detecta crecimiento o reducción durante la lectura comparando el tamaño de `fstat` con los bytes leídos.

### Sanitización

`SecretSanitizer` aplica reglas globales extensibles (`DEFAULT_REDACTION_RULES`) y cuenta cada coincidencia ocultada:

| Patrón | Reemplazo |
| --- | --- |
| `AKIA[0-9A-Z]{16}` | `[REDACTED_AWS_KEY]` |
| `sk-[a-zA-Z0-9_-]{20,}` | `[REDACTED_API_KEY]` |
| `ghp_[a-zA-Z0-9]{36,}` | `[REDACTED_GITHUB_TOKEN]` |
| Bloques PEM `-----BEGIN ... PRIVATE KEY----- ... -----END ... PRIVATE KEY-----` | `[REDACTED_PRIVATE_KEY]` |
| Cabecera PEM privada truncada o sin cierre | `[REDACTED_PRIVATE_KEY]` desde la cabecera hasta el final |
| Contraseña en `postgres://`, `postgresql://`, `mysql://`, `mongodb://` o `mongodb+srv://` | `[REDACTED_PASSWORD]` conservando esquema, usuario, host, puerto, base y parámetros |

Las reglas de conexión se ejecutan antes que las de tokens genéricos, de modo que una contraseña de URI que contenga otro patrón se cuenta y oculta una sola vez. Cada invocación crea sus propias expresiones globales para no compartir estado.

Tanto `PreviewFile` como `GenerateContext` reciben el sanitizador por inyección; no existe una ruta alternativa de vista previa o portapapeles sin sanitizar.

## Limitaciones honestas

- **La sanitización es basada en patrones, no un análisis semántico de secretos.** No detecta tokens arbitrarios, contraseñas sueltas, claves de formatos no listados ni secretos de alto valor que no coincidan con las reglas. La lista negra y la sanitización reducen el riesgo, pero no sustituyen la revisión del contexto antes de compartirlo.
- **La heurística SQL es textual.** Cuenta apariciones de `INSERT INTO` en archivos `.sql`; puede activarse con inserciones dentro de comentarios o cadenas y no detecta volcados con otra sintaxis o con menos de dos inserciones. Un archivo `.sql` sin `[!]` puede contener datos sensibles.
- **El compresor es un MVP heurístico.** Para TS/JS reemplaza cuerpos de funciones, métodos y arrow functions con bloque por `{ /* ... */ }`; si la estructura no se puede analizar de forma conservadora, devuelve el contenido original. No es un parser completo: puede no comprimir sintaxis compleja, decoradores, JSX poco habitual o expresiones fuera de declaraciones, y no garantiza preservar semántica. Para SVG genera solo una descripción con nombre, dimensiones y `viewBox`; para el resto devuelve el contenido sin cambios.
- **La estimación de tokens es aproximada:** `ceil(caracteres / 4)`. No corresponde al tokenizador exacto de ningún modelo; sirve para comparar órdenes de magnitud. El ahorro puede ser negativo si el texto comprimido ocupa más que el original.
- **Solo se lee el `.gitignore` de la raíz.** No se aplican `.gitignore` anidados, `.git/info/exclude` ni exclusiones globales de Git.
- **Queda una ventana TOCTOU residual.** Las APIs portables de Node no permiten abrir cada componente con `openat` relativo al descriptor anterior; se mitiga con `lstat` por componente, `O_NOFOLLOW`, `realpath`, comparación `dev`/`ino`, revalidación posterior a la apertura y comprobación de tamaño. Cualquier discrepancia observada falla de forma cerrada, pero no es una garantía atómica frente a un atacante local que modifique el árbol simultáneamente.
- **El portapapeles depende del entorno.** En Linux sin servidor gráfico o sin `xsel`/`wl-copy`, la copia falla y la TUI muestra `No se pudo acceder al portapapeles.`.
- **El acceso de lectura puede actualizar `atime`** según la configuración del sistema de archivos; la aplicación no escribe ni cambia contenido, metadatos de modificación ni permisos.

## Pruebas

```bash
npm test
```

La suite usa Vitest y directorios temporales aislados (`mkdtemp`) que se eliminan al terminar. Cubre, entre otros:

- Lista negra, excepción exacta `.env.example`, componentes de ruta sensibles y normalización de rutas.
- `.gitignore`, exclusiones predeterminadas, extensiones binarias, sniff de NUL en archivos sin extensión, límite de tamaño y errores por archivo.
- Rechazo de rutas absolutas, `..`, componentes no canónicos y enlaces simbólicos finales o intermedios.
- Heurística SQL y confirmación explícita antes de incluir o copiar.
- Sanitización de AWS, API keys, GitHub, PEM completos/truncados y URIs de PostgreSQL, MySQL y MongoDB, incluido el conteo de coincidencias.
- Compresión TS/JS y SVG, y conservación del original ante estructuras no reconocidas.
- Formato Markdown exacto, árbol, fences y lenguaje por extensión.
- Flujo de extremo a extremo con escáner, compresor y sanitizador reales y portapapeles simulado: solo se entrega el Markdown sanitizado y una instantánea del proyecto (contenido, tamaño, tipo, mtime y enlaces) queda idéntica antes y después.
- Arquitectura: dirección de dependencias, ausencia de clientes de red/`child_process`, confinamiento de `clipboardy` y extensión `.js` en imports relativos.

## Licencia

Distribuido bajo licencia [MIT](LICENSE). © 2026 Sollague.
