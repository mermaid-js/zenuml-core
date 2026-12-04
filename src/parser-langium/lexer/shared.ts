import antlr4 from "antlr4";
import {
  createToken,
  createTokenInstance,
  Lexer as ChevrotainLexer,
} from "chevrotain";
import type { Lexer, LexerResult } from "langium";
import sequenceLexer from "../../generated-parser/sequenceLexer";
import { HeaderRecoveringLexer } from "../../parser/HeaderRecoveringLexer";

const symbolicNames = sequenceLexer.symbolicNames as string[];
const vocabulary = symbolicNames.map((name) =>
  name ? createToken({ name, pattern: ChevrotainLexer.NA }) : undefined,
);

export class ZenLexer implements Lexer {
  readonly definition = Object.fromEntries(
    vocabulary.flatMap((token) => (token ? [[token.name, token]] : [])),
  );
  strayOffsets: ReadonlySet<number> = new Set();

  tokenize(text: string): LexerResult {
    // The LSP accepts supplementary-plane names. ANTLR can lex code points,
    // but the editor protocol and CST both index UTF-16.
    const supplementary = /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(text);
    const offsets = supplementary ? [0] : undefined;
    if (offsets) {
      for (const point of text)
        offsets.push(offsets[offsets.length - 1] + point.length);
    }
    const offsetOf = (index: number) => offsets?.[index] ?? index;
    const lexer = new HeaderRecoveringLexer(
      new antlr4.InputStream(text, supplementary),
    );
    const tokens: LexerResult["tokens"] = [];
    const hidden: LexerResult["hidden"] = [];
    const errors: LexerResult["errors"] = [];
    const lineStarts = [0];
    const antlrLineStarts = [0];
    // Preserve the historical Langium ranges, which count CR and LF separately.
    for (const newline of text.matchAll(/[\r\n]/g)) {
      lineStarts.push(newline.index! + 1);
      if (newline[0] === "\n") antlrLineStarts.push(newline.index! + 1);
    }

    let line = 0;
    const advance = (offset: number) => {
      while (line + 1 < lineStarts.length && lineStarts[line + 1] <= offset)
        line++;
      return line;
    };
    lexer.removeErrorListeners();
    lexer.addErrorListener({
      syntaxError: (
        _recognizer: unknown,
        _token: unknown,
        row: number,
        column: number,
        message: string,
      ) => {
        const origin = antlrLineStarts[row - 1];
        let offset = origin + column;
        if (offsets) {
          offset = origin;
          for (let i = 0; i < column; i++)
            offset += text.codePointAt(offset)! > 0xffff ? 2 : 1;
        }
        const errorLine = lineStarts.findIndex((next) => next > offset);
        const position = errorLine < 0 ? lineStarts.length : errorLine;
        const quoted = / at '([\s\S]*)'$/.exec(message)?.[1];
        errors.push({
          message,
          offset,
          line: position,
          column: offset - lineStarts[position - 1] + 1,
          length: quoted?.length ?? 1,
        });
      },
    } as any);

    for (
      let token = lexer.nextToken();
      token.type !== antlr4.Token.EOF;
      token = lexer.nextToken()
    ) {
      const type = vocabulary[token.type]!;
      const start = offsetOf(token.start);
      const end = offsetOf(token.stop + 1);
      const image = token.text ?? "";
      const append = (value: string, first: number, last: number) => {
        const startLine = advance(first);
        const endLine = advance(last);
        const item = createTokenInstance(
          type,
          value,
          first,
          last,
          startLine + 1,
          endLine + 1,
          first - lineStarts[startLine] + 1,
          last - lineStarts[endLine] + 1,
        );
        const invisible =
          token.channel !== 0 ||
          type.name === "EVENT_END" ||
          type.name === "TITLE_END";
        (invisible || (value && this.strayOffsets.has(first))
          ? hidden
          : tokens
        ).push(item);
      };
      // In the old lexer an unrecognized supplementary character is two
      // catch-all tokens; keep diagnostic text and recovery positions stable.
      if (type.name === "OTHER" && image.length === 2) {
        append(image[0], start, start);
        append(image[1], start + 1, start + 1);
      } else {
        append(image, start, end - 1);
      }
    }
    return { tokens, hidden, errors };
  }
}
