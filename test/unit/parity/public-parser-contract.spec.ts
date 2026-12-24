import { describe, expect, test } from "bun:test";
import * as parser from "@/parser/public";
import { publicParserSignatures } from "./public-parser-contract";
import expected from "./__golden__/public-parser-ebfe0847.json";

describe("published parser contract (ebfe0847)", () => {
  const actual = publicParserSignatures(parser);

  test("covers the entire frozen corpus", () => {
    expect(Object.keys(actual)).toEqual(Object.keys(expected));
  });

  for (const [id, signature] of Object.entries(expected)) {
    test(id, () => expect(actual[id]).toBe(signature));
  }
});
