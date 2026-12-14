/**
 * ZenUML language server over stdio: `node dist/lsp/main.js --stdio`.
 */
import {
  createConnection,
  ProposedFeatures,
} from "vscode-languageserver/node.js";
import { startServer } from "./server";
import { workspaceFiles } from "./workspace";

startServer(createConnection(ProposedFeatures.all), workspaceFiles);
