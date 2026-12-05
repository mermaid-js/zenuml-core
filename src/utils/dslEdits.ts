import { getLineHead, getLineTail, indentOf } from "./StringUtil";

export type Range = readonly [number, number];
export type Replacement = { position: Range; text: string };
export type SourceNode = { start: { start: number }; stop: { stop: number } };

export const tokenRange = ({ start, stop }: SourceNode): Range => [
  start.start,
  stop.stop + 1,
];

export const lineRange = (code: string, [start, end]: Range): Range => [
  getLineHead(code, start),
  getLineTail(code, end),
];

export const replaceDslRange = (
  code: string,
  start: number,
  end: number,
  text: string,
) => code.slice(0, start) + text + code.slice(end);

/** Apply half-open source edits from right to left so earlier offsets stay valid. */
export function applyDslEdits(code: string, edits: readonly Replacement[]) {
  for (const { position, text } of [...edits].sort(
    (a, b) => b.position[0] - a.position[0],
  )) {
    code = replaceDslRange(code, ...position, text);
  }
  return code;
}

/** Editable labels use inclusive token offsets rather than splice boundaries. */
export const labelRange = (start: number, label: string): [number, number] => [
  start,
  start + label.length - 1,
];

export function editWithLabel(
  code: string,
  position: Range,
  prefix: string,
  label: string,
  suffix: string,
) {
  return {
    code: replaceDslRange(code, ...position, prefix + label + suffix),
    labelPosition: labelRange(position[0] + prefix.length, label),
  };
}

/** Source at the insertion boundary determines whether it needs a line break. */
export function lineBreaks(code: string, offset: number, text: string) {
  return [
    offset > 0 && code[offset - 1] !== "\n" && !text.startsWith("\n")
      ? "\n"
      : "",
    offset < code.length && code[offset] !== "\n" && !text.endsWith("\n")
      ? "\n"
      : "",
  ];
}

const blockIndent = (text: string) =>
  indentOf(text.split("\n").find((line) => line.trim()) ?? "").length;

export function moveDslBlock(
  code: string,
  source: Range,
  target: Range,
  place: "before" | "after",
) {
  const [start, end] = lineRange(code, source);
  const [left, right] = lineRange(code, target);
  if (start === left) return code;

  let block = code.slice(start, end);
  const delta = blockIndent(code.slice(left, right)) - blockIndent(block);
  if (delta) {
    const padding = " ".repeat(Math.max(delta, 0));
    block = block
      .split("\n")
      .map((line) => {
        if (!line) return line;
        return padding
          ? padding + line
          : line.slice(Math.min(indentOf(line).length, -delta));
      })
      .join("\n");
  }

  const remainder = replaceDslRange(code, start, end, "");
  const boundary = place === "before" ? left : right;
  const offset = boundary - (start < left ? end - start : 0);
  const [before, after] = lineBreaks(remainder, offset, block);
  return replaceDslRange(remainder, offset, offset, before + block + after);
}
