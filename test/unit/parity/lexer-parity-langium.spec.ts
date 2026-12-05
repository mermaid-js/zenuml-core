/**
 * Golden token-stream parity spec (Stage 1, Chevrotain/Langium lexer).
 *
 * Mirrors lexer-parity.spec.ts: each corpus case is lexed with the new
 * Chevrotain lexer (`lexWithLangium`) and compared BYTE-FOR-BYTE against the
 * SAME committed ANTLR goldens in __golden__/lexer/.
 */
import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { serializeTokens } from "./lexer-harness";
import { lexerCorpus } from "./corpus/lexer-corpus";
import { Lexer } from "chevrotain";
import { tokens } from "../../../src/parser-langium/lexer/tokens";

// The Chevrotain token list alone, with every group kept apart, in source order:
// the triple shape the ANTLR goldens hold (Chevrotain emits no EOF token).
// `safeMode` keeps the `\p{L}` name patterns that the first-character
// optimization cannot analyse.
const lexer = new Lexer(tokens, {
  positionTracking: "onlyOffset",
  safeMode: true,
  deferDefinitionErrorsHandling: false,
});

function lexWithLangium(code: string) {
  const result = lexer.tokenize(code);
  return [
    ...result.tokens.map((token) => ({
      token,
      channel: "DEFAULT_TOKEN_CHANNEL",
    })),
    ...Object.entries(result.groups).flatMap(([channel, grouped]) =>
      grouped.map((token) => ({ token, channel })),
    ),
  ]
    .sort((a, b) => a.token.startOffset - b.token.startOffset)
    .map(({ token, channel }) => ({
      type: token.tokenType.name,
      text: token.image,
      channel,
    }));
}

const GOLDEN_DIR = path.join(import.meta.dir, "__golden__", "lexer");

describe("lexer token-stream parity (Chevrotain vs ANTLR goldens)", () => {
  for (const { id, code } of lexerCorpus) {
    it(`matches golden byte-for-byte: ${id}`, () => {
      const goldenPath = path.join(GOLDEN_DIR, `${id}.json`);
      const golden = fs.readFileSync(goldenPath, "utf8");
      expect(serializeTokens(lexWithLangium(code))).toBe(golden);
    });
  }
});
