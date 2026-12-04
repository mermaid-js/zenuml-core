export type WrapFragmentType = "alt" | "loop" | "opt" | "par";

type WrapMessageInput = {
  code: string;
  line: string;
  lineHead: number;
  type: WrapFragmentType;
};

export const wrapMessageInFragment = ({
  code,
  line,
  lineHead,
  type,
}: WrapMessageInput) => {
  const indent = line.match(/^\s*/)?.[0] ?? "";
  const trimmed = line.trimStart();
  const prefix = type === "alt" ? "if(" : `${type}(`;
  const header = `${prefix}condition) {`;
  const innerIndent = `${indent}  `;
  const replacement = `${indent}${header}\n${innerIndent}${trimmed}\n${indent}}`;
  const lineTail = lineHead + line.length;
  const nextCode = code.slice(0, lineHead) + replacement + code.slice(lineTail);
  const conditionStart = lineHead + indent.length + prefix.length;
  const conditionEnd = conditionStart + "condition".length - 1;
  return {
    code: nextCode,
    conditionPosition: [conditionStart, conditionEnd] as [number, number],
  };
};
