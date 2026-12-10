// Newlines are hidden from the parsers, so a fragment header that is still being
// typed reads the next line as its own text: `if(a ==` + `A.c()` becomes the
// condition `a == A.c()`, and `try` + `A.c()` takes every later statement as
// its body (issue #670). The grammar cannot stop that with bounded lookahead,
// because `if(a ==\n  b) {}` is valid DSL.
//
// This plan looks at the whole token list instead. A header that never closes
// ends at the end of its line, and the tokens the grammar needs are added there.
// Complete headers are never rewritten: every header edit needs a `(` with no
// matching `)`, or a keyword with its `(` or `{` missing.
//
// The plan also applies the line rules of `return` (ADR 0007), which do change
// complete DSL on purpose: `return B->A: msg` is read as `@return B->A: msg`, and
// a `return` with nothing after it on its line ends there. `HeaderRecoveringLexer`
// below applies the plan to the ANTLR token list; the parser and its grammar
// stay as they are.

import { default as sequenceLexer } from "../generated-parser/sequenceLexer";
import { TokenEdits } from "./tokenEdits";

/** A token the parser sees. Comments and whitespace are not part of the list. */
export interface HeaderToken {
  /** Token name. The list ends with kind `EOF`. */
  kind: string;
  line: number;
}

class HeaderRecoveryPlan extends TokenEdits<number, string> {
  /** Syntax errors to report: `missing <expected> at <token at index>`. */
  readonly errors: { at: number; expected: string }[] = [];
}

interface HeaderRule {
  /** The grammar has no form of this keyword without `(`. */
  parenRequired?: boolean;
  /** Parens are part of the header (`opt(x)`), not only of a bare keyword. */
  hasParens?: boolean;
  /**
   * `always`: no form without `{`. `withParens`: bare `opt` is fine, `opt(x)`
   * is not. Unset: the grammar makes the block optional (`if`, `while`).
   */
  body?: "always" | "withParens";
}

const HEADER_RULES = new Map<string, HeaderRule>([
  ["IF", { hasParens: true, parenRequired: true }],
  ["WHILE", { hasParens: true }],
  ["OPT", { hasParens: true, body: "withParens" }],
  ["PAR", { hasParens: true, body: "withParens" }],
  ["CRITICAL", { hasParens: true, body: "withParens" }],
  ["SECTION", { hasParens: true, body: "withParens" }],
  ["REF", { hasParens: true, parenRequired: true }],
  ["ELSE", {}],
  ["TRY", { body: "always" }],
  ["CATCH", { hasParens: true, body: "always" }],
  ["FINALLY", { body: "always" }],
]);

// Tokens the `atom` rule takes alone. A header text of one such token keeps its
// own kind, so `if(3` stays a number and `if("a b` stays a string.
const ATOM_KINDS = new Set([
  "ID",
  "DIGIT_LEADING_NAME",
  "CSTRING",
  "USTRING",
  "INT",
  "FLOAT",
  "MONEY",
  "NUMBER_UNIT",
  "TRUE",
  "FALSE",
  "NIL",
]);

function matchingBrace(tokens: readonly HeaderToken[], open: number): number {
  let depth = 0;
  for (let index = open; index < tokens.length; index++) {
    const { kind } = tokens[index];
    if (kind === "OBRACE") depth++;
    else if (kind === "CBRACE" && --depth === 0) return index;
  }
  return -1;
}

// A brace ends the search: a condition holds no block, except that of a
// creation (`if(new A() {}) {}`), which the grammar allows inside an expression.
function matchingClose(tokens: readonly HeaderToken[], open: number): number {
  let depth = 0;
  let creationDepth = -1;
  for (let index = open; index < tokens.length; index++) {
    const { kind } = tokens[index];
    if (kind === "OPAR") depth++;
    else if (kind === "CPAR") {
      if (--depth === 0) return index;
    } else if (kind === "NEW") creationDepth = depth;
    else if (kind === "OBRACE" && creationDepth === depth) {
      index = matchingBrace(tokens, index);
      if (index < 0) return -1;
      creationDepth = -1;
    } else if (kind === "OBRACE" || kind === "CBRACE") return -1;
  }
  return -1;
}

export function planHeaderRecovery(
  tokens: readonly HeaderToken[],
): HeaderRecoveryPlan {
  const plan = new HeaderRecoveryPlan();

  // Ends an unclosed header at the end of its line. Returns the index of the
  // last header token, or -1 when nothing follows or the line has its block.
  const closeHeaderLine = (open: number, isRef: boolean): number => {
    const { line } = tokens[open];
    let end = open;
    while (
      tokens[end + 1].kind !== "EOF" &&
      tokens[end + 1].kind !== "OBRACE" &&
      tokens[end + 1].line === line
    ) {
      end++;
    }
    const following = tokens[end + 1];
    if (following.kind === "EOF") return -1;
    if (following.kind === "OBRACE" && following.line === line) return -1;

    if (isRef) {
      // A ref header is a list of names, not free text: `ref(x,` is complete
      // once closed. The grammar requires one name and a `)`.
      plan.insertAfter(end, ...(end === open ? ["ID", "CPAR"] : ["CPAR"]));
      plan.errors.push({ at: end + 1, expected: "')'" });
      return end;
    }

    const isSingleAtom = end === open + 1 && ATOM_KINDS.has(tokens[end].kind);
    if (end > open && !isSingleAtom) {
      // `a ==` has no expression form, and `)` would not end it: ANTLR would
      // drop that `)` and take the next line as the right operand. The text of
      // an unfinished line becomes one free-text name.
      plan.merge(open + 1, end);
    }
    plan.insertAfter(end, "CPAR");
    return end;
  };

  // A `}` with no `{` to match, after a header that has no `{`, means the header
  // lost its `{` while the `}` of its body is still there: `} else` typed over
  // `} else {` inside a block (#714). Such a header gets a `{` alone, so the
  // body's `}` closes the body and not the enclosing block. Without such a `}`
  // the header gets `{}` (#670) instead.
  const unmatchedCloses: number[] = [];
  let depth = 0;
  tokens.forEach(({ kind }, index) => {
    if (kind === "OBRACE") depth++;
    else if (kind === "CBRACE" && --depth < 0) {
      unmatchedCloses.push(index);
      depth = 0;
    }
  });
  const takeUnmatchedCloseAfter = (index: number): boolean => {
    const at = unmatchedCloses.findIndex((close) => close > index);
    if (at < 0) return false;
    unmatchedCloses.splice(at, 1);
    return true;
  };

  for (let index = 0; index < tokens.length; index++) {
    const keyword = tokens[index];
    const rule = HEADER_RULES.get(keyword.kind);
    if (!rule) continue;
    const next = tokens[index + 1];
    if (next.kind === "EOF") break; // Nothing follows, so nothing can be swallowed.
    if (keyword.kind === "ELSE" && next.kind === "IF") continue; // IF's rule applies.

    let headerEnd = index;
    let hasParens = false;
    if (rule.hasParens && next.kind === "OPAR") {
      hasParens = true;
      const close = matchingClose(tokens, index + 1);
      headerEnd =
        close >= 0 ? close : closeHeaderLine(index + 1, keyword.kind === "REF");
      if (headerEnd < 0) continue;
    } else if (rule.parenRequired) {
      // `if x {` on one line keeps the grammar's own recovery.
      if (next.line === keyword.line) continue;
      plan.insertAfter(
        index,
        ...(keyword.kind === "REF" ? ["OPAR", "ID", "CPAR"] : ["OPAR", "CPAR"]),
      );
      plan.errors.push({ at: index + 1, expected: "'('" });
    }

    const needsBody =
      rule.body === "always" || (rule.body === "withParens" && hasParens);
    const following = tokens[headerEnd + 1];
    const bodyMissing = following.kind !== "EOF" && following.kind !== "OBRACE";
    if (bodyMissing && takeUnmatchedCloseAfter(headerEnd)) {
      plan.insertAfter(headerEnd, "OBRACE");
      plan.errors.push({ at: headerEnd + 1, expected: "'{'" });
    } else if (needsBody && bodyMissing) {
      plan.insertAfter(headerEnd, "OBRACE", "CBRACE");
      plan.errors.push({ at: headerEnd + 1, expected: "'{'" });
    }
    index = headerEnd;
  }
  planReturnLines(tokens, plan);
  return plan;
}

const NAME_KINDS = new Set(["ID", "DIGIT_LEADING_NAME", "CSTRING", "USTRING"]);

// ADR 0007. `return` reads only what is on its own line.
// - `return B->A: msg` is an async return: `return` takes the kind of `@return`,
//   so both forms parse and render alike. `return B->A.m()` (a call, not a
//   message) keeps its reading. `return A: msg` (ADR 0008) does the same, with
//   no caller, like `@return A: msg`.
// - A `return` with nothing after it on its line is an empty return: `;` is
//   added, so the next line is a statement and not the return value.
function planReturnLines(
  tokens: readonly HeaderToken[],
  plan: HeaderRecoveryPlan,
): void {
  const merged = new Set<number>();
  for (const [first, last] of plan.merges) {
    for (let index = first; index <= last; index++) merged.add(index);
  }
  const onLine = (index: number, line: number) =>
    index < tokens.length &&
    tokens[index].kind !== "EOF" &&
    tokens[index].line === line;

  tokens.forEach(({ kind, line }, index) => {
    if (kind !== "RETURN" || merged.has(index)) return;
    const next = tokens[index + 1];
    if (!next || next.kind === "EOF") return;

    if (
      onLine(index + 1, line) &&
      NAME_KINDS.has(next.kind) &&
      onLine(index + 2, line) &&
      tokens[index + 2].kind === "ARROW"
    ) {
      const afterTo = index + 4;
      const isCall =
        onLine(afterTo, line) &&
        (tokens[afterTo].kind === "DOT" || tokens[afterTo].kind === "OPAR");
      if (!isCall) plan.retype(index, "ANNOTATION_RET");
      return;
    }

    // ADR 0008: `return A: msg` has no caller, like `@return A: msg`.
    if (
      onLine(index + 1, line) &&
      NAME_KINDS.has(next.kind) &&
      onLine(index + 2, line) &&
      tokens[index + 2].kind === "COL"
    ) {
      plan.retype(index, "ANNOTATION_RET");
      return;
    }

    if (next.kind === "CBRACE" || next.kind === "SCOL") return;
    if (next.line !== line) plan.insertAfter(index, "SCOL");
  });
}

// ANTLR tokens and the generated lexer have no useful TypeScript types here;
// src/parser/index.ts treats them the same way.
type Token = any;

// Extended below with its protected lexer fields, which the JS types omit.
const lexerClass = sequenceLexer as any;
const EOF = -1;

class RecoveringLexer extends lexerClass {
  /** True when recovery reported a syntax error, so the tree is not error-free. */
  reportedHeaderError = false;
  private recovered: Token[] | null = null;
  private nextIndex = 0;

  nextToken(): Token {
    if (!this.recovered) this.recovered = this.lexAndRecover();
    const last = this.recovered.length - 1;
    return this.recovered[Math.min(this.nextIndex++, last)];
  }

  private lexAndRecover(): Token[] {
    const tokens: Token[] = [];
    let token: Token;
    do {
      token = super.nextToken();
      tokens.push(token);
    } while (token.type !== EOF);

    // Position in `tokens` (all channels) of each token the parser sees.
    const positions: number[] = [];
    tokens.forEach((t, position) => {
      if (t.channel === 0) positions.push(position);
    });
    const visible = positions.map((position) => tokens[position]);
    const plan = planHeaderRecovery(
      visible.map((t) => ({
        kind: t.type === EOF ? "EOF" : lexerClass.symbolicNames[t.type],
        line: t.line,
      })),
    );

    for (const { at, expected } of plan.errors) {
      this.reportedHeaderError = true;
      const offending = visible[at];
      this.getErrorListenerDispatch().syntaxError(
        this,
        null,
        offending.line,
        offending.column,
        `missing ${expected} at '${offending.text}'`,
        null,
      );
    }
    return plan.apply(
      tokens,
      (index) => positions[index],
      (token, kind) => this.emptyTokenAfter(kind, token),
      (token, kind, last) => this.rewrite(token, kind, last),
    );
  }

  // Retype without changing source spelling; a merge reads the whole range.
  private rewrite(token: Token, kind?: string, last?: Token): Token {
    return this._factory.create(
      token.source,
      last ? lexerClass.ID : lexerClass[kind!],
      last ? this._input.getText(token.start, last.stop) : token.text,
      token.channel,
      token.start,
      last ? last.stop : token.stop,
      token.line,
      token.column,
    );
  }

  // No width: it starts right after the token it follows, so source ranges and
  // text stay those of the real tokens.
  private emptyTokenAfter(kind: string, before: Token): Token {
    return this._factory.create(
      before.source,
      lexerClass[kind],
      "",
      0,
      before.stop + 1,
      before.stop,
      before.line,
      before.column + (before.stop - before.start) + 1,
    );
  }
}

export const HeaderRecoveringLexer =
  RecoveringLexer as unknown as typeof sequenceLexer;
