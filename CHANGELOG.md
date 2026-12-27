# Historial de cambios

Todas las fechas usan el formato `YYYY-MM-DD`.

## [0.2.0] - 2026-12-27

### Añadido

- Filtro de archivos por nombre y ruta relativa, sin distinguir mayúsculas, con navegación mediante `↑`/`↓` y conservación de la selección de archivos ocultos.
- Guardado del contexto sanitizado en `hermesctx-context.md` dentro de la raíz del proyecto mediante `Ctrl+S`, con confirmación explícita `Enter`/`Esc` antes de sobrescribir.
- Exclusión automática de `hermesctx-context.md` del escaneo y de Git.
- Escritor de archivo confinado a la raíz, con rechazo de enlaces simbólicos, directorios y destinos no regulares.
- Paquete npm público con compilación a `dist/`, comando global `hermesctx` y entrada ejecutable con shebang.
- Integración continua en GitHub Actions para Node 20, 22 y 24 con typecheck, pruebas, build, revisión del tarball e instalación global de prueba.
- Política de seguridad en `SECURITY.md`.

### Cambiado

- El atajo de guardado es `Ctrl+S`; la tecla `s` normal se escribe en el filtro cuando el foco está en Archivos.
- `npm start` ejecuta el JavaScript compilado (`node dist/index.js`); `npm run dev` mantiene el flujo de desarrollo con `tsx`.
- El paquete npm incluye solo `dist/`, `README.md`, `LICENSE`, `SECURITY.md`, el logo usado por el README y `package.json`.

### Corregido

- `hermesctx-context.md` publicado por error en `develop` deja de estar rastreado y queda ignorado por Git.

### Verificación

- `npm run typecheck` correcto.
- `npm test`: 14 archivos, 153 pruebas aprobadas.
- `npm run build` correcto.
- `npm pack --dry-run` y validación de instalación global del tarball desde otra aplicación.

## [0.1.0] - 2026-12-26

### Añadido

- Versión inicial de la TUI local para escanear proyectos en modo de solo lectura, seleccionar archivos completos o comprimidos, previsualizar contenido sanitizado y copiar contexto Markdown al portapapeles.
- Lista negra de archivos sensibles, sanitización de secretos conocidos, confirmación explícita para posibles volcados SQL y arquitectura hexagonal con pruebas automatizadas.
- Licencia MIT, metadatos del paquete y logotipo vectorial.
