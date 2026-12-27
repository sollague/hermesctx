#!/usr/bin/env node
import React from "react";
import { render } from "ink";
import { ClipboardyAdapter } from "./infrastructure/clipboard/ClipboardyAdapter.js";
import { BasicCompressor } from "./infrastructure/compression/BasicCompressor.js";
import { FastGlobScanner } from "./infrastructure/filesystem/FastGlobScanner.js";
import { SecureContextWriter } from "./infrastructure/filesystem/SecureContextWriter.js";
import { SecretSanitizer } from "./infrastructure/security/SecretSanitizer.js";
import { CopyContext } from "./application/use-cases/CopyContext.js";
import { GenerateContext } from "./application/use-cases/GenerateContext.js";
import { PreviewFile } from "./application/use-cases/PreviewFile.js";
import { SaveContext } from "./application/use-cases/SaveContext.js";
import { ScanProject } from "./application/use-cases/ScanProject.js";
import { SelectFiles } from "./application/use-cases/SelectFiles.js";
import { App } from "./presentation/tui/App.js";

// Composición manual: infraestructura -> puertos -> casos de uso -> TUI.
const scanner = new FastGlobScanner();
const compressor = new BasicCompressor();
const sanitizer = new SecretSanitizer();
const clipboard = new ClipboardyAdapter();
const contextWriter = new SecureContextWriter();

const scanProject = new ScanProject(scanner);
const selectFiles = new SelectFiles();
const previewFile = new PreviewFile(compressor, sanitizer);
const generateContext = new GenerateContext(compressor, sanitizer);
const copyContext = new CopyContext(generateContext, clipboard);
const saveContext = new SaveContext(generateContext, contextWriter);

render(
  <App
    rootDir={process.cwd()}
    scanProject={scanProject}
    selectFiles={selectFiles}
    previewFile={previewFile}
    generateContext={generateContext}
    copyContext={copyContext}
    saveContext={saveContext}
  />,
  { exitOnCtrlC: false },
);
