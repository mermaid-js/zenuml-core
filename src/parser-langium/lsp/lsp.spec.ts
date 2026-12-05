/**
 * LSP behaviour over a real JSON-RPC connection: the same server the Worker and
 * stdio entries start, driven as an editor would drive it.
 */
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from "vscode-jsonrpc/node.js";
import { createConnection } from "vscode-languageserver/node.js";
import { startServer } from "./server";

let client: MessageConnection;
let opened = 0;
const diagnostics = new Map<string, (d: any[]) => void>();

beforeAll(async () => {
  const [up, down] = [new PassThrough(), new PassThrough()];
  startServer(
    createConnection(
      new StreamMessageReader(up),
      new StreamMessageWriter(down),
    ),
  );
  client = createMessageConnection(
    new StreamMessageReader(down),
    new StreamMessageWriter(up),
  );
  client.onNotification("textDocument/publishDiagnostics", (p: any) =>
    diagnostics.get(p.uri)?.(p.diagnostics),
  );
  client.listen();
  await client.sendRequest("initialize", {
    processId: null,
    rootUri: null,
    capabilities: {},
  });
  client.sendNotification("initialized", {});
});
afterAll(() => client.dispose());

/** Opens `text` with `|` marking the cursor; returns the cursor and diagnostics. */
async function open(marked: string) {
  const offset = Math.max(0, marked.indexOf("|"));
  const text = marked.replace("|", "");
  const before = text.slice(0, offset).split("\n");
  const uri = `file:///doc${opened++}.zenuml`;
  const ready = new Promise<any[]>((r) => diagnostics.set(uri, r));
  client.sendNotification("textDocument/didOpen", {
    textDocument: { uri, text, languageId: "zenuml", version: 1 },
  });
  const at = {
    textDocument: { uri },
    position: { line: before.length - 1, character: before.at(-1)!.length },
  };
  return { at, diagnostics: await ready };
}

const participants = async (text: string) => {
  const { at } = await open(text);
  const list: any = await client.sendRequest("textDocument/completion", at);
  return list.items.map((i: any) => i.label);
};

describe("ZenUML LSP", () => {
  test("clean DSL has no issues", async () => {
    expect((await open("Alice->Bob: hello")).diagnostics).toEqual([]);
  });

  test("a duplicate participant declaration warns at its name", async () => {
    const { diagnostics } = await open("Alice\nAlice\nAlice->Bob: hi");
    expect(diagnostics).toEqual([
      expect.objectContaining({
        severity: 2,
        message: "Duplicate participant declaration: 'Alice'.",
        range: {
          start: { line: 1, character: 0 },
          end: { line: 1, character: 5 },
        },
      }),
    ]);
  });

  test("a syntax error is reported where the published parser reports it", async () => {
    const { diagnostics } = await open("Q.x()\nP.a()\n/\nP.c()");
    expect(diagnostics[0]).toMatchObject({
      severity: 1,
      source: "zenuml",
      range: {
        start: { line: 2, character: 0 },
        end: { line: 2, character: 1 },
      },
    });
  });

  test("completion offers the document's participants", async () => {
    expect(await participants("Alice->Bob: hi\nBob->Charlie: ok\n|")).toEqual([
      "Alice",
      "Bob",
      "Charlie",
    ]);
    expect(await participants("|")).toEqual([]);
  });

  test("completion keeps participants around a stray token (#667)", async () => {
    for (const text of [
      "Q.x()\nP.a()\n|\n/\nP.c()\nR.d()",
      "Q.x()\nP.a()\n/\nP.c()\nR.d()\n|",
      "Q.x()\nP.a()\nelse\nP.c()\nR.d()\n|",
      "Q.x()\nP.a()\n}\nP.c()\nR.d()\n|",
    ]) {
      expect(await participants(text)).toEqual(["P", "Q", "R"]);
    }
  });

  test("an edit is answered from the edited text", async () => {
    const { at } = await open("A->B: hi\n|");
    const changed = new Promise<any[]>((r) =>
      diagnostics.set(at.textDocument.uri, r),
    );
    client.sendNotification("textDocument/didChange", {
      textDocument: { ...at.textDocument, version: 2 },
      contentChanges: [{ text: "A->B: hi\nC.go(\n" }],
    });
    expect(await changed).toHaveLength(1);
    const list: any = await client.sendRequest("textDocument/completion", at);
    expect(list.items.map((i: any) => i.label)).toEqual(["A", "B", "C"]);
  });

  test("hover shows a participant with its type and stereotype", async () => {
    for (const [text, value] of [
      ["|Alice->Bob: hi", "**Participant** `Alice`"],
      ["@Actor |Admin\nAdmin->DB: query", "**Participant** `@Actor` `Admin`"],
      ["<<legacy system>> |Admin", "**Participant** `Admin` «legacy system»"],
    ]) {
      const { at } = await open(text);
      expect(await client.sendRequest("textDocument/hover", at)).toEqual({
        contents: { kind: "markdown", value },
      });
    }
  });

  test("references, highlight, rename and workspace symbols use the name itself", async () => {
    const { at } = await open("@Actor |Admin\nAdmin->DB: query");
    const range = {
      start: { line: 0, character: 7 },
      end: { line: 0, character: 12 },
    };
    const uri = at.textDocument.uri;
    expect(
      await client.sendRequest("textDocument/references", {
        ...at,
        context: { includeDeclaration: true },
      }),
    ).toEqual([{ uri, range }]);
    expect(
      await client.sendRequest("textDocument/documentHighlight", at),
    ).toEqual([{ range }]);
    expect(await client.sendRequest("textDocument/prepareRename", at)).toEqual(
      range,
    );
    expect(
      await client.sendRequest("textDocument/rename", { ...at, newName: "Z" }),
    ).toEqual({
      changes: { [uri]: [{ range, newText: "Z" }] },
    });
    const symbols: any = await client.sendRequest("workspace/symbol", {
      query: "adm",
    });
    expect(symbols).toContainEqual({
      kind: 8,
      name: "Admin",
      location: { range, uri },
    });
  });

  test("symbols, folding and definition follow the names and blocks", async () => {
    const { at } = await open("|A\nB\nA.run() {\n  B.find()\n}");
    const doc = { textDocument: at.textDocument };
    const symbols: any = await client.sendRequest(
      "textDocument/documentSymbol",
      doc,
    );
    expect(symbols.map((s: any) => s.name)).toEqual([
      "A",
      "B",
      "A",
      "run",
      "B",
      "find",
    ]);
    expect(await client.sendRequest("textDocument/foldingRange", doc)).toEqual([
      { startLine: 2, endLine: 3, startCharacter: 0, endCharacter: 10 },
      { startLine: 2, endLine: 3, startCharacter: 0, endCharacter: 10 },
      { startLine: 2, endLine: 3, startCharacter: 8, endCharacter: 10 },
    ]);
    const [link]: any = await client.sendRequest("textDocument/definition", at);
    expect(link.targetSelectionRange).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 1 },
    });
  });
});
