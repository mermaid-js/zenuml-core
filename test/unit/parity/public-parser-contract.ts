import { createHash } from "node:crypto";
import antlr4 from "antlr4";
import { TREE_CORPUS } from "./tree-corpus";

interface Parser {
  parse(text: string): {
    rootContext: unknown;
    pass: boolean;
    errorDetails: unknown[];
  };
  validate(text: string): { pass: boolean; errorDetails: unknown[] };
}

export function publicParserSignatures(parser: Parser) {
  const describe = (node: any): unknown => [
    node.ruleIndex,
    node.start?.start,
    node.stop?.stop,
    node.getFormattedText(),
    node.getComment(),
    (node.children ?? [])
      .filter((child: unknown) => child instanceof antlr4.ParserRuleContext)
      .map(describe),
  ];
  return Object.fromEntries(
    TREE_CORPUS.map(({ id, code }) => {
      const { rootContext, ...result } = parser.parse(code);
      return [
        id,
        createHash("sha256")
          .update(
            JSON.stringify([
              result,
              parser.validate(code),
              rootContext instanceof antlr4.ParserRuleContext
                ? describe(rootContext)
                : null,
            ]),
          )
          .digest("hex"),
      ];
    }),
  );
}
