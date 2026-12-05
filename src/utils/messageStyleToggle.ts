import { getLineHead, getPrevLineHead, indentOf } from "./StringUtil";
import { replaceDslRange } from "./dslEdits";

const COMMENT_PREFIX = "//";

export type StyleComment = {
  isComment: boolean;
  hasStyleBrackets: boolean;
  styles: string[];
};

/** An unclosed bracket is part of the note, not a style list. */
export const parseStyleComment = (prevLine: string): StyleComment => {
  const line = prevLine.trim();
  const isComment = line.startsWith(COMMENT_PREFIX);
  const match = isComment && /^\/\/\s*\[([^\]]*)\]/.exec(line);
  return {
    isComment,
    hasStyleBrackets: !!match,
    styles: match
      ? match[1]
          .split(",")
          .map((style) => style.trim())
          .filter(Boolean)
      : [],
  };
};

/**
 * Toggle `style` on the `// [...]` annotation above the message that starts
 * at `messageStart`, returning the whole document with that annotation line
 * added, updated, or removed.
 */
export const toggleMessageStyle = ({
  code,
  messageStart,
  style,
}: {
  code: string;
  messageStart: number;
  style: string;
}): string => {
  const lineHead = getLineHead(code, messageStart);
  const prevLineHead = getPrevLineHead(code, messageStart);
  const prevLine = code.slice(prevLineHead, lineHead);
  const parsed = parseStyleComment(prevLine);
  if (!parsed.isComment) {
    const indent = indentOf(code.slice(lineHead));
    return replaceDslRange(
      code,
      lineHead,
      lineHead,
      `${indent}${COMMENT_PREFIX} [${style}]\n`,
    );
  }

  const styles = parsed.styles.includes(style)
    ? parsed.styles.filter((entry) => entry !== style)
    : [...parsed.styles, style];
  const end = parsed.hasStyleBrackets
    ? prevLine.indexOf("]") + 1
    : prevLine.indexOf(COMMENT_PREFIX) + 2;
  const note = prevLine.slice(end).trim();
  const content = [styles.length ? `[${styles.join(", ")}]` : "", note]
    .filter(Boolean)
    .join(" ");
  const annotation = content
    ? `${indentOf(prevLine)}${COMMENT_PREFIX} ${content}\n`
    : "";
  return replaceDslRange(code, prevLineHead, lineHead, annotation);
};
