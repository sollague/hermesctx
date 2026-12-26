import type { FileEntry } from "../../domain/entities/FileEntry.js";
import type { FileScanner } from "../ports/FileScanner.js";

export class ScanProject {
  constructor(private readonly fileScanner: FileScanner) {}

  execute(rootDir: string): Promise<FileEntry[]> {
    return this.fileScanner.scan(rootDir);
  }
}
