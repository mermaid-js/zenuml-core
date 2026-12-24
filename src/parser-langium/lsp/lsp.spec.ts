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
import { TextDocument } from "vscode-languageserver-textdocument";
import { parse } from "../../parser/public";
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

describe("incremental documents", () => {
  async function changed(
    uri: string,
    version: number,
    changes: Parameters<typeof TextDocument.update>[1],
  ) {
    const ready = new Promise<any[]>((resolve) =>
      diagnostics.set(uri, resolve),
    );
    client.sendNotification("textDocument/didChange", {
      textDocument: { uri, version },
      contentChanges: changes,
    });
    return ready;
  }
  async function outline(uri: string) {
    return Promise.all(
      ["documentSymbol", "foldingRange"].map((method) =>
        client.sendRequest("textDocument/" + method, { textDocument: { uri } }),
      ),
    );
  }
  const close = (uri: string) =>
    client.sendNotification("textDocument/didClose", { textDocument: { uri } });

  test("joining a lone CR to LF agrees with reopening the edited document", async () => {
    const {
      at: {
        textDocument: { uri },
      },
    } = await open("A\rX\nB->A: y");
    await changed(uri, 2, [
      {
        range: {
          start: { line: 1, character: 0 },
          end: { line: 1, character: 1 },
        },
        text: "",
      },
    ]);
    const fresh = await open("A\r\nB->A: y");
    expect(await outline(uri)).toEqual(
      await outline(fresh.at.textDocument.uri),
    );
    await close(uri);
    await close(fresh.at.textDocument.uri);
  });

  test("seeded mixed-newline edits agree with a fresh open after every version", async () => {
    let seed = 0x63c79de2;
    const pick = <T>(items: readonly T[]) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return items[seed % items.length];
    };
    const replacements = [
      "",
      "X",
      "B",
      "\r",
      "\n",
      "\r\n",
      "😀",
      "->A: y",
      "if(x) {",
      "}",
    ];
    for (const initial of ["A\rX\nB->A: y", "A\nB->A: y\rC", "A\r\nB->A: 😀"]) {
      let text = initial;
      const {
        at: {
          textDocument: { uri },
        },
      } = await open(text);
      for (let version = 2; version <= 101; version++) {
        const changes: Parameters<typeof TextDocument.update>[1] = [];
        const count = version % 4 === 0 ? 2 : 1;
        for (let change = 0; change < count; change++) {
          const doc = TextDocument.create(uri, "zenuml", version, text);
          const offsets = Array.from(
            { length: text.length + 1 },
            (_, i) => i,
          ).filter(
            (i) =>
              !(text[i - 1] === "\r" && text[i] === "\n") &&
              !/[\uDC00-\uDFFF]/.test(text[i] ?? ""),
          );
          const a = pick(offsets),
            b = pick(offsets);
          const start = Math.min(a, b),
            end = Math.max(a, b);
          const replacement = pick(replacements);
          changes.push({
            range: { start: doc.positionAt(start), end: doc.positionAt(end) },
            text: replacement,
          });
          text = text.slice(0, start) + replacement + text.slice(end);
        }
        const messages = await changed(uri, version, changes);
        const fresh = await open(text);
        expect(messages).toEqual(fresh.diagnostics);
        expect(await outline(uri)).toEqual(
          await outline(fresh.at.textDocument.uri),
        );
        await close(fresh.at.textDocument.uri);
      }
      await close(uri);
    }
  });
});

describe("ZenUML LSP", () => {
  test("keeps tokenless lexer diagnostics inside a mixed-newline document", async () => {
    const source = "// c𝔅@Actor AA𝔅\t\r@Actor A(,\t\r\r";
    const lines = source.split("\r");
    const { diagnostics } = await open(source);
    expect(diagnostics.length).toBeGreaterThan(0);
    for (const { range } of diagnostics) {
      for (const position of [range.start, range.end]) {
        expect(position.line).toBeLessThan(lines.length);
        expect(position.character).toBeLessThanOrEqual(
          lines[position.line].length,
        );
      }
    }
  });

  test("CRLF diagnostic spans cover the same physical line break as LF", async () => {
    const source = "[:red:] Alert\n[rocket] Normal\nAlert->Normal.notify()";
    const lf = (await open(source)).diagnostics;
    const crlfSource = source.replace(/\n/g, "\r\n");
    const crlf = (await open(crlfSource)).diagnostics;
    expect(crlf.map(({ range }) => range)).toEqual(
      lf.map(({ range }) => range),
    );
    expect(crlf.map(({ message }) => message)).toEqual(
      parse(crlfSource).errorDetails.map(({ msg }) => msg),
    );
    expect(crlf).toContainEqual(
      expect.objectContaining({
        range: {
          start: { character: 13, line: 0 },
          end: { character: 0, line: 1 },
        },
      }),
    );
  });

  test("serializes positions in the baseline character-then-line order", async () => {
    const { at } = await open("A->|B: hi");
    const result = await client.sendRequest("textDocument/prepareRename", at);
    expect(JSON.stringify(result)).toBe(
      '{"start":{"character":3,"line":0},"end":{"character":4,"line":0}}',
    );
  });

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

  // The Langium server at 4cb158a6 offered every `new` target, as it does here.
  test("completion offers the targets of creations", async () => {
    expect(await participants("A\nnew C()\n|")).toEqual(["A", "C"]);
    expect(await participants("a = new B()|")).toEqual(["B"]);
    expect(await participants("A.m() {\n  new D()\n}|")).toEqual(["A", "D"]);
    expect(await participants("new F() {\n G.m()\n}|")).toEqual(["F", "G"]);
    expect(await participants("new I(new J())|")).toEqual(["I", "J"]);
    expect(await participants("r = A.m(new K())|")).toEqual(["A", "K"]);
    expect(await participants('new "Big Co"()|')).toEqual(['"Big Co"']);
    expect(await participants("new |")).toEqual([]);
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
      await client.sendRequest("textDocument/references", {
        ...at,
        context: { includeDeclaration: false },
      }),
    ).toEqual([]);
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

  test("requests for a missing document return the baseline protocol error", async () => {
    const uri = "file:///not-open.zenuml";
    const at = { textDocument: { uri }, position: { line: 0, character: 0 } };
    for (const method of [
      "textDocument/documentSymbol",
      "textDocument/hover",
    ]) {
      await expect(client.sendRequest(method, at)).rejects.toMatchObject({
        code: -32802,
        message: `No document found for URI: ${uri}`,
      });
    }
  });

  test("hover stops at the end of an identifier before punctuation", async () => {
    const { at } = await open("A\nB\nA->B|.call(x)");
    expect(await client.sendRequest("textDocument/hover", at)).toBeNull();
    expect(
      await client.sendRequest("textDocument/hover", {
        ...at,
        position: { line: 2, character: 3 },
      }),
    ).toEqual({ contents: { kind: "markdown", value: "**Participant** `B`" } });
  });

  test("updating a document moves its workspace symbols to the end", async () => {
    const first = await open("QueuedFirst\nB\nQueuedFirst->B: hi");
    const second = await open("QueuedSecond\nB\nQueuedSecond->B: hi");
    const ready = new Promise<any[]>((resolve) =>
      diagnostics.set(first.at.textDocument.uri, resolve),
    );
    client.sendNotification("textDocument/didChange", {
      textDocument: { ...first.at.textDocument, version: 2 },
      contentChanges: [
        {
          range: {
            start: { line: 0, character: 6 },
            end: { line: 0, character: 11 },
          },
          text: "Edited",
        },
      ],
    });
    await ready;
    const symbols: any[] = await client.sendRequest("workspace/symbol", {
      query: "",
    });
    const target = [first.at.textDocument.uri, second.at.textDocument.uri];
    expect([
      ...new Set(
        symbols
          .map((s) => s.location.uri)
          .filter((uri) => target.includes(uri)),
      ),
    ]).toEqual([...target].reverse());
  });

  test("CRLF folds stay inside the physical document", async () => {
    const { at } = await open("1.2\r\nB\r\n1.2->B: hello");
    const folds: { startLine: number; endLine: number }[] =
      await client.sendRequest("textDocument/foldingRange", {
        textDocument: at.textDocument,
      });
    for (const fold of folds) {
      expect(fold.startLine).toBeGreaterThanOrEqual(0);
      expect(fold.endLine).toBeLessThan(3);
    }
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
