import { describe, expect, it, mock } from "bun:test";
import * as actual from "@/parser";
const realParse = actual.parse;
mock.module("@/parser", () => ({
  ...actual,
  parse: (code: string) => {
    if (code === "THROW-sentinel") throw new Error("parser blew up");
    return realParse(code);
  },
}));

const { checkedDslEdit, squash } = await import("./dslRoundTrip");
const { sameDeclaration } = await import("./participantStyleTransform");

describe("squash", () => {
  it("removes all whitespace and treats null/undefined as empty", () => {
    expect(squash(" a \n b\tc ")).toBe("abc");
    expect(squash(undefined)).toBe("");
    expect(squash(null)).toBe("");
  });
});

describe("sameDeclaration", () => {
  it("ignores whitespace differences", () => {
    expect(sameDeclaration({ label: "My  Box" }, { label: "MyBox" })).toBe(
      true,
    );
  });
  it("detects a difference in any declaration field", () => {
    for (const key of [
      "type",
      "stereotype",
      "emoji",
      "width",
      "label",
      "color",
    ]) {
      expect(sameDeclaration({ [key]: "x" }, { [key]: "y" })).toBe(false);
    }
  });
  it("does not compare name unless asked", () => {
    expect(sameDeclaration({ name: "A" }, { name: "B" })).toBe(true);
    expect(sameDeclaration({ name: "A" }, { name: "B" }, true)).toBe(false);
  });
});

describe("checkedDslEdit", () => {
  const edit = (before: string, ...spellings: string[]) =>
    checkedDslEdit(before, [[0, before.length]], spellings, (root) => root);

  const clean = "A->B: hi";
  const broken = "A.m(";
  const worse = "A.m(\nB.m(";
  const throwing = "THROW-sentinel";

  it("returns a clean candidate and its parsed root", () => {
    expect(edit(clean, clean)?.code).toEqual(clean);
    expect(edit(clean, clean)?.value).toBeTruthy();
  });
  it("rejects new errors on a clean base", () => {
    expect(edit(clean, broken)).toBeNull();
  });
  it("keeps or reduces, but never increases, a broken base's error count", () => {
    expect(actual.parse(worse).errorDetails.length).toBeGreaterThan(
      actual.parse(broken).errorDetails.length,
    );
    expect(edit(broken, broken)?.code).toEqual(broken);
    expect(edit(broken, clean)?.code).toEqual(clean);
    expect(edit(broken, worse)).toBeNull();
  });
  it("discards throwing candidates and tries the next spelling", () => {
    expect(edit(clean, throwing)).toBeNull();
    expect(edit(clean, throwing, clean)?.code).toEqual(clean);
  });
  it("accepts only a clean result when the original parse throws", () => {
    expect(edit(throwing, broken)).toBeNull();
    expect(edit(throwing, clean)?.code).toEqual(clean);
  });
});
