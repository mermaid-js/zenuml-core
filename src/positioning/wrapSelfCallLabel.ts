import {
  measureSelfCallLabelWidth,
  measureTextWithFont,
} from "./WidthProviderFunc";

/** A self-call's label that takes more than one row. */
export interface WrappedSelfCall {
  /** The assignee's lines; its last one shares a row with `=`. */
  assignee?: readonly string[];
  /** The signature's lines; the first one follows the `=`. */
  signature: readonly string[];
  rows: number;
}

/** The width of the widest row of a self-call's label. */
export function selfCallLabelWidth(
  signature: readonly string[],
  assignee?: string | readonly string[],
): number {
  const names = typeof assignee === "string" ? [assignee] : (assignee ?? []);
  return Math.max(
    ...names.slice(0, -1).map((line) => measureSelfCallLabelWidth(line)),
    ...signature.map((line, i) =>
      measureSelfCallLabelWidth(line, i ? undefined : names.at(-1)),
    ),
  );
}

const FONT_SIZE = "15px";

const CJK =
  "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}";
const JOINED = "\\p{M}\\u200d\\ufe0f";
/** Opening brackets, with a quote or sign after them, go with what follows. */
const OPEN = "(?:\\p{Ps}(?:(?![\\p{Ps}\\p{Pe}])[\\p{P}\\p{S}])*\\s*)*";
/** Other punctuation and an empty pair of brackets go with what is before. */
const closing = (marks: string) =>
  `(?:\\p{Ps}\\s*\\p{Pe}|(?!\\p{Ps})[${marks}${JOINED}])*\\s*`;
const END = closing("\\p{P}\\p{S}");
/**
 * Where a line may end, best first: after a word with its punctuation and
 * spaces (or one CJK character), after a camelCase hump, after any character.
 * A finer level only splits a piece that is wider than a whole line. The
 * pieces of each level together cover the whole text.
 */
const LEVELS = [
  `${OPEN}(?:[${CJK}]${closing("\\p{P}")}|[^\\s\\p{P}\\p{S}${CJK}]*${END})`,
  `${OPEN}\\p{Lu}*[^\\s\\p{P}\\p{S}\\p{Lu}]*${END}`,
  `\\p{Ps}?[^${JOINED}][${JOINED}]*|[${JOINED}]+`,
].map((level) => new RegExp(level, "gu"));

/** Breaks a self-call's label, its assignee included, to fit `room`. */
export function wrapSelfCall(
  label: string,
  assignee: string | undefined,
  room: number,
): WrappedSelfCall {
  if (!assignee) {
    const signature = wrapSelfCallLabel(label, room);
    return { signature, rows: signature.length };
  }
  const equals =
    measureSelfCallLabelWidth("", assignee) -
    measureTextWithFont(assignee, FONT_SIZE);
  const names = wrapSelfCallLabel(assignee, room - equals);
  const signature = wrapSelfCallLabel(
    label,
    room,
    measureSelfCallLabelWidth("", names.at(-1)),
  );
  return {
    ...(names.length > 1 && { assignee: names }),
    signature,
    rows: names.length + signature.length - 1,
  };
}

/**
 * Breaks a self-call's label into lines no wider than `room`; the first line
 * loses `inset` to the assignee drawn before it, and is empty when nothing fits
 * after that. Joined, the lines are the text. Both renderers draw these lines,
 * so neither wraps on its own.
 */
export function wrapSelfCallLabel(
  text: string,
  room: number,
  inset = 0,
): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (candidate: string) =>
    measureTextWithFont(candidate, FONT_SIZE) <=
    (lines.length ? room : room - inset);
  const add = (piece: string) => {
    // After a long assignee even the first piece may need the next line.
    if ((line || (inset && !lines.length)) && !fits(line + piece)) {
      lines.push(line);
      line = "";
    }
    line += piece;
  };
  const split = (piece: string, level: number) => {
    for (const part of piece.match(LEVELS[level]) ?? []) {
      if (!part) continue;
      if (
        level === LEVELS.length - 1 ||
        measureTextWithFont(part, FONT_SIZE) <= room
      )
        add(part);
      else split(part, level + 1);
    }
  };
  split(text, 0);
  if (line) lines.push(line);
  return lines;
}
