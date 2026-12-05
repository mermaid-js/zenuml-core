import { getLineHead, getLineTail, indentOf } from "./StringUtil";
import { replaceDslRange } from "./dslEdits";

type ReorderMessageInput = {
  code: string;
  sourceRange: [number, number];
  targetRange: [number, number];
  place: "before" | "after";
};

const baseIndentLength = (text: string) =>
  indentOf(text.split("\n").find((line) => line.trim()) ?? "").length;

function shiftIndent(text: string, delta: number) {
  if (delta === 0) return text;
  const prefix = delta > 0 ? " ".repeat(delta) : "";
  return text
    .split("\n")
    .map((line) => {
      if (!line) return line;
      return prefix
        ? prefix + line
        : line.slice(Math.min(indentOf(line).length, -delta));
    })
    .join("\n");
}

export const reorderMessageInDsl = ({
  code,
  sourceRange,
  targetRange,
  place,
}: ReorderMessageInput) => {
  const [sourceStart, sourceEnd] = sourceRange;
  const [targetStart, targetEnd] = targetRange;
  const sourceLineStart = getLineHead(code, sourceStart);
  const sourceLineEnd = getLineTail(code, sourceEnd);
  const targetLineStart = getLineHead(code, targetStart);
  const targetLineEnd = getLineTail(code, targetEnd);

  if (sourceLineStart === targetLineStart) {
    return code;
  }

  const sourceText = code.slice(sourceLineStart, sourceLineEnd);
  const targetText = code.slice(targetLineStart, targetLineEnd);
  const withoutSource = replaceDslRange(
    code,
    sourceLineStart,
    sourceLineEnd,
    "",
  );
  const targetBoundary = place === "before" ? targetLineStart : targetLineEnd;
  const insertionPoint =
    targetBoundary -
    (sourceLineStart < targetLineStart ? sourceText.length : 0);
  const movedBlock = shiftIndent(
    sourceText,
    baseIndentLength(targetText) - baseIndentLength(sourceText),
  );
  const needsLeadingNewline =
    insertionPoint > 0 &&
    withoutSource[insertionPoint - 1] !== "\n" &&
    !movedBlock.startsWith("\n");
  const needsTrailingNewline =
    insertionPoint < withoutSource.length &&
    withoutSource[insertionPoint] !== "\n" &&
    !movedBlock.endsWith("\n");
  const movedText = `${needsLeadingNewline ? "\n" : ""}${movedBlock}${
    needsTrailingNewline ? "\n" : ""
  }`;

  return replaceDslRange(
    withoutSource,
    insertionPoint,
    insertionPoint,
    movedText,
  );
};
