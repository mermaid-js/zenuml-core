import { describe, expect, it } from "vitest";
import { RootContext } from "@/parser";
import { insertParticipantIntoDsl } from "./participantInsertTransform";
import {
  readParticipantDeclaration,
  setParticipantStyleChecked,
} from "./participantStyleTransform";

// Writing a declaration for one participant must leave every other header
// line as written: groups, comments, blank lines and attributes the
// participant model does not carry (such as width).

const materialize = (code: string, name: string, color?: string) =>
  insertParticipantIntoDsl({
    code,
    rootContext: RootContext(code),
    insertIndex: 0,
    name,
    type: "default",
    materializeExisting: true,
    color,
  });

const insert = (code: string, insertIndex: number, name = "D") =>
  insertParticipantIntoDsl({
    code,
    rootContext: RootContext(code),
    insertIndex,
    name,
    type: "default",
  });

describe("materializing an inferred participant keeps the header", () => {
  it.each([
    [
      "a group",
      "group G { B }\nA->B: x\nA->C: y",
      "group G { B }\nA\nC\nA->B: x\nA->C: y",
    ],
    [
      "a multi-line group",
      "group G {\n  B\n  C\n}\nA->B: x\nA->C: y",
      "group G {\n  B\n  C\n}\nA\nA->B: x\nA->C: y",
    ],
    [
      "comments between declarations",
      "// lead\nB\n// about C\nC\nA->B: x\nA->C: y",
      "// lead\nB\n// about C\nC\nA\nA->B: x\nA->C: y",
    ],
    ["a trailing comment", "B // note\nA->B: x", "B // note\nA\nA->B: x"],
    [
      "blank lines",
      "B\n\nC\n\nA->B: x\nA->C: y",
      "B\n\nC\nA\n\nA->B: x\nA->C: y",
    ],
    [
      "an unclosed group, which must not take the new line in",
      "group G { B\nA->B: x",
      "group G { B\n}\nA\nA->B: x",
    ],
    ["a width", '"B b" 200\nA->"B b": x', '"B b" 200\nA\nA->"B b": x'],
    [
      "a starter after declarations",
      "group G { B }\n@Starter(S)\nS->A: hi\nA->B: go",
      "group G { B }\nS\nA\n@Starter(S)\nS->A: hi\nA->B: go",
    ],
  ])("with %s", (_, code, expected) => {
    expect(materialize(code, "A")).toBe(expected);
  });

  it("styles only the materialized participant", () => {
    expect(materialize("group G { B }\nA->B: x\nA->C: y", "A", "#ef4444")).toBe(
      "group G { B }\nA #ef4444\nC\nA->B: x\nA->C: y",
    );
  });
});

describe("inserting a participant keeps the header", () => {
  it("adds the new declaration among the inferred ones, after a group", () => {
    expect(insert("group G { B }\nA->B: x\nA->C: y", 2)).toBe(
      "group G { B }\nA\nD\nC\nA->B: x\nA->C: y",
    );
  });

  it("adds the new declaration before a group when it is the group's first member", () => {
    expect(insert("A\ngroup G { B }\nA->B: x", 1)).toBe(
      "A\nD\ngroup G { B }\nA->B: x",
    );
  });

  it("adds the new declaration inside a group between two members", () => {
    expect(insert("group G { B C }\nB->C: x", 1)).toBe(
      "group G { B D C }\nB->C: x",
    );
    expect(insert("group G {\n  B\n  C\n}\nB->C: x", 1)).toBe(
      "group G {\n  B\n  D\n  C\n}\nB->C: x",
    );
  });

  it("keeps comments, blank lines and width", () => {
    expect(insert('// lead\n"B b" 200\n\n// about C\nC\nA->C: y', 1)).toBe(
      '// lead\n"B b" 200\nD\n\n// about C\nC\nA\nA->C: y',
    );
  });

  it("adds the new declaration first when it goes before every participant", () => {
    expect(insert("group G { B }\nA->B: x", 0)).toBe(
      "D\ngroup G { B }\nA\nA->B: x",
    );
  });
});

describe("a participant declared inside a group", () => {
  it("is read as declared", () => {
    const code = 'group G { @Actor A as "X" }\nA->B: x';
    expect(readParticipantDeclaration(RootContext(code), "A")).toMatchObject({
      name: "A",
      type: "Actor",
      label: "X",
    });
  });

  it("is styled in place", () => {
    const code = "group G { A }\nB\nA->B: x";
    expect(
      setParticipantStyleChecked(code, RootContext(code), "A", {
        label: "Alice",
      }),
    ).toEqual({ code: "group G { A as Alice }\nB\nA->B: x" });
  });
});

// A participant can be declared inside a group and again at the top level.
// The diagram draws a box for each, from its own declaration. An edit changes
// the declaration that holds the attribute, so the box that shows it changes;
// a new attribute goes on the top-level declaration, as before.
describe("a participant declared both in a group and at the top level", () => {
  const style = (code: string, updates: Record<string, string | null>) =>
    setParticipantStyleChecked(code, RootContext(code), "A", updates);

  it.each([
    [
      "removes a colour from the top-level declaration that holds it",
      "group G { A }\nA #ff0000\nB\nA->B: x",
      { color: null },
      "group G { A }\nA\nB\nA->B: x",
    ],
    [
      "removes a type from the top-level declaration that holds it",
      "group G { A }\n@Database A\nB\nA->B: x",
      { type: null },
      "group G { A }\nA\nB\nA->B: x",
    ],
    [
      "changes a colour on the declaration in the group that holds it",
      "group G { A #ff0000 }\nA\nB\nA->B: x",
      { color: "#93c5fd" },
      "group G { A #93c5fd }\nA\nB\nA->B: x",
    ],
    [
      "removes a display name from the declaration that holds it",
      "group G { A }\nA as Alice\nB\nA->B: x",
      { label: null },
      "group G { A }\nA\nB\nA->B: x",
    ],
    [
      "adds a new attribute to the top-level declaration, as before",
      "group G { A }\nA\nB\nA->B: x",
      { color: "#93c5fd" },
      "group G { A }\nA #93c5fd\nB\nA->B: x",
    ],
  ])("%s", (_, code, updates, expected) => {
    expect(style(code, updates)).toEqual({ code: expected });
  });

  it("is read with each attribute from the declaration that has it", () => {
    const code = "group G { A }\n<<Svc>> A as Alice #ff0000\nB\nA->B: x";
    expect(readParticipantDeclaration(RootContext(code), "A")).toMatchObject({
      name: "A",
      color: "#ff0000",
      label: "Alice",
      stereotype: "Svc",
    });
  });
});

// A participant declared twice at the top level is drawn from the first of
// those declarations only; the later one changes nothing on the diagram. The
// panel reads the first one and an edit changes it.
describe("a participant declared twice at the top level", () => {
  const style = (code: string, updates: Record<string, string | null>) =>
    setParticipantStyleChecked(code, RootContext(code), "A", updates);

  it.each([
    [
      "sets a colour on the first declaration",
      "A\nB\nA #ff0000\nA->B: x",
      { color: "#93c5fd" },
      "A #93c5fd\nB\nA #ff0000\nA->B: x",
    ],
    [
      "sets a type on the first declaration",
      "A\nB\n@Database A\nA->B: x",
      { type: "Database" },
      "@Database A\nB\n@Database A\nA->B: x",
    ],
    [
      "removes a colour from the first declaration",
      "A #ff0000\nB\nA\nA->B: x",
      { color: null },
      "A\nB\nA\nA->B: x",
    ],
  ])("%s", (_, code, updates, expected) => {
    expect(style(code, updates)).toEqual({ code: expected });
  });

  it("is read from the first declaration only", () => {
    const code = "A as Alice\nB\n<<Svc>> @Database A #ff0000\nA->B: x";
    const read = readParticipantDeclaration(RootContext(code), "A");
    expect(read).toMatchObject({ name: "A", label: "Alice" });
    expect(read?.type).toBeUndefined();
    expect(read?.stereotype).toBeFalsy();
    expect(read?.color).toBeUndefined();
  });
});

// A new declaration goes on its own line and uses the line break of the line
// it follows, so a CRLF document stays CRLF.
describe("line endings", () => {
  it.each([
    [
      "CRLF",
      "B\r\nC\r\nA->B: x\r\nA->C: y",
      "B\r\nC\r\nA #93c5fd\r\nA->B: x\r\nA->C: y",
    ],
    [
      "CRLF after a group",
      "group G { B }\r\nA->B: x\r\nA->C: y",
      "group G { B }\r\nA #93c5fd\r\nC\r\nA->B: x\r\nA->C: y",
    ],
    [
      "CRLF after a trailing comment",
      "B // note\r\nA->B: x",
      "B // note\r\nA #93c5fd\r\nA->B: x",
    ],
    [
      "CRLF with an unclosed group",
      "group G { B\r\nA->B: x",
      "group G { B\r\n}\r\nA #93c5fd\r\nA->B: x",
    ],
    [
      "mixed line endings",
      "B\r\nC\nA->B: x\r\nA->C: y",
      "B\r\nC\nA #93c5fd\nA->B: x\r\nA->C: y",
    ],
    [
      "a lone carriage return",
      "B\rC\rA->B: x\rA->C: y",
      "B\rC\rA #93c5fd\rA->B: x\rA->C: y",
    ],
    [
      "CRLF without a header",
      "A->B: x\r\nA->C: y",
      "A #93c5fd\r\nB\r\nC\r\nA->B: x\r\nA->C: y",
    ],
  ])("materializing keeps %s", (_, code, expected) => {
    expect(materialize(code, "A", "#93c5fd")).toBe(expected);
  });

  it("inserting keeps CRLF", () => {
    expect(insert("group G { B }\r\nA->B: x\r\nA->C: y", 2)).toBe(
      "group G { B }\r\nA\r\nD\r\nC\r\nA->B: x\r\nA->C: y",
    );
    expect(insert("group G {\r\n  B\r\n  C\r\n}\r\nB->C: x", 1)).toBe(
      "group G {\r\n  B\r\n  D\r\n  C\r\n}\r\nB->C: x",
    );
    expect(insert("group G { B }\r\nA->B: x", 0)).toBe(
      "D\r\ngroup G { B }\r\nA\r\nA->B: x",
    );
  });
});
