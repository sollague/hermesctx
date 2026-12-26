/** Contrato para entregar texto al portapapeles local del usuario. */
export interface Clipboard {
  writeText(text: string): Promise<void>;
}
