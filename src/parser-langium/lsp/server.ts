/**
 * ZenUML language server over the published ANTLR parser. The Worker
 * (`worker.ts`) and stdio (`main.ts`) entries differ only in their connection.
 */
import {
  TextDocuments,
  type Connection,
  type Range,
} from "vscode-languageserver";
import { TextDocument } from "vscode-languageserver-textdocument";
import sequenceParser from "../../generated-parser/sequenceParser";
import { parse } from "../../parser/index";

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

// Editors built against the Langium server read every `\r` and every `\n` as a
// line break, so a CRLF line counts twice in the ranges the server sends.
function positionAt(text: string, offset: number) {
  const before = text.slice(0, offset);
  const lineStart = Math.max(
    before.lastIndexOf("\n"),
    before.lastIndexOf("\r"),
  );
  return {
    character: offset - lineStart - 1,
    line: before.split(/\r|\n/).length - 1,
  };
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
  const { rootContext, errorDetails } = parse(text);
  const range = (node: Ctx): Range => {
    const [from, to] = offsets(node);
    return { start: positionAt(text, from), end: positionAt(text, to) };
  };
  const named: { ctx: Ctx; name: Ctx; symbol: DocumentSymbol }[] = [];
  const folds: Range[] = [];
  const symbolsOf = (ctx: Ctx): DocumentSymbol[] => {
    const whole = ctx.start && range(ctx);
    // A fold of three lines or more keeps a closing bracket visible.
    if (whole && !PASS_THROUGH.has(ctx.constructor)) {
      const { start, end } = whole;
      if (end.line - start.line > 1) {
        const last = /[})\]]$/.test(doc.getText(whole))
          ? doc.positionAt(doc.offsetAt({ line: end.line, character: 0 }) - 1)
          : end;
        folds.push({ start, end: last });
      }
    }
    const children: DocumentSymbol[] = (ctx.children ?? []).flatMap(
      (child: Ctx) => (child.symbol ? [] : symbolsOf(child)),
    );
    if (!whole) return children;
    const name = NAMED.get(ctx.constructor)?.(ctx);
    if (!name) return children;
    const symbol: DocumentSymbol = {
      kind: 8,
      name: name.getText(),
      range: whole,
      selectionRange: range(name),
      ...(children.length ? { children } : {}),
    };
    named.push({ ctx, name, symbol });
    return [symbol];
  };
  const symbols = symbolsOf(rootContext);
  const tokens = rootContext.parser.getTokenStream().tokens as Ctx[];
  const diagnostics = errorDetails.map(({ line, column, msg }) => {
    const token = tokens.find((t) => t.line === line && t.column === column);
    const start = { line: line - 1, character: column };
    return {
      severity: 1 as const,
      range: token ? range({ symbol: token }) : { start, end: start },
      message: msg,
      data: { code: "parsing-error" },
      source: "zenuml",
    };
  });
  const declared = new Set<string>();
  for (const participant of rootContext.head()?.participant() ?? []) {
    const name = participant.name();
    if (!name) continue;
    if (declared.has(name.getText())) {
      diagnostics.push({
        severity: 2 as never,
        range: range(name),
        message: `Duplicate participant declaration: '${name.getText()}'.`,
        source: "zenuml",
      } as never);
    }
    declared.add(name.getText());
  }
  return { symbols, named, folds, diagnostics };
}

const PARTICIPANT_RULES = new Set([
  P.GroupContext,
  P.ParticipantContext,
  P.FromContext,
  P.ToContext,
]);

function participantNames(named: ReturnType<typeof analyse>["named"]) {
  const names = named
    .filter(({ ctx }) => PARTICIPANT_RULES.has(ctx.constructor))
    .map(({ symbol }) => symbol.name);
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

export function startServer(connection: Connection) {
  const documents = new TextDocuments(TextDocument);
  const cache = new WeakMap<TextDocument, ReturnType<typeof analyse>>();
  const analysis = (uri: string) => {
    const doc = documents.get(uri);
    if (!doc) return undefined;
    let result = cache.get(doc);
    if (!result) cache.set(doc, (result = analyse(doc)));
    return { doc, ...result };
  };
  // The name under the cursor, or just before it as an editor reads a word end.
  const nameAt = (
    uri: string,
    position: { line: number; character: number },
  ) => {
    const found = analysis(uri);
    if (!found) return undefined;
    let offset = found.doc.offsetAt(position);
    if (offset > 0 && !/[\w\p{L}]/u.test(found.doc.getText().charAt(offset)))
      offset--;
    return found.named.find(({ name }) => {
      const [from, to] = offsets(name);
      return from <= offset && offset < to;
    });
  };

  connection.onInitialize(() => ({
    capabilities: {
      textDocumentSync: 2,
      completionProvider: {},
      hoverProvider: true,
      documentSymbolProvider: true,
      foldingRangeProvider: true,
      definitionProvider: true,
    },
  }));
  documents.onDidChangeContent(({ document }) => {
    connection.sendDiagnostics({
      uri: document.uri,
      diagnostics: analysis(document.uri)!.diagnostics,
    });
  });
  connection.onCompletion(({ textDocument }) => ({
    items: participantNames(analysis(textDocument.uri)?.named ?? []).map(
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
    const found = nameAt(textDocument.uri, position);
    const value = found && hoverText(found);
    return value ? { contents: { kind: "markdown", value } } : null;
  });
  connection.onDocumentSymbol(
    ({ textDocument }) => analysis(textDocument.uri)?.symbols ?? [],
  );
  connection.onFoldingRanges(({ textDocument }) =>
    (analysis(textDocument.uri)?.folds ?? []).map(({ start, end }) => ({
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
  documents.listen(connection);
  connection.listen();
}
