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
    const lexer = new HeaderRecoveringLexer(new antlr4.InputStream(text));
    const tokens: LexerResult["tokens"] = [];
    const hidden: LexerResult["hidden"] = [];
    const errors: LexerResult["errors"] = [];
    const lineStarts = [0];
    for (const newline of text.matchAll(/\r\n?|\n/g)) {
      lineStarts.push(newline.index! + newline[0].length);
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
        const offset = lineStarts[row - 1] + column;
        const quoted = / at '([\s\S]*)'$/.exec(message)?.[1];
        errors.push({
          message,
          offset,
          line: row,
          column: column + 1,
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
      const start = token.start;
      const stop = token.stop;
      const startLine = advance(start);
      const endLine = advance(stop);
      const item = createTokenInstance(
        type,
        token.text ?? "",
        start,
        stop,
        startLine + 1,
        endLine + 1,
        start - lineStarts[startLine] + 1,
        stop - lineStarts[endLine] + 1,
      );
      if (
        token.channel !== 0 ||
        type.name === "EVENT_END" ||
        type.name === "TITLE_END" ||
        (token.text && this.strayOffsets.has(start))
      ) {
        hidden.push(item);
      } else {
        tokens.push(item);
      }
    }
    return { tokens, hidden, errors };
  }
}
