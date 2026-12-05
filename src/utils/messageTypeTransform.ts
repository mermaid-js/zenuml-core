import { indentOf } from "./StringUtil";
import { labelRange, replaceDslRange } from "./dslEdits";

export type MessageArrowType = "sync" | "async" | "return" | "creation";

type TransformMessageTypeInput = {
  line: string;
  currentType: MessageArrowType;
  targetType: MessageArrowType;
  source?: string;
  target?: string;
  signature?: string;
};

function statement(body: string, input: TransformMessageTypeInput) {
  const {
    currentType: from,
    targetType: to,
    source,
    target,
    signature,
  } = input;
  if (from === to || !target) return null;
  const caller = source && source !== "_STARTER_" ? source : "";
  const arrow = to === "return" ? "-->" : "->";
  if (from === "sync") {
    if (!signature || (to === "return" && !caller)) return null;
    if (to === "creation") return `new ${target}(${signature})`;
    return `${caller ? caller + arrow : ""}${target}: ${signature}`;
  }

  if (from === "creation" && to === "sync") {
    const creation = /^new\s+(\w+)\s*\(([^)]*)\)$/.exec(body);
    const name = creation?.[2].trim();
    return caller && creation && name && /^\w+$/.test(name)
      ? `${caller}->${creation[1]}.${name}()`
      : null;
  }

  const message = /^(.*?)\s*(?:-->|->)\s*(.*?)\s*:(.*)$/.exec(body);
  if (!message) return null;
  const [, sender, recipient, content] = message;
  if (to !== "sync") {
    return caller
      ? `${sender.trim()}${arrow}${recipient.trim()}:${content}`
      : null;
  }
  const text = content.trim();
  const method = text.replace(/\(.*\)$/, "");
  if (!method || /\s/.test(method)) return null;
  const prefix = sender.trim() ? sender.trim() + arrow : "";
  return `${prefix}${recipient.trim()}.${text.endsWith(")") ? text : text + "()"}`;
}

export function transformMessageType(
  input: TransformMessageTypeInput,
): string | null {
  const { line } = input;
  if (/\{\s*$/.test(line)) return null;
  const indent = indentOf(line);
  const suffix = line.endsWith(";") ? ";" : "";
  const next = statement(
    line.slice(indent.length, line.length - suffix.length),
    input,
  );
  return next === null ? null : indent + next + suffix;
}

export function retypeMessageInDsl({
  code,
  lineHead,
  ...input
}: TransformMessageTypeInput & { code: string; lineHead: number }) {
  const line = transformMessageType(input);
  if (!line) return null;
  const label = input.signature;
  const offset = label ? line.lastIndexOf(label) : -1;
  return {
    code: replaceDslRange(code, lineHead, lineHead + input.line.length, line),
    line,
    labelPosition:
      label && offset >= 0 ? labelRange(lineHead + offset, label) : null,
  };
}
