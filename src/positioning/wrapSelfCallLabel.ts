import { measureTextWithFont } from "./WidthProviderFunc";

const FONT_SIZE = "15px";

const CJK =
  "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}";
const JOINED = "\\p{M}\\u200d\\ufe0f";
const END = `[\\p{P}\\p{S}${JOINED}]*\\s*`;
const CJK_CHARACTER = `[${CJK}][\\p{P}${JOINED}]*\\s*`;
/**
 * Where a line may end, best first: after a word with its punctuation and
 * spaces (or one CJK character), after a camelCase hump, after any character.
 * A finer level only splits a piece that is wider than a whole line. The
 * pieces of each level together cover the whole text.
 */
const LEVELS = [
  `${CJK_CHARACTER}|[^\\s\\p{P}\\p{S}${CJK}]*${END}`,
  `\\p{Lu}*[^\\s\\p{P}\\p{S}\\p{Lu}]*${END}`,
  `[^${JOINED}][${JOINED}]*|[${JOINED}]+`,
].map((level) => new RegExp(level, "gu"));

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
