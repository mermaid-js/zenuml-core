type Replacement = { position: readonly [number, number]; text: string };

export const replaceDslRange = (
  code: string,
  start: number,
  end: number,
  text: string,
) => code.slice(0, start) + text + code.slice(end);

/** Apply half-open source edits from right to left so earlier offsets stay valid. */
export function applyDslEdits(
  code: string,
  edits: readonly Replacement[],
): string {
  for (const {
    position: [start, end],
    text,
  } of [...edits].sort((a, b) => b.position[0] - a.position[0])) {
    code = replaceDslRange(code, start, end, text);
  }
  return code;
}

/** Editable labels use inclusive token offsets rather than splice boundaries. */
export const labelRange = (start: number, label: string): [number, number] => [
  start,
  start + label.length - 1,
];
