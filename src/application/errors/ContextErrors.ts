export class NoFilesSelectedError extends Error {
  constructor() {
    super("No hay archivos seleccionados.");
    this.name = "NoFilesSelectedError";
  }
}

export class UnconfirmedSqlFileError extends Error {
  constructor(readonly path: string) {
    super(`Confirmación requerida antes de incluir el archivo SQL: ${path}`);
    this.name = "UnconfirmedSqlFileError";
  }
}

export class UnknownSelectionPathError extends Error {
  constructor(readonly path: string) {
    super(`El archivo no pertenece al conjunto escaneado: ${path}`);
    this.name = "UnknownSelectionPathError";
  }
}

export class ClipboardUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super("No se pudo acceder al portapapeles.", options);
    this.name = "ClipboardUnavailableError";
  }
}

export class ContextFileExistsError extends Error {
  constructor(readonly fileName: string) {
    super(`El archivo ya existe: ${fileName}`);
    this.name = "ContextFileExistsError";
  }
}

export class UnsafeContextDestinationError extends Error {
  constructor(readonly fileName: string, options?: ErrorOptions) {
    super(`Destino de guardado no seguro: ${fileName}`, options);
    this.name = "UnsafeContextDestinationError";
  }
}

export class ContextFileWriteError extends Error {
  constructor(options?: ErrorOptions) {
    super("No se pudo guardar el contexto en el archivo del proyecto.", options);
    this.name = "ContextFileWriteError";
  }
}
