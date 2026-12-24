/**
 * ZenUML language server in a browser Web Worker: no backend process.
 * Build: `bun run build:lsp:worker` → `dist/lsp/zenuml-server.worker.js`.
 */
import {
  BrowserMessageReader,
  BrowserMessageWriter,
  createConnection,
} from "vscode-languageserver/browser.js";
import { startServer } from "./server";

startServer(
  createConnection(
    new BrowserMessageReader(self as unknown as Worker),
    new BrowserMessageWriter(self as unknown as Worker),
  ),
);
