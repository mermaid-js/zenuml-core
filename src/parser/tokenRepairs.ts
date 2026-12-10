import antlr4 from "antlr4";
import { TokenEdits } from "./tokenEdits";
import sequenceParser from "../generated-parser/sequenceParser";

// ANTLR's token and token-stream types are not declared by the JS-inferred
// types, so they are accessed through `any` (see the same note in ./index.ts).
type Token = any;

// Token kinds are read by name; the generated class declares them only as values.
const P = sequenceParser as any;
const DEFAULT_CHANNEL = antlr4.Token.DEFAULT_CHANNEL;
const NAMES = new Set([P.ID, P.DIGIT_LEADING_NAME, P.CSTRING, P.USTRING]);
const SIGNATURE_STARTS = new Set([...NAMES, P.LBRACKET, P.EMOJI_SHORTCODE]);
// After a chain, `name` then one of these starts a new statement.
const NEW_STATEMENT_AFTER_NAME = new Set([P.ARROW, P.COL, P.ASSIGN]);
// An argument list never runs past these.
const ARGUMENTS_END = new Set([P.EOF, P.OBRACE, P.CBRACE, P.SCOL]);

export interface RepairError {
  line: number;
  column: number;
  msg: string;
}

export const byPosition = (a: RepairError, b: RepairError) =>
  a.line - b.line || a.column - b.column;

type DropRule = [
  find: (visible: Token[], index: number) => Token[] | null,
  message: string,
];

const DROP_RULES: DropRule[] = [
  [
    (visible, i) => (isDanglingChainDot(visible, i) ? [visible[i]] : null),
    "extraneous '.' at the end of this call",
  ],
  [incompleteEmojiInCondition, "incomplete emoji in the condition"],
  [
    (visible, i) => (isDotBeforeCloseParen(visible, i) ? [visible[i]] : null),
    "extraneous '.' before ')'",
  ],
];

/**
 * While a call is being typed it has no `)` yet, or it ends in a `.`. The tokens
 * carry the one fact the grammar cannot see: where the line breaks are. This pass
 * uses them to finish the call before the parser runs, so the next statement
 * stays a statement:
 *
 * | Source               | Tokens the parser sees  |
 * | ---------------------|-------------------------|
 * | `A.b(`               | `A.b()`                 |
 * | `A.b(x` + `A.c()`    | `A.b(x)` + `A.c()`      |
 * | `A.b(` + `A.c()`     | `A.b()` + `A.c()`       |
 * | `A.b(x,` + `y`       | `A.b(x,y)`              |
 * | `A.b().` + `if(x) {` | `A.b()` + `if(x) {`     |
 *
 * Every `(` in a valid document has its `)`, and a chain's `.` is always followed
 * by a signature, so apart from the case below line breaks only decide among
 * parses of a broken document.
 *
 * A valid document is not out of reach in one case. `B.` + `c.d()` is the valid
 * chain `B.c.d()` to the grammar, and so is `B.b(x).` + `c.d()`. When the first
 * line ends in that `.` and the next begins `name.`, the line break wins: the
 * first line is a message of its own and the next line starts a statement.
 *
 * | Source                | Tokens the parser sees   |
 * | ----------------------|--------------------------|
 * | `B.` + `A.c()`        | `B.;` + `A.c()`          |
 * | `B.b(x).` + `A.c()`   | `B.b(x)` + `A.c()`       |
 * | `B.b().c.` + `A.d()`  | `B.b().c` + `A.d()`      |
 *
 * @returns one error per repair, because the source is still incomplete.
 */
export function repairIncompleteCalls(stream: Token): RepairError[] {
  const errors: RepairError[] = [];
  const edits = new TokenEdits<number, ")" | ";">();
  const remove = (token: Token) => edits.remove(token.tokenIndex);
  const report = (token: Token, msg: string, columnOffset = 0) => {
    errors.push({ line: token.line, column: token.column + columnOffset, msg });
  };
  // Each rule finds the tokens to drop at one position, and says why.
  const drop = (tokens: Token[], [find, message]: DropRule) =>
    tokens.forEach((_token, index) => {
      const found = find(tokens, index);
      found?.forEach(remove);
      if (found) report(found[0], message);
    });

  // An emoji begun after a dot but not followed by its method name yet
  // (`A.[`, `A.[lo`, `A.[lock]`) is dropped, so the message draws as `A.`.
  // The other passes then see the tokens the parser will see.
  const all: Token[] = visibleTokens(stream);
  drop(all, [
    incompleteEmojiAfterDot,
    "incomplete emoji: the method name is missing",
  ]);
  const visible = all.filter((t) => !edits.removed(t.tokenIndex));

  for (const index of unclosedCallParens(visible)) {
    const open = visible[index];
    const last = lastArgumentToken(visible, index);
    // `b(x,` and `b(x.` have a separator with nothing after it.
    const separator = last > index && isSeparator(visible[last]);
    if (separator) remove(visible[last]);
    edits.insertAfter(visible[separator ? last - 1 : last].tokenIndex, ")");
    report(open, "missing ')' for the '(' of this call", 1);
  }

  DROP_RULES.forEach((rule) => drop(visible, rule));

  let depth = 0;
  visible.forEach((token, index) => {
    if (token.type === P.OPAR) depth++;
    else if (token.type === P.CPAR) depth = Math.max(0, depth - 1);
    if (depth === 0 && isDanglingTargetDot(visible, index)) {
      // `A.b.` names a chain member, not the target: drop the dot, as in `b(x).`.
      if (visible[index - 2]?.type === P.DOT) remove(token);
      else edits.insertAfter(token.tokenIndex, ";");
      report(token, "extraneous '.' at the end of this line");
    }
  });

  if (errors.length === 0) return errors;

  stream.tokens = edits.apply(stream.tokens, (index) => index, emptyToken);
  stream.tokens.forEach((t: Token, i: number) => {
    t.tokenIndex = i;
  });
  errors.sort(byPosition);
  return errors;
}

/**
 * `[` or `[ name` between a condition's `(` and its `)`: an emoji still being
 * typed (`critical([war)`). A condition's `(` follows a keyword, not a name.
 * Left alone, the `[` ends the condition and the rest parses as a section
 * fragment or a self-call.
 */
function incompleteEmojiInCondition(
  visible: Token[],
  index: number,
): Token[] | null {
  const open = visible[index];
  const bracket = visible[index + 1];
  if (
    open.type !== P.OPAR ||
    NAMES.has(visible[index - 1]?.type) ||
    bracket?.type !== P.LBRACKET
  ) {
    return null;
  }
  const name = visible[index + 2];
  if (name?.type === P.CPAR) return [bracket];
  if (NAMES.has(name?.type) && visible[index + 3]?.type === P.CPAR) {
    return [bracket, name];
  }
  return null;
}

/**
 * The tokens `[`, `[ name` or `[ name ]` that follow the `.` at `index` and end
 * their line: an emoji with no method name after it. `methodName` is
 * `emoji? name`, so this is never valid; left alone, the grammar reads it as a
 * new statement from an emoji participant.
 */
function incompleteEmojiAfterDot(
  visible: Token[],
  index: number,
): Token[] | null {
  const open = visible[index + 1];
  if (visible[index].type !== P.DOT || open?.type !== P.LBRACKET) return null;
  const emoji = [open];
  const sameLine = (t: Token | undefined) =>
    t !== undefined && t.type !== P.EOF && t.line === open.line;
  let next = visible[index + 2];
  if (sameLine(next) && NAMES.has(next.type)) {
    emoji.push(next);
    next = visible[index + 3];
    if (sameLine(next) && next.type === P.RBRACKET) {
      emoji.push(next);
      next = visible[index + 4];
    }
  }
  return sameLine(next) ? null : emoji;
}

/** Indexes into `visible` of the call parens that have no `)`. */
function unclosedCallParens(visible: Token[]): number[] {
  const open: { index: number; call: boolean }[] = [];
  visible.forEach((token, index) => {
    if (token.type === P.OPAR) {
      // A plain paren inside a call must close too: `A.b((x` needs two.
      const call =
        NAMES.has(visible[index - 1]?.type) || open.some((o) => o.call);
      open.push({ index, call });
    } else if (token.type === P.CPAR) {
      open.pop();
    }
  });
  return open.filter((o) => o.call).map((o) => o.index);
}

/** The arguments of an unclosed call end with the line, unless a comma goes on. */
function lastArgumentToken(visible: Token[], open: number): number {
  let last = open;
  for (let i = open + 1; !ARGUMENTS_END.has(visible[i].type); i++) {
    const previous = visible[i - 1];
    const goesOn =
      visible[i].line === previous.line ||
      previous.type === P.COMMA ||
      (i === open + 1 && lineEndsInComma(visible, i));
    if (!goesOn) break;
    last = i;
  }
  return last;
}

/** A `,` at the end of this line means an argument list was begun here. */
function lineEndsInComma(visible: Token[], start: number): boolean {
  let i = start;
  while (
    visible[i + 1].type !== P.EOF &&
    visible[i + 1].line === visible[start].line
  ) {
    i++;
  }
  return visible[i].type === P.COMMA;
}

function isSeparator(token: Token): boolean {
  return token.type === P.COMMA || token.type === P.DOT;
}

/** The `.` in `A.b().`, when what follows cannot continue the chain. */
function isDanglingChainDot(visible: Token[], index: number): boolean {
  if (visible[index].type !== P.DOT || visible[index - 1]?.type !== P.CPAR) {
    return false;
  }
  const next = visible[index + 1];
  if (!SIGNATURE_STARTS.has(next.type)) return true;
  return (
    NAMES.has(next.type) &&
    (NEW_STATEMENT_AFTER_NAME.has(visible[index + 2]?.type) ||
      startsNextLineWithDot(visible, index))
  );
}

/**
 * The `.` in `(br.)`: a name, then a dot with `)` right after it. The dot needs
 * a method name, so this is never valid; left alone, it cuts the enclosing
 * condition or call and `br.` becomes a message of its own.
 */
function isDotBeforeCloseParen(visible: Token[], index: number): boolean {
  return (
    visible[index].type === P.DOT &&
    NAMES.has(visible[index - 1]?.type) &&
    visible[index + 1]?.type === P.CPAR
  );
}

/**
 * The `.` in `B.`, when it ends its line and the next line begins `name.`. The
 * dot cannot be told from a chain by the grammar (`B.` + `c.d()` is the chain
 * `B.c.d()`), so the line break decides: the dot ends the message, and `name.`
 * starts another.
 */
function isDanglingTargetDot(visible: Token[], index: number): boolean {
  const token = visible[index];
  return (
    token.type === P.DOT &&
    NAMES.has(visible[index - 1]?.type) &&
    startsNextLineWithDot(visible, index)
  );
}

/** The tokens after `visible[index]` are `name .` on a later line. */
function startsNextLineWithDot(visible: Token[], index: number): boolean {
  const [next, after] = [visible[index + 1], visible[index + 2]];
  return (
    next !== undefined &&
    next.line > visible[index].line &&
    NAMES.has(next.type) &&
    after?.type === P.DOT
  );
}

/** An empty range at the end of the anchor, so source offsets stay real. */
function emptyToken(previous: Token, text: ")" | ";"): Token {
  const token = previous.clone();
  token.type = text === ")" ? P.CPAR : P.SCOL;
  token.text = text;
  token.channel = DEFAULT_CHANNEL;
  token.start = previous.stop + 1;
  token.stop = previous.stop;
  return token;
}

// What a `@return` that carries a message or a call continues with.
const MESSAGE_PUNCTUATION = new Set([
  P.ARROW,
  P.RETURN_ARROW,
  P.MINUS,
  P.COL,
  P.DOT,
  P.OPAR,
  P.ASSIGN,
]);
// What may end the statement before a statement that starts with `A.b:`.
const STATEMENT_END = new Set([
  P.SCOL,
  P.OBRACE,
  P.CBRACE,
  P.CPAR,
  P.EVENT_PAYLOAD_LXR,
  P.EVENT_END,
  P.DIVIDER,
  P.TITLE_END,
]);

/**
 * Half-typed `@return` lines, which only the token stream can settle (#672). Like
 * `repairIncompleteCalls`, this runs only for a document the parser rejected, so
 * a valid document never changes.
 *
 * | Source                  | Tokens the parser sees      |
 * | ------------------------|-----------------------------|
 * | `@return` + `}`         | `}`                         |
 * | `@return x y`           | `return` `x y` (one token)  |
 *
 * - `@return` needs a `from->to`. With nothing after it, or with only names on
 *   its line, the grammar's error recovery would use the next token for it: `}`
 *   of the enclosing block, or `x` as a self-call.
 * - With nothing after it, it is hidden, as for any other stray token.
 * - With only names after it, it is read as `return` with those names as its
 *   label, which is what `return x` draws.
 *
 * @returns one error per repair, because the source is still incomplete.
 */
export function repairLooseTokens(stream: Token): RepairError[] {
  readDotColonAsArrow(stream);
  readInAsName(stream);
  const visible = visibleTokens(stream);
  const errors: RepairError[] = [];

  visible.forEach((token, index) => {
    if (token.type === P.ANNOTATION_RET) {
      const label = looseReturnLabel(visible, index);
      if (!label) return;
      if (label.length === 0) {
        token.channel = antlr4.Token.HIDDEN_CHANNEL;
      } else {
        readAsReturn(token, label);
      }
      errors.push({
        line: token.line,
        column: token.column,
        msg:
          label.length === 0
            ? "'@return' needs a 'from->to: message' to be a return"
            : "'@return' needs a 'from->to: message'; read as 'return'",
      });
    }
  });

  errors.sort(byPosition);
  return errors;
}

/**
 * `C.b: x` is valid DSL (a half-typed call, then an async message), so unlike the
 * repairs above this one also runs on a document that parses. It changes no
 * token count and reports no error: the document stays as valid as it was.
 * Idempotent.
 */
export function readDotColonAsArrow(stream: Token): void {
  const visible = visibleTokens(stream);
  visible.forEach((token, index) => {
    if (isDotForArrow(visible, index)) {
      token.type = P.ARROW;
      token.text = "->";
    }
  });
}

/**
 * `in` is a keyword only in a fragment condition (`forEach(x in xs)`), where
 * the condition's `(` follows a keyword. Anywhere else (a call argument such as
 * `read(in)`, a method or participant name) it is an ordinary name, which the
 * grammar cannot read while the lexer types it `IN`. Valid DSL either way, so
 * like `readDotColonAsArrow` this runs on every document and reports nothing.
 * Idempotent.
 */
export function readInAsName(stream: Token): void {
  // For each open paren: does it belong to a call (its `(` follows a name,
  // or it sits inside a call)?
  const open: boolean[] = [];
  let previous: Token | undefined;
  for (const token of visibleTokens(stream)) {
    if (token.type === P.OPAR) {
      open.push(
        (previous !== undefined && NAMES.has(previous.type)) ||
          open.some(Boolean),
      );
    } else if (token.type === P.CPAR) {
      open.pop();
    } else if (token.type === P.IN && (open.length === 0 || open.at(-1))) {
      token.type = P.ID;
    }
    previous = token;
  }
}

/**
 * `@return x y` becomes `return x y` with the label as one token, so the return
 * is labelled `x y` and no word becomes a self-call. The label token keeps the
 * source range of all its words; the other words leave the default channel.
 */
function readAsReturn(annotation: Token, label: Token[]): void {
  annotation.type = P.RETURN;
  annotation.text = "return";
  const [first, ...rest] = label;
  const last = label[label.length - 1];
  if (rest.length > 0) {
    first.text = first.getInputStream().getText(first.start, last.stop);
    first.stop = last.stop;
  }
  rest.forEach((t) => {
    t.channel = antlr4.Token.HIDDEN_CHANNEL;
  });
}

function visibleTokens(stream: Token): Token[] {
  stream.fill();
  return stream.tokens.filter((t: Token) => t.channel === DEFAULT_CHANNEL);
}

/**
 * The tokens a loose `@return` takes with it: none when it carries a message.
 * `undefined` when it is a real `@return` or the next statement.
 */
function looseReturnLabel(
  visible: Token[],
  index: number,
): Token[] | undefined {
  const next = visible[index + 1];
  if (next.type === P.CBRACE) return [];

  const label: Token[] = [];
  for (
    let i = index + 1;
    NAMES.has(visible[i].type) && visible[i].line === visible[index].line;
    i++
  ) {
    label.push(visible[i]);
  }
  if (label.length === 0) return undefined;
  const after = visible[index + 1 + label.length];
  return MESSAGE_PUNCTUATION.has(after.type) ? undefined : label;
}

/**
 * `C.b: x`: a `.` between two names with a `:` right after them, on one line, at
 * the start of a statement. The user typed `.` where `->` was meant (`A->b: x`;
 * `A.b(x)` is the other reading). The grammar reads `C.` and `b: x` as two
 * messages and a phantom participant. The arrow keeps every name and the text.
 * A longer chain, an assignment and a `.` at the end of a line are not touched.
 */
function isDotForArrow(visible: Token[], index: number): boolean {
  const [from, dot, to, colon] = [-1, 0, 1, 2].map((d) => visible[index + d]);
  if (!from || dot.type !== P.DOT || !colon) return false;
  if (!NAMES.has(from.type) || !NAMES.has(to.type) || colon.type !== P.COL) {
    return false;
  }
  if (new Set([from, dot, to, colon].map((t) => t.line)).size !== 1) {
    return false;
  }
  const before = visible[index - 2];
  return (
    !before ||
    STATEMENT_END.has(before.type) ||
    (NAMES.has(before.type) && before.line < from.line)
  );
}
