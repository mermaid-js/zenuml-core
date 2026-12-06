/**
 * A parse that throws must not stop the language server: the request that
 * needed the parse fails, and the server keeps answering other documents.
 */
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from "vscode-jsonrpc/node.js";
import * as publicParser from "../../parser/public";

const realParse = publicParser.parse;
// The module mock lasts for the rest of the `bun test` process, so it throws
// only for this exact text, which no other spec uses.
const THROWS = "A->B: parse-failure.spec sentinel";
mock.module("../../parser/public", () => ({
  ...publicParser,
  parse: (text: string) => {
    if (text === THROWS) throw new Error("parse failed");
    return realParse(text);
  },
}));

let client: MessageConnection;
const diagnostics = new Map<string, (d: unknown[]) => void>();

beforeAll(async () => {
  const { createConnection } = await import("vscode-languageserver/node.js");
  const { startServer } = await import("./server");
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

const open = (uri: string, text: string) => {
  const ready = new Promise<unknown[]>((r) => diagnostics.set(uri, r));
  client.sendNotification("textDocument/didOpen", {
    textDocument: { uri, text, languageId: "zenuml", version: 1 },
  });
  return ready;
};

describe("documents that once never parsed", () => {
  test.each([
    "<<.m{).n",
    "<< A{newnew",
    "}->-->g<<B{>>Aif",
    "B<< x{ x@Actor",
    "= <<x{ B\n A ] -->",
  ])("%j gets syntax diagnostics", async (text) => {
    const found = await open(
      `file:///typed-${encodeURIComponent(text)}.zenuml`,
      text,
    );
    expect(found.length).toBeGreaterThan(0);
  });
});

describe("a parse that throws", () => {
  test("fails the request that needed it and keeps the server running", async () => {
    const broken = "file:///broken.zenuml";
    void open(broken, THROWS);
    const hover = client.sendRequest("textDocument/hover", {
      textDocument: { uri: broken },
      position: { line: 0, character: 0 },
    });
    await expect(hover).rejects.toThrow();

    const healthy = "file:///healthy.zenuml";
    expect(await open(healthy, "A->B: hi")).toEqual([]);
    const answer: any = await client.sendRequest("textDocument/hover", {
      textDocument: { uri: healthy },
      position: { line: 0, character: 0 },
    });
    expect(answer.contents.value).toContain("A");
  });

  test("replaces the document's diagnostics with one saying analysis failed", async () => {
    const uri = "file:///stale.zenuml";
    expect((await open(uri, "A->B.m(")).length).toBeGreaterThan(0);
    const replaced = new Promise<any[]>((r) => diagnostics.set(uri, r));
    client.sendNotification("textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: THROWS }],
    });
    const published = await Promise.race([
      replaced,
      new Promise<string>((r) => setTimeout(() => r("none published"), 2000)),
    ]);
    expect(published).toEqual([
      expect.objectContaining({
        severity: 1,
        message: expect.stringContaining("Analysis failed"),
      }),
    ]);
  });

  test("leaves workspace symbols of the other documents", async () => {
    await open("file:///symbols-broken.zenuml", THROWS);
    await open("file:///symbols-ok.zenuml", "Zed\nZed->Q: hi");
    const symbols: any[] = await client.sendRequest("workspace/symbol", {
      query: "Zed",
    });
    expect(symbols.map((s) => s.location.uri)).toContain(
      "file:///symbols-ok.zenuml",
    );
  });
});
