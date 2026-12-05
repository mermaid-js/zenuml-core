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

export function transformMessageType({
  line,
  currentType,
  targetType,
  source,
  target,
  signature,
}: TransformMessageTypeInput): string | null {
  if (currentType === targetType || /\{\s*$/.test(line) || !target) return null;
  const caller = source && source !== "_STARTER_" ? source : "";
  const indent = indentOf(line);
  const suffix = line.endsWith(";") ? ";" : "";
  const body = line.slice(indent.length, line.length - suffix.length);
  const emit = (statement: string) => indent + statement + suffix;

  if (currentType === "sync") {
    if (!signature) return null;
    if (targetType === "creation") return emit(`new ${target}(${signature})`);
    if (targetType === "async") {
      const prefix = caller ? `${caller}->${target}` : target;
      return emit(`${prefix}: ${signature}`);
    }
    return caller ? emit(`${caller}-->${target}: ${signature}`) : null;
  }

  if (currentType === "creation" && targetType === "sync") {
    const creation = /^new\s+(\w+)\s*\(([^)]*)\)$/.exec(body);
    const name = creation?.[2].trim();
    return caller && creation && name && /^\w+$/.test(name)
      ? emit(`${caller}->${creation[1]}.${name}()`)
      : null;
  }

  const message = /^(.*?)\s*(?:-->|->)\s*(.*?)\s*:(.*)$/.exec(body);
  if (!message) return null;
  const [, from, to, content] = message;
  const sender = from.trim();
  const recipient = to.trim();

  if (targetType === "sync") {
    const text = content.trim();
    const method = text.replace(/\(.*\)$/, "");
    if (!method || /\s/.test(method)) return null;
    const prefix = sender ? `${sender}->${recipient}` : recipient;
    return emit(`${prefix}.${text.endsWith(")") ? text : text + "()"}`);
  }

  if (!caller) return null;
  const arrow = targetType === "return" ? "-->" : "->";
  return emit(`${sender}${arrow}${recipient}:${content}`);
}

/** Re-type one line, returning the new document and the new label selection. */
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
