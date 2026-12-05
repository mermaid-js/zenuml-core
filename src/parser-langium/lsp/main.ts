/**
 * ZenUML language server over stdio: `node dist/lsp/main.js --stdio`.
 */
import {
  createConnection,
  ProposedFeatures,
} from "vscode-languageserver/node.js";
import { startServer } from "./server";

startServer(createConnection(ProposedFeatures.all));
