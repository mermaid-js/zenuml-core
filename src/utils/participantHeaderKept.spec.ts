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
