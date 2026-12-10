/**
 * ZenUML language server over the published ANTLR parser. The Worker
 * (`worker.ts`) and stdio (`main.ts`) entries differ only in their connection.
 */
import {
  TextDocuments,
  DidChangeWatchedFilesNotification,
  FileChangeType,
  ResponseError,
  type Connection,
  type TextDocumentPositionParams,
  type Range,
  type Diagnostic,
} from "vscode-languageserver";
import { TextDocument } from "vscode-languageserver-textdocument";
import sequenceParser from "../../generated-parser/sequenceParser";
import { parse } from "../../parser/public";

type Ctx = any;
const P = sequenceParser as any;

// Rules with a name the editor can show, and where that name is.
const NAMED = new Map<unknown, (ctx: Ctx) => Ctx>([
  [P.GroupContext, (c) => c.name()],
  [P.ParticipantContext, (c) => c.name()],
  [P.LabelContext, (c) => c.name()],
  [P.EmojiContext, (c) => c.name()],
  [P.FromContext, (c) => c.name()],
  [P.ToContext, (c) => c.name()],
  [P.MethodNameContext, (c) => c.name()],
  [P.NamedParameterContext, (c) => c.getChild(0)],
  [P.DeclarationContext, (c) => c.getChild(1)],
]);

// Rules that only pass a child through, so an editor outline has no node for them.
const PASS_THROUGH = new Set([
  P.ProgContext,
  P.HeadContext,
  P.StatContext,
  P.NameContext,
  P.ParameterContext,
  P.ParticipantTypeContext,
  P.WidthContext,
  P.ConstructContext,
]);

/** Source offsets of a rule or a token; a rule recovered from nothing is empty. */
function offsets(node: Ctx): [number, number] {
  const [first, last] = node.symbol
    ? [node.symbol, node.symbol]
    : [node.start, node.stop];
  return [first.start, Math.max(first.start, (last?.stop ?? -1) + 1)];
}

interface DocumentSymbol {
  kind: 8;
  name: string;
  range: Range;
  selectionRange: Range;
  children?: DocumentSymbol[];
}

function analyse(doc: TextDocument) {
  const text = doc.getText();
  const { rootContext, errorDetails } = parse(text) as ReturnType<
    typeof parse
  > & { rootContext: Ctx };
  const positionAt = (offset: number) => {
    const { character, line } = doc.positionAt(offset);
    return { character, line };
  };
  const range = (node: Ctx): Range => {
    const [from, to] = offsets(node);
    // Some parser newline tokens stop after CR. A protocol range cannot
    // end between the two code units of a physical CRLF.
    const end = text[to - 1] === "\r" && text[to] === "\n" ? to + 1 : to;
    return { start: positionAt(from), end: positionAt(end) };
  };
  const named: { ctx: Ctx; name: Ctx; symbol: DocumentSymbol }[] = [];
  // Creation targets are completion names, not symbols.
  const constructs: string[] = [];
  const folds: Range[] = [];
  const symbolsOf = (ctx: Ctx): DocumentSymbol[] => {
    const whole = ctx.start && range(ctx);
    // A fold of three lines or more keeps a closing bracket visible.
    if (whole && !PASS_THROUGH.has(ctx.constructor)) {
      const { start, end } = whole;
      if (end.line - start.line > 1) {
        const last = /[})\]]$/.test(doc.getText(whole))
          ? positionAt(doc.offsetAt({ line: end.line, character: 0 }) - 1)
          : end;
        folds.push({ start, end: last });
      }
    }
    const children: DocumentSymbol[] = (ctx.children ?? []).flatMap(
      (child: Ctx) => (child.symbol ? [] : symbolsOf(child)),
    );
    if (!whole) return children;
    if (ctx instanceof P.ConstructContext) constructs.push(ctx.getText());
    const name = NAMED.get(ctx.constructor)?.(ctx);
    if (!name) return children;
    const symbol: DocumentSymbol = {
      kind: 8,
      name: name.getText(),
      range: whole,
      selectionRange: range(name),
      children: children.length ? children : undefined,
    };
    named.push({ ctx, name, symbol });
    return [symbol];
  };
  const symbols = symbolsOf(rootContext);
  const tokens = rootContext.parser.getTokenStream().tokens as Ctx[];
  const diagnostics: Diagnostic[] = errorDetails.map(
    ({ line, column, msg }) => {
      const token = tokens.find((t) => t.line === line && t.column === column);
      const start = positionAt(
        doc.offsetAt({ line: line - 1, character: column }),
      );
      return {
        severity: 1,
        range: token ? range({ symbol: token }) : { start, end: start },
        message: msg,
        data: { code: "parsing-error" },
        source: "zenuml",
      };
    },
  );
  const declared = new Set<string>();
  for (const participant of rootContext.head()?.participant() ?? []) {
    const name = participant.name();
    if (!name) continue;
    if (declared.has(name.getText())) {
      diagnostics.push({
        severity: 2,
        range: range(name),
        message: `Duplicate participant declaration: '${name.getText()}'.`,
        code: undefined,
        codeDescription: undefined,
        tags: undefined,
        relatedInformation: undefined,
        data: undefined,
        source: "zenuml",
      });
    }
    declared.add(name.getText());
  }
  return { symbols, named, constructs, folds, diagnostics };
}

const PARTICIPANT_RULES = new Set([
  P.GroupContext,
  P.ParticipantContext,
  P.FromContext,
  P.ToContext,
]);

function participantNames({
  named,
  constructs,
}: ReturnType<typeof analyse>) {
  const names = named
    .filter(({ ctx }) => PARTICIPANT_RULES.has(ctx.constructor))
    .map(({ symbol }) => symbol.name)
    .concat(constructs);
  return [...new Set(names)].sort();
}

function hoverText({ ctx, symbol }: ReturnType<typeof analyse>["named"][0]) {
  if (ctx instanceof P.ParticipantContext) {
    const type = ctx.participantType();
    const names = ctx.stereotype()?.name() ?? [];
    return `**Participant**${type ? ` \`${type.getText()}\`` : ""} \`${
      symbol.name
    }\`${names.length ? ` «${names.map((n: Ctx) => n.getText()).join(" ")}»` : ""}`;
  }
  if (ctx instanceof P.FromContext || ctx instanceof P.ToContext) {
    return `**Participant** \`${symbol.name}\``;
  }
  return undefined;
}

// Every query character in order, from the start of a word on: a camelCase or
// snake_case boundary starts one, as in the Langium workspace symbol search.
function fuzzy(query: string, text: string) {
  let matched = 0;
  let started = false;
  for (let i = 0; i < text.length && matched < query.length; i++) {
    if (text[i].toUpperCase() !== query[matched].toUpperCase()) continue;
    const [previous, current] = [text[i - 1] ?? "", text[i]];
    started ||=
      i === 0 ||
      (/[a-z]/.test(previous) && /[A-Z]/.test(current)) ||
      (previous === "_" && current !== "_");
    if (started) matched++;
  }
  return matched === query.length;
}

interface WorkspaceFiles {
  list(uri: string): Promise<string[]>;
  read(uri: string): Promise<string | undefined>;
}

export function startServer(connection: Connection, files?: WorkspaceFiles) {
  const documents = new TextDocuments<TextDocument>({
    create: TextDocument.create,
    update(document, changes, version) {
      for (const change of changes) {
        const next = TextDocument.update(document, [change], version);
        // Rebuild between changes as well: a deletion can join CR with LF,
        // which the library's incremental line table counts as two breaks.
        document = TextDocument.create(
          next.uri,
          next.languageId,
          version,
          next.getText(),
        );
      }
      return document;
    },
  });
  // Closing a buffer ends text sync, but its symbols remain in the workspace
  // until a watched-file notification refreshes or deletes the document.
  const indexed = new Map<string, TextDocument>();
  let workspaceFolders: string[] = [];
  let watchFiles = false;
  let workspaceReady = Promise.resolve();
  const updateWorkspace = (update: () => Promise<void>) => {
    workspaceReady = workspaceReady.then(update).catch((error: unknown) => {
      connection.console.error(String(error));
    });
  };
  const index = async (uri: string) => {
    const source = await files?.read(uri);
    const doc =
      documents.get(uri) ??
      (source === undefined
        ? undefined
        : TextDocument.create(uri, "zenuml", 0, source));
    if (doc) indexed.set(uri, doc);
    return doc;
  };
  // Index one result per document snapshot and version.
  const cache = new WeakMap<
    TextDocument,
    [number, ReturnType<typeof analyse>]
  >();
  const analysis = (uri: string) => {
    const doc = indexed.get(uri);
    if (!doc) return undefined;
    let entry = cache.get(doc);
    if (entry?.[0] !== doc.version)
      cache.set(doc, (entry = [doc.version, analyse(doc)]));
    return { doc, ...entry[1] };
  };
  // A document whose analysis throws gets one diagnostic that says so, so its
  // earlier diagnostics do not stay on screen; requests for it still fail.
  const diagnosticsOf = (uri: string): Diagnostic[] => {
    try {
      return analysis(uri)!.diagnostics;
    } catch (error) {
      const start = { line: 0, character: 0 };
      return [
        {
          severity: 1,
          range: { start, end: start },
          message: `Analysis failed: ${error instanceof Error ? error.message : String(error)}`,
          source: "zenuml",
        },
      ];
    }
  };
  const documentAnalysis = (uri: string) => {
    const result = analysis(uri);
    if (!result)
      throw new ResponseError(-32802, `No document found for URI: ${uri}`);
    return result;
  };
  // Navigation may select the preceding name at its right edge. Hover uses
  // the actual token under the cursor, including when that token is punctuation.
  const nameAt = (
    uri: string,
    position: { line: number; character: number },
    includeWordEnd = true,
  ) => {
    const found = documentAnalysis(uri);
    let offset = found.doc.offsetAt(position);
    if (
      includeWordEnd &&
      offset > 0 &&
      !/[\w\p{L}]/u.test(found.doc.getText().charAt(offset))
    )
      offset--;
    return found.named.find(({ name }) => {
      const [from, to] = offsets(name);
      return from <= offset && offset < to;
    });
  };

  // Keep the original capability shape. The Worker preserves undefined fields.
  connection.onInitialize((params) => {
    workspaceFolders = params.workspaceFolders?.map(({ uri }) => uri) ?? [];
    watchFiles =
      !!params.capabilities.workspace?.didChangeWatchedFiles
        ?.dynamicRegistration;
    return {
      capabilities: {
        workspace: {
          workspaceFolders: { supported: true },
          fileOperations: undefined,
        },
        executeCommandProvider: undefined,
        textDocumentSync: {
          change: 2,
          openClose: true,
          save: false,
          willSave: false,
          willSaveWaitUntil: false,
        },
        completionProvider: {
          allCommitCharacters: undefined,
          triggerCharacters: undefined,
        },
        referencesProvider: true,
        documentSymbolProvider: true,
        definitionProvider: true,
        typeDefinitionProvider: false,
        documentHighlightProvider: true,
        codeActionProvider: false,
        documentFormattingProvider: false,
        documentRangeFormattingProvider: false,
        documentOnTypeFormattingProvider: undefined,
        foldingRangeProvider: true,
        hoverProvider: true,
        renameProvider: { prepareProvider: true },
        semanticTokensProvider: undefined,
        signatureHelpProvider: undefined,
        implementationProvider: false,
        callHierarchyProvider: undefined,
        typeHierarchyProvider: undefined,
        documentLinkProvider: undefined,
        codeLensProvider: undefined,
        declarationProvider: false,
        inlayHintProvider: undefined,
        workspaceSymbolProvider: { resolveProvider: false },
      },
    };
  });
  connection.onInitialized(() => {
    if (watchFiles)
      void connection.client.register(DidChangeWatchedFilesNotification.type, {
        watchers: [{ globPattern: "**/*" }],
      });
    if (files)
      updateWorkspace(async () => {
        const uris = (
          await Promise.all(workspaceFolders.map(files.list))
        ).flat();
        for (const uri of new Set(uris))
          if (!indexed.has(uri)) await index(uri);
      });
  });
  connection.onDidChangeWatchedFiles(({ changes }) => {
    updateWorkspace(async () => {
      for (const { uri, type } of changes) {
        if (type === FileChangeType.Deleted) {
          indexed.delete(uri);
          connection.sendDiagnostics({ uri, diagnostics: [] });
        } else if (await index(uri)) {
          connection.sendDiagnostics({
            uri,
            diagnostics: diagnosticsOf(uri),
          });
        }
      }
    });
  });
  documents.onDidChangeContent(({ document }) => {
    // Langium replaces the old index record, moving this document to the end.
    indexed.delete(document.uri);
    indexed.set(document.uri, document);
    connection.sendDiagnostics({
      uri: document.uri,
      diagnostics: diagnosticsOf(document.uri),
    });
  });
  connection.onCompletion(({ textDocument }) => ({
    items: participantNames(documentAnalysis(textDocument.uri)).map(
      (name) => ({
        label: name,
        kind: 6,
        detail: "participant",
        sortText: `0_${name}`,
      }),
    ),
    isIncomplete: true,
  }));
  connection.onHover(({ textDocument, position }) => {
    const found = nameAt(textDocument.uri, position, false);
    const value = found && hoverText(found);
    return value ? { contents: { kind: "markdown", value } } : null;
  });
  connection.onDocumentSymbol(
    ({ textDocument }) => documentAnalysis(textDocument.uri).symbols,
  );
  connection.onFoldingRanges(({ textDocument }) =>
    documentAnalysis(textDocument.uri).folds.map(({ start, end }) => ({
      startLine: start.line,
      endLine: end.line,
      startCharacter: start.character,
      endCharacter: end.character,
    })),
  );
  connection.onDefinition(({ textDocument, position }) => {
    const found = nameAt(textDocument.uri, position);
    return found
      ? [
          {
            targetUri: textDocument.uri,
            targetRange: found.symbol.range,
            targetSelectionRange: found.symbol.selectionRange,
            originSelectionRange: found.symbol.selectionRange,
          },
        ]
      : null;
  });
  // Names are plain text, not references: each name refers only to itself.
  const self = ({ textDocument, position }: TextDocumentPositionParams) =>
    nameAt(textDocument.uri, position)?.symbol.selectionRange;
  connection.onReferences((params) => {
    const range = self(params);
    return range && params.context.includeDeclaration
      ? [{ uri: params.textDocument.uri, range }]
      : [];
  });
  connection.onDocumentHighlight((params) => {
    const range = self(params);
    return range ? [{ range }] : [];
  });
  connection.onPrepareRename((params) => self(params) ?? null);
  connection.onRenameRequest((params) => {
    const range = self(params);
    if (!range) return null;
    const edit = [{ range, newText: params.newName }];
    return { changes: { [params.textDocument.uri]: edit } };
  });
  // Participants and groups in the workspace, by fuzzy name.
  connection.onWorkspaceSymbol(async ({ query }) => {
    await workspaceReady;
    return [...indexed.keys()].flatMap((uri) => {
      let found;
      try {
        found = analysis(uri)!;
      } catch {
        return []; // one document that cannot be analysed hides only itself
      }
      return found.named
        .filter(
          ({ ctx, symbol }) =>
            ctx.parentCtx instanceof P.HeadContext && fuzzy(query, symbol.name),
        )
        .map(({ symbol: { kind, name, selectionRange: range } }) => ({
          kind,
          name,
          location: { range, uri },
        }));
    });
  });
  documents.listen(connection);
  connection.listen();
}
