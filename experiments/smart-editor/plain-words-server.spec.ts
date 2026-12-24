import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from "vscode-jsonrpc/node.js";
import { createConnection } from "vscode-languageserver/node.js";
import { startServer } from "../../src/parser-langium/lsp/server";
import { plainWords } from "./plain-words";

// The hints a newcomer sees, from the messages the real language server
// publishes (the server the demo starts in its Worker), for the 60 inputs of
// review round 6: 40 common mistakes and 20 states where a block was just
// opened. Expected hints are the ones `main` showed with the Langium server.

const SAME_AS_MAIN: [string, string[]][] = [
  ["A->B.m(", ["A closing ) is missing here."]],
  ["A->B.m(x", ["A closing ) is missing here."]],
  ["A->B.m(x,", ["A closing ) is missing here."]],
  [
    "if(x) {\n  A->B: hi\n",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ["}", ["This } has no matching {. Remove it, or add the { it belongs to."]],
  [
    "A->B: hi\n}",
    ["This } has no matching {. Remove it, or add the { it belongs to."],
  ],
  [
    "else {\n  A->B: x\n}",
    ["`else` only works right after an if { ... } block."],
  ],
  [
    "A->B: hi\n?",
    ["I did not expect `?` here. Check the line above, or delete it."],
  ],
  [
    "A->: hi",
    [
      "I did not expect `:` here. Check the line above, or delete it.",
      "I did not expect ` hi` here. Check the line above, or delete it.",
    ],
  ],
  ["A->B hello", []],
  ["loop {\n  A->B: x\n}", []],
  ["if x {\n  A->B: y\n}", ["An opening ( is missing here."]],
  ["A->B.m() {", ["A closing } is missing. Every { needs a matching }."]],
  ["try {\n  A->B.m()\n} catch {\n}", []],
  ["@Actor", []],
  ['"Alice->B: x', []],
  ["A->B: x\nreturn", []],
  ["title", []],
  ["group { A", []],
  [
    "A->B.m()\n}}",
    [
      "This } has no matching {. Remove it, or add the { it belongs to.",
      "This } has no matching {. Remove it, or add the { it belongs to.",
    ],
  ],
  ["par {\n  A->B: x", ["A closing } is missing. Every { needs a matching }."]],
  ["new A", []],
  ["a = B.m(", ["A closing ) is missing here."]],
  ["A->B.method(x y)", []],
  ["// just a comment", []],
  ["opt {\n  A->B: x\n}", []],
  ["A->B.m() // done }", []],
  ["A.m(", ["A closing ) is missing here."]],
  [
    "A->B: x\nelse if(y) {}",
    ["`else` only works right after an if { ... } block."],
  ],
  ["while {\n}", []],
  [
    "A->B.m(){\n  B->C.n()\n",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ["A->B.m() {\n  return\n}", []],
  [
    "A->B: x\n\n\n}",
    ["This } has no matching {. Remove it, or add the { it belongs to."],
  ],
  ["A -> B : hi", []],
  ['Alice->Bob.hello("x")', []],
  ["A->B.m(1, 2", ["A closing ) is missing here."]],
  ["{", ["A closing } is missing. Every { needs a matching }."]],
  ["if(x) {", ["A closing } is missing. Every { needs a matching }."]],
  ["loop(x) {", ["A closing } is missing. Every { needs a matching }."]],
  ["A->B.m() {\n", ["A closing } is missing. Every { needs a matching }."]],
  ["A.m() {", ["A closing } is missing. Every { needs a matching }."]],
  ["par {", ["A closing } is missing. Every { needs a matching }."]],
  ["try {", ["A closing } is missing. Every { needs a matching }."]],
  ["opt {", ["A closing } is missing. Every { needs a matching }."]],
  ["while(x) {", ["A closing } is missing. Every { needs a matching }."]],
  ["group G {", []],
  [
    "A->B.m() {\n  B->C: x\n",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  [
    "A->B.m() {\n  B->C.n() {\n  }\n",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ["new A() {", ["A closing } is missing. Every { needs a matching }."]],
  [
    "A->B: x\nif(y) {\n",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ["x = A.m() {", ["A closing } is missing. Every { needs a matching }."]],
  [
    "A->B.m() { B->C: x",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ["critical {", ["A closing } is missing. Every { needs a matching }."]],
  ["section(s) {", ["A closing } is missing. Every { needs a matching }."]],
  ["A->B.m() {}\n{", ["A closing } is missing. Every { needs a matching }."]],
  [
    "if(x) {\n} else {",
    ["A closing } is missing. Every { needs a matching }."],
  ],
  ['A->B.m("a") {', ["A closing } is missing. Every { needs a matching }."]],
];

// Inputs where this parser reports something else, so the hint differs from
// `main` for a reason other than the wording. `hints: null` means the message
// stays the parser's own text, as it did on `main`.
const DIFFERENT: { input: string; why: string; hints: string[] | null }[] = [
  {
    input: "A - > B: hi",
    why: "ANTLR recovers after the first unexpected token and reports one error; Langium reported three",
    hints: ["I did not expect `>` here. Check the line above, or delete it."],
  },
  {
    input: "if(a ==) {\n}",
    why: "neither parser's message is turned into plain words: main showed Langium's token list, this shows ANTLR's",
    hints: null,
  },
  {
    input: "@return",
    why: "neither parser's message is turned into plain words: main showed Langium's token list, this shows ANTLR's",
    hints: null,
  },
];

let client: MessageConnection;
let opened = 0;
const published = new Map<string, (d: { message: string }[]) => void>();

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
    published.get(p.uri)?.(p.diagnostics),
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

/** The server's messages for `text`, as the demo shows them. */
async function hints(text: string) {
  const uri = `file:///newcomer${opened++}.zenuml`;
  const ready = new Promise<{ message: string }[]>((resolve) =>
    published.set(uri, resolve),
  );
  client.sendNotification("textDocument/didOpen", {
    textDocument: { uri, text, languageId: "zenuml", version: 1 },
  });
  return (await ready).map((d) => plainWords(d.message));
}

describe("plain-words hints from the server's own messages", () => {
  test.each(SAME_AS_MAIN)(
    "%j shows the same hint as main",
    async (input, expected) => {
      expect(await hints(input)).toEqual(expected);
    },
  );

  test.each(DIFFERENT.map((c) => [c.input, c] as const))(
    "%j differs from main for a parser reason",
    async (input, { hints: expected }) => {
      const shown = await hints(input);
      // Without a plain-words rule the parser's own text is shown.
      expect(shown).toEqual(
        expected ?? [expect.stringMatching(/^mismatched input /)],
      );
    },
  );
});
