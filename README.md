<p align="center">
  <img src="docs/assets/hermesctx-logo.svg" alt="hermesctx: contexto local y sanitizado para LLMs" width="520">
</p>

# hermesctx

[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/sollague/hermesctx/actions/workflows/ci.yml/badge.svg)](https://github.com/sollague/hermesctx/actions/workflows/ci.yml)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Vitest](https://img.shields.io/badge/tests-153%20passing-brightgreen.svg)](#pruebas)

Herramienta local de línea de comandos y TUI para inspeccionar un proyecto, elegir qué archivos incluir (completos o comprimidos) y generar un documento Markdown sanitizado listo para pegar como contexto en un LLM o guardar como archivo `hermesctx-context.md` dentro del proyecto.

El principio de diseño es **seguro por defecto**: el proyecto se escanea en modo de solo lectura, los archivos sensibles se bloquean antes de leerlos, todo secreto conocido se oculta y solo existen dos salidas: el texto sanitizado enviado al portapapeles local o, de forma deliberada con `Ctrl+S`, el archivo `hermesctx-context.md` en la raíz del proyecto.

## Requisitos e instalación

- Node.js `>= 20` (CI cubre Node 20, 22 y 24 en Linux).
- npm.
- Portapapeles del sistema disponible para `clipboardy` (en Linux, `xsel` o `wl-copy`, con servidor X11/Wayland activo).

### Instalación global desde npm

```bash
npm install --global hermesctx
```

Esto instala el comando `hermesctx` en el `PATH`.

### Desde el repositorio (desarrollo)

```bash
npm install
npm run dev
```

Para compilar a JavaScript y ejecutar la versión compilada:

```bash
npm run build
npm start
```

El paquete npm contiene el JavaScript compilado en `dist/` (con `dist/index.js` como comando ejecutable), `README.md`, `LICENSE`, `SECURITY.md` y el logo usado por este README. No incluye `src/`, `tests/`, `.agents/` ni archivos locales.

## Uso

Entra en la raíz de la aplicación que quieres analizar y ejecuta el comando instalado:

```bash
cd /ruta/a/mi-aplicacion
hermesctx
```

La raíz escaneada es el directorio de trabajo actual (`process.cwd()`). No se acepta una ruta arbitraria por parámetro.

Durante el desarrollo dentro de este repositorio:

```bash
npm run dev
# o directamente
npx tsx src/index.tsx
```

Comprobaciones de calidad:

```bash
npm run typecheck
npm test
npm run build
npm pack --dry-run
```

`npm pack` compila automáticamente mediante `prepack`; `npm publish` ejecuta además `prepublishOnly` (typecheck y pruebas). La integración continua repite estas comprobaciones en Node 20, 22 y 24 e instala el tarball generado en un prefijo temporal para verificar el comando global.

## Interfaz

| Panel | Contenido |
| --- | --- |
| Archivos (izquierda) | Todos los archivos compatibles con `[ ]` excluido, `[x]` completo, `[~]` comprimido y `[!]` en amarillo para posibles volcados SQL. Incluye un filtro por nombre o ruta relativa. |
| Vista previa (derecha) | Contenido sanitizado del archivo bajo el cursor según su modo. En modo excluido solo muestra un mensaje informativo. |
| Resumen (inferior) | Totales, seleccionados, completos, comprimidos, tokens originales y de salida, ahorro porcentual, secretos ocultados, foco actual y atajos disponibles. |

### Filtro de archivos

Con el foco en Archivos, escribe directamente para filtrar la lista en tiempo real. La búsqueda:

- Coincide parcialmente con el **nombre** del archivo o con su **ruta relativa** (`users`, `src/lib/`, `App.tsx`).
- No distingue mayúsculas de minúsculas.
- Se edita con `Backspace` y se limpia con `Esc`.
- Conserva la selección de los archivos aunque queden ocultos por el filtro; al copiar se incluyen todos los seleccionados, no solo los visibles.
- Reinicia el cursor al primer resultado de cada búsqueda.

Mientras el filtro tiene texto y el foco está en Archivos, las letras se añaden al filtro (incluidas `y` y `q`). Para copiar en ese estado, pulsa `Tab` y luego `y`; para guardar, usa `Ctrl+S`, que funciona con cualquier foco y aunque el filtro tenga texto; para salir, `Ctrl+C` o `Esc` y después `q`. Con el filtro vacío, `y` y `q` funcionan como atajos normales; si necesitas empezar una búsqueda por esas letras, usa Mayús (`Y`/`Q`), ya que el filtro no distingue mayúsculas.

### Guardar el contexto en el proyecto

Pulsa `Ctrl+S` para guardar el contexto en `hermesctx-context.md`, en la raíz del proyecto escaneado. Funciona con cualquier foco y aunque el filtro tenga texto. El archivo contiene exactamente el mismo Markdown sanitizado que se copiaría al portapapeles: solo los archivos seleccionados, en modo completo o comprimido, tras pasar por la sanitización obligatoria.

- Si `hermesctx-context.md` ya existe, se pide confirmación explícita: `Enter` sobrescribe y `Esc` cancela. Si se cancela, el archivo existente no se modifica.
- El destino debe ser un archivo regular. Se rechazan enlaces simbólicos, directorios y otros tipos, incluso al confirmar la sobrescritura.
- El nombre del archivo es fijo; no se aceptan rutas arbitrarias.
- Si la escritura falla, no se informa éxito y se muestra un mensaje de error.
- `hermesctx-context.md` queda excluido del escaneo aunque `.gitignore` no lo excluya, para que no se incorpore a sí mismo en futuras generaciones.
- `AGENTS.md` no se modifica ni se genera: el Markdown es contexto del proyecto, no instrucciones para el agente. Para que un agente lo use, pídele explícitamente que lea `hermesctx-context.md`; regenéralo cuando el proyecto cambie, porque puede quedar desactualizado.

### Atajos

| Tecla | Acción |
| --- | --- |
| `↑` / `↓` | Mover el cursor al archivo anterior/siguiente en la lista filtrada; con foco en la vista previa, desplazar una línea. |
| `Escribir` | Con foco en Archivos, añadir caracteres al filtro. |
| `Backspace` | Borrar el último carácter del filtro. |
| `Espacio` | Ciclar el archivo bajo el cursor: `none → full → compressed → none`. |
| `Tab` | Alternar el foco entre Archivos y Vista previa. |
| `Enter` | Confirmar la inclusión de un archivo SQL marcado con `[!]` o la sobrescritura de `hermesctx-context.md` cuando hay una confirmación pendiente. |
| `Esc` | Limpiar el filtro; cancelar una confirmación SQL o de sobrescritura pendiente. |
| `Ctrl+S` | Guardar el contexto Markdown sanitizado en `hermesctx-context.md` en la raíz del proyecto. Funciona con cualquier foco y aunque el filtro tenga texto. Solo actúa si hay archivos seleccionados y ninguna confirmación pendiente. |
| `y` | Copiar el contexto Markdown sanitizado al portapapeles. Solo actúa si hay archivos seleccionados y ninguna confirmación SQL pendiente. Con filtro no vacío y foco en Archivos se escribe en el filtro (ver arriba). |
| `q` / `Ctrl+C` | Salir limpiamente. `Ctrl+C` sale siempre; `q` se escribe en el filtro si hay texto y foco en Archivos. |

Mientras hay una confirmación SQL o de sobrescritura pendiente, el resto de atajos de navegación, selección, copia y guardado quedan bloqueados hasta pulsar `Enter` o `Esc` (o salir con `q`/`Ctrl+C`).

### Mensajes breves

- `Copiado correctamente.`
- `Copiado (N secretos ocultados).` (en singular, `Copiado (1 secreto ocultado).`)
- `No hay archivos seleccionados.`
- `No se pudo acceder al portapapeles.`
- `Confirmación requerida: archivo SQL.`
- `Contexto guardado en hermesctx-context.md.`
- `No se pudo guardar el contexto en hermesctx-context.md.`
- `No se pudo guardar: hermesctx-context.md no es un archivo regular seguro.`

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
- El documento completo se sanitiza una sola vez después de formatearlo y antes de calcular estadísticas, copiarlo o guardarlo.

## Arquitectura

Arquitectura hexagonal con composición manual en `src/index.tsx` y dependencias dirigidas hacia el dominio:

```text
src/
├── index.tsx                         # Composition root y entrada CLI (shebang); compila a dist/index.js
├── domain/                           # Reglas puras, sin E/S ni dependencias externas
│   ├── entities/                     # FileEntry, ContextStats, ProjectContext
│   ├── policies/                     # SecurityPolicy, SqlDataHeuristic
│   ├── services/                     # MarkdownContextFormatter
│   └── value-objects/                # IncludeMode, TokenEstimate, SanitizationResult
├── application/
│   ├── ports/                        # FileScanner, Clipboard, ContextFileWriter, ContentCompressor, ContentSanitizer
│   ├── errors/                       # Errores de casos de uso
│   └── use-cases/                    # ScanProject, SelectFiles, PreviewFile, GenerateContext, CopyContext, SaveContext
├── infrastructure/
│   ├── filesystem/                   # SecureFileReader, SecureContextWriter, FastGlobScanner
│   ├── security/                     # SecretSanitizer
│   ├── compression/                  # BasicCompressor, TypeScriptSkeleton
│   └── clipboard/                    # ClipboardyAdapter
└── presentation/tui/                 # App, paneles, barra de estado, hooks y textos
```

`npm run build` usa `tsconfig.build.json` para compilar `src/` a `dist/` con TypeScript estricto, ESM y JSX; `dist/index.js` conserva el shebang y es el `bin` declarado en `package.json`.

Reglas de dependencia verificadas por pruebas estáticas:

- `domain` no importa ninguna otra capa ni módulos externos.
- `application` solo depende de `domain` y de sus propios puertos/errores.
- `infrastructure` implementa puertos de `application` y puede usar `domain`.
- `presentation` solo depende de `application`, `domain` y de sí misma; no importa infraestructura ni accede a archivos.
- Solo `ClipboardyAdapter` importa `clipboardy`.
- Las operaciones de escritura en el sistema de archivos quedan confinadas a `SecureContextWriter`.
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
| `SaveContext` | Único caso de uso que escribe en el proyecto; obtiene el contexto de `GenerateContext` y lo guarda mediante `ContextFileWriter` en el nombre fijo `hermesctx-context.md`. |

La TUI no tiene lógica de negocio ni conoce el contenido crudo: recibe `FilePreview` y `ContextStats` ya sanitizados/proyectados y llama a los casos de uso inyectados.

## Modelo de seguridad

### Alcance local y escritura acotada

- Sin HTTP, telemetría, API externas ni ejecución de scripts del proyecto.
- El escaneo, la vista previa y la copia no modifican el proyecto: no hay escritura, borrado, creación de archivos ni cambio de permisos.
- La única escritura dentro del proyecto es la acción deliberada `Ctrl+S`, que crea o reemplaza `hermesctx-context.md` en la raíz con el Markdown ya sanitizado. Si el archivo existe, exige confirmación explícita.
- La otra escritura externa es el texto sanitizado en el portapapeles local mediante `CopyContext`.
- `SecureContextWriter` valida la raíz canónica, usa un nombre fijo, rechaza symlinks, directorios y archivos no regulares, y abre con `O_NOFOLLOW` (cuando la plataforma lo soporta) sin rutas arbitrarias.
- El archivo generado `hermesctx-context.md` queda siempre excluido del escaneo.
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
- `hermesctx-context.md` en la raíz se excluye siempre, aunque no aparezca en `.gitignore`.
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

Tanto `PreviewFile` como `GenerateContext` reciben el sanitizador por inyección; no existe una ruta alternativa de vista previa, portapapeles o guardado en archivo sin sanitizar. `SaveContext` reutiliza `GenerateContext` y solo puede escribir el Markdown devuelto por él.

## Limitaciones honestas

- **La sanitización es basada en patrones, no un análisis semántico de secretos.** No detecta tokens arbitrarios, contraseñas sueltas, claves de formatos no listados ni secretos de alto valor que no coincidan con las reglas. La lista negra y la sanitización reducen el riesgo, pero no sustituyen la revisión del contexto antes de compartirlo.
- **La heurística SQL es textual.** Cuenta apariciones de `INSERT INTO` en archivos `.sql`; puede activarse con inserciones dentro de comentarios o cadenas y no detecta volcados con otra sintaxis o con menos de dos inserciones. Un archivo `.sql` sin `[!]` puede contener datos sensibles.
- **El compresor es un MVP heurístico.** Para TS/JS reemplaza cuerpos de funciones, métodos y arrow functions con bloque por `{ /* ... */ }`; si la estructura no se puede analizar de forma conservadora, devuelve el contenido original. No es un parser completo: puede no comprimir sintaxis compleja, decoradores, JSX poco habitual o expresiones fuera de declaraciones, y no garantiza preservar semántica. Para SVG genera solo una descripción con nombre, dimensiones y `viewBox`; para el resto devuelve el contenido sin cambios.
- **La estimación de tokens es aproximada:** `ceil(caracteres / 4)`. No corresponde al tokenizador exacto de ningún modelo; sirve para comparar órdenes de magnitud. El ahorro puede ser negativo si el texto comprimido ocupa más que el original.
- **Solo se lee el `.gitignore` de la raíz.** No se aplican `.gitignore` anidados, `.git/info/exclude` ni exclusiones globales de Git.
- **Queda una ventana TOCTOU residual.** Las APIs portables de Node no permiten abrir cada componente con `openat` relativo al descriptor anterior; se mitiga con `lstat` por componente, `O_NOFOLLOW`, `realpath`, comparación `dev`/`ino`, revalidación posterior a la apertura y comprobación de tamaño. Cualquier discrepancia observada falla de forma cerrada, pero no es una garantía atómica frente a un atacante local que modifique el árbol simultáneamente.
- **El portapapeles depende del entorno.** En Linux sin servidor gráfico o sin `xsel`/`wl-copy`, la copia falla y la TUI muestra `No se pudo acceder al portapapeles.`.
- **El archivo guardado puede quedar desactualizado.** `hermesctx-context.md` es una instantánea del momento de guardado; hay que regenerarlo cuando cambie el proyecto. Los agentes no lo leen automáticamente salvo que se les pida o se configure su archivo de instrucciones (que `hermesctx` no modifica).
- **El archivo guardado no es atómico frente a fallos de escritura.** La escritura se realiza directamente sobre `hermesctx-context.md`; si el sistema de archivos falla a mitad, puede quedar un archivo incompleto, pero nunca se informa éxito.
- **La escritura tiene una ventana TOCTOU residual.** Además de las mitigaciones de lectura (`O_NOFOLLOW`, `lstat`, comparación `dev`/`ino`), el escritor revalida el destino antes de truncar y escribir, pero las APIs portables de Node no ofrecen una garantía atómica frente a un atacante local que sustituya el archivo simultáneamente.
- **El acceso de lectura puede actualizar `atime`** según la configuración del sistema de archivos; salvo la acción explícita `Ctrl+S` sobre `hermesctx-context.md`, la aplicación no escribe ni cambia contenido, metadatos de modificación ni permisos.
- **Compatibilidad de plataformas:** el flujo automatizado y la validación del paquete se ejecutan en Linux. macOS y Windows no están verificados en CI; pueden funcionar gracias a Node.js, Ink y `clipboardy`, pero no se garantiza su comportamiento hasta probarlos explícitamente.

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
- Filtro de archivos por nombre y ruta relativa, sin distinguir mayúsculas, conservando el orden y sin mutar la lista original.
- Guardado del contexto: Markdown sanitizado exacto, solo archivos seleccionados, sin escritura si falta selección o confirmación SQL, confirmación de sobrescritura, rechazo de symlink/directorio y errores de escritura.
- Flujo de extremo a extremo con escáner, compresor y sanitizador reales y portapapeles simulado: solo se entrega el Markdown sanitizado y una instantánea del proyecto (contenido, tamaño, tipo, mtime y enlaces) queda idéntica antes y después.
- Guardado de extremo a extremo: solo cambia `hermesctx-context.md`, el archivo coincide con `GenerateContext`, se conserva el contenido previo si no se confirma la sobrescritura y el archivo generado queda excluido de un nuevo escaneo.
- Arquitectura: dirección de dependencias, ausencia de clientes de red/`child_process`, confinamiento de `clipboardy`, operaciones de escritura limitadas a `SecureContextWriter` y extensión `.js` en imports relativos.

La CI de GitHub Actions ejecuta `typecheck`, pruebas, compilación y `npm pack --dry-run` en Node 20, 22 y 24, y comprueba que el tarball se instala globalmente con un comando `hermesctx` ejecutable.

## Historial de cambios

Consulta [CHANGELOG.md](CHANGELOG.md) para las notas de cada versión.

## Soporte

- Errores y mejoras: [GitHub Issues](https://github.com/sollague/hermesctx/issues).
- Vulnerabilidades: no uses un issue público; sigue la [política de seguridad](SECURITY.md).
- El proyecto se distribuye bajo licencia MIT y sin compromiso de soporte ni respuesta inmediata. Las correcciones se publican como nuevas versiones en npm.

## Licencia

Distribuido bajo licencia [MIT](LICENSE). © 2026 Sollague.
