import { describe, expect, it } from "vitest";
import { TokenEdits } from "./tokenEdits";

describe("token rewrite projection", () => {
  it("keeps hidden tokens outside a merged range and inserts after its end", () => {
    const edits = new TokenEdits<number, string>();
    edits.merge(0, 1);
    edits.insertAfter(1, ")", "{");
    edits.retype(2, "return");
    expect(
      edits.apply(
        ["a", " ", "b", "\n", "@return"],
        (index) => [0, 2, 4][index],
        (_token, kind) => kind,
        (token, kind, last) => (last ? token + last : (kind ?? token)),
      ),
    ).toEqual(["ab", ")", "{", "\n", "return"]);
  });

  it("preserves inserted delimiters at a removed raw token", () => {
    const edits = new TokenEdits<number, string>();
    edits.remove(1);
    edits.insertAfter(1, ")", ";");
    expect(
      edits.apply(
        ["a", ".", "b"],
        (i) => i,
        (_token, kind) => kind,
      ),
    ).toEqual(["a", ")", ";", "b"]);
  });
});
