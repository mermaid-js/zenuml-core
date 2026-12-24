import { indentOf } from "./StringUtil";
import { labelRange, replaceDslRange } from "./dslEdits";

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
  const indent = indentOf(line);
  const trimmed = line.trimStart();
  const prefix = type === "alt" ? "if(" : `${type}(`;
  const header = `${prefix}condition) {`;
  const innerIndent = `${indent}  `;
  const replacement = `${indent}${header}\n${innerIndent}${trimmed}\n${indent}}`;
  const lineTail = lineHead + line.length;
  const nextCode = replaceDslRange(code, lineHead, lineTail, replacement);
  const conditionStart = lineHead + indent.length + prefix.length;
  return {
    code: nextCode,
    conditionPosition: labelRange(conditionStart, "condition"),
  };
};
