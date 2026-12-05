import { getLineHead, getPrevLineHead, indentOf } from "./StringUtil";
import { replaceDslRange } from "./dslEdits";

export type StyleComment = {
  isComment: boolean;
  hasStyleBrackets: boolean;
  styles: string[];
};

// An unclosed bracket is part of the note, not a style list.
const comment = /^\s*\/\/\s*(?:\[([^\]]*)\])?/;
const splitStyles = (text = "") =>
  text
    .split(",")
    .map((style) => style.trim())
    .filter(Boolean);

export const parseStyleComment = (prevLine: string): StyleComment => {
  const match = comment.exec(prevLine);
  return {
    isComment: !!match,
    hasStyleBrackets: match?.[1] !== undefined,
    styles: splitStyles(match?.[1]),
  };
};

export const toggleMessageStyle = ({
  code,
  messageStart,
  style,
}: {
  code: string;
  messageStart: number;
  style: string;
}): string => {
  const end = getLineHead(code, messageStart);
  const previous = getPrevLineHead(code, messageStart);
  const line = code.slice(previous, end);
  const match = comment.exec(line);
  const prior = splitStyles(match?.[1]);
  const styles = prior.includes(style)
    ? prior.filter((entry) => entry !== style)
    : [...prior, style];
  const note = match ? line.slice(match[0].length).trim() : "";
  const content = [styles.length && `[${styles.join(", ")}]`, note]
    .filter(Boolean)
    .join(" ");
  const indent = indentOf(match ? line : code.slice(end));
  return replaceDslRange(
    code,
    match ? previous : end,
    end,
    !match || content ? `${indent}// ${content}\n` : "",
  );
};
