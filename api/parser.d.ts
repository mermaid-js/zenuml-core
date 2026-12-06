interface ErrorDetail {
    /** 1-based line of the offending token. */
    line: number;
    /** 0-based column of the offending token. */
    column: number;
    msg: string;
}
interface ParseResult {
    pass: boolean;
    errorDetails: ErrorDetail[];
}
interface ParseTreeResult extends ParseResult {
    /** ANTLR parse tree; present even when `pass` is false. */
    rootContext: unknown;
}

/**
 * Validate ZenUML DSL syntax without exposing the parse tree. Reentrant.
 *
 * @param code ZenUML DSL source
 */
declare function validate(code: string): ParseResult;

declare const parse: (code: string) => ParseTreeResult;

export { parse, validate };
export type { ErrorDetail, ParseResult, ParseTreeResult };
