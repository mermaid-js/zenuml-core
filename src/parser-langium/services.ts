import {
  createDefaultCoreModule,
  createDefaultSharedCoreModule,
  DefaultValueConverter,
  EmptyFileSystem,
  createLangiumParser,
  inject,
} from "langium";
import type {
  AstNode,
  CstNode,
  GrammarAST,
  LangiumCoreServices,
  LangiumParser,
  LangiumSharedCoreServices,
  Module,
  ParseResult,
  PartialLangiumCoreServices,
  ValueType,
} from "langium";
import {
  ZenUmlGeneratedModule,
  ZenUmlGeneratedSharedModule,
} from "./generated/module";
import { ZenLexer } from "./lexer/shared";

class ZenValueConverter extends DefaultValueConverter {
  protected override runConverter(
    _rule: GrammarAST.AbstractRule,
    input: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _cstNode: CstNode,
  ): ValueType {
    return input; // raw source text, no INT/ID/string munging
  }
}

// Upper bound on re-parses for one document: one pass per stray token.
const MAX_STRAY_PASSES = 64;

/**
 * Stray top-level tokens (`/`, `=`, `else`, an extra `}` or `)`) stop the entry
 * rule, so Chevrotain reports "Expecting end of file" and every later
 * statement is dropped. The ANTLR parser keeps them (issue 667); do the same:
 * move the offending token to the hidden channel and parse again, so statements
 * after it stay in the AST (and in editor completion). The stray token's error
 * is kept. Valid input has no such error and is parsed once, as before.
 *
 * Detection uses the exception's `name` string, never a class name, so it
 * survives minification.
 */
function withStrayTokenRecovery(
  parser: LangiumParser,
  lexer: ZenLexer,
): LangiumParser {
  const parse = parser.parse.bind(parser) as LangiumParser["parse"];
  parser.parse = ((input: string, options?: Parameters<typeof parse>[1]) => {
    const found = new Set<number>();
    const strayErrors: ParseResult["parserErrors"] = [];
    try {
      for (let pass = 0; ; pass++) {
        const result = parse(input, options);
        const stray = result.parserErrors.find(
          (e) =>
            e.name === "NotAllInputParsedException" &&
            e.token.image.length > 0 &&
            !found.has(e.token.startOffset),
        );
        if (!stray || pass >= MAX_STRAY_PASSES) {
          if (strayErrors.length === 0) return result;
          return {
            ...result,
            parserErrors: [...strayErrors, ...result.parserErrors],
          };
        }
        found.add(stray.token.startOffset);
        strayErrors.push(stray);
        lexer.strayOffsets = found;
      }
    } finally {
      lexer.strayOffsets = new Set();
    }
  }) as LangiumParser["parse"];
  return parser;
}

export const ZenUmlModule: Module<
  LangiumCoreServices,
  PartialLangiumCoreServices
> = {
  parser: {
    Lexer: () => new ZenLexer(),
    ValueConverter: () => new ZenValueConverter(),
    LangiumParser: (services) =>
      withStrayTokenRecovery(
        createLangiumParser(services),
        services.parser.Lexer as ZenLexer,
      ),
  },
};

export interface ZenUmlServices {
  shared: LangiumSharedCoreServices;
  ZenUml: LangiumCoreServices;
}

export function createZenUmlServices(
  context = EmptyFileSystem,
): ZenUmlServices {
  const shared = inject(
    createDefaultSharedCoreModule(context),
    ZenUmlGeneratedSharedModule,
  );
  const ZenUml = inject(
    createDefaultCoreModule({ shared }),
    ZenUmlGeneratedModule,
    ZenUmlModule,
  );
  shared.ServiceRegistry.register(ZenUml);
  return { shared, ZenUml };
}

let cachedParser: ReturnType<
  typeof createZenUmlServices
>["ZenUml"]["parser"]["LangiumParser"];

/**
 * Synchronous parse. Never throws on user input; returns
 * `{ value, lexerErrors, parserErrors }` with a (possibly partial) AST —
 * recovery is Langium's default. `opts.rule` selects a named sub-rule entry
 * point (e.g. { rule: 'Atom' }).
 */
export function parseZen(
  code: string,
  opts?: { rule?: string },
): ParseResult<AstNode> {
  if (!cachedParser) {
    cachedParser = createZenUmlServices().ZenUml.parser.LangiumParser;
  }
  return cachedParser.parse(code, opts);
}
