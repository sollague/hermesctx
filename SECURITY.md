# Política de seguridad

`hermesctx` lee código fuente local y puede generar contexto con información sensible. Aplica una lista negra obligatoria, confinamiento de rutas y sanitización por patrones, pero esas medidas no sustituyen la revisión humana antes de compartir el resultado.

## Versiones compatibles

Las correcciones de seguridad se publican en la última versión menor disponible en npm. Si el problema afecta también a versiones anteriores, se indicará en el aviso o en las notas de la versión.

## Cómo reportar una vulnerabilidad

No abras un issue público con detalles explotables ni incluyas secretos reales, datos personales o contenido de terceros.

Usa el aviso privado de seguridad de GitHub en https://github.com/sollague/hermesctx/security/advisories/new si está habilitado en el repositorio o, como alternativa, escribe a `asollague@gmail.com`.

Incluye, cuando sea posible:

- Versión de `hermesctx`, sistema operativo y versión de Node.js.
- Descripción del problema y su impacto.
- Pasos mínimos para reproducirlo, con datos ficticios.
- Propuesta de corrección, si la tienes.

## Alcance

Se consideran vulnerabilidades los fallos que puedan romper las garantías documentadas, por ejemplo:

- Lectura o escritura fuera de la raíz del proyecto, incluidos enlaces simbólicos y rutas no canónicas.
- Exposición de archivos bloqueados por la lista negra o de secretos que la sanitización debería ocultar.
- Escritura no solicitada, sobrescritura sin confirmación o modificación de archivos distintos de `hermesctx-context.md`.
- Ejecución de código o comandos del proyecto escaneado.
- Inclusión de secretos reales o archivos de desarrollo en el paquete npm publicado.

Quedan fuera del alcance las limitaciones ya documentadas en el README, como la sanitización basada en patrones, la heurística SQL textual, el compresor heurístico o la ventana TOCTOU residual descrita para las APIs portables de Node.js.

## Divulgación

El mantenedor intentará confirmar la recepción y coordinar una corrección y una fecha de divulgación razonables según la gravedad. Este proyecto no ofrece un acuerdo de nivel de servicio ni recompensas económicas.
