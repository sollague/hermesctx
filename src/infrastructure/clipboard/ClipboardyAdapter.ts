import clipboardy from "clipboardy";
import type { Clipboard } from "../../application/ports/Clipboard.js";

/** Adaptador del portapapeles local. No conoce el dominio ni sanitiza. */
export class ClipboardyAdapter implements Clipboard {
  async writeText(text: string): Promise<void> {
    await clipboardy.write(text);
  }
}
