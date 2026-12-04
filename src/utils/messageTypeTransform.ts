export type MessageArrowType = "sync" | "async" | "return" | "creation";

type TransformMessageTypeInput = {
  line: string;
  currentType: MessageArrowType;
  targetType: MessageArrowType;
  source?: string;
  target?: string;
  signature?: string;
};

const STARTER = "_STARTER_";

const splitLine = (line: string) => {
  const indent = line.match(/^\s*/)?.[0] || "";
  const content = line.slice(indent.length);
  const semicolon = content.endsWith(";") ? ";" : "";
  const body = semicolon ? content.slice(0, -1) : content;
  return { indent, body, semicolon };
};

const hasInlineBlock = (line: string) => /\{\s*$/.test(line.trimEnd());

const colonMessageParts = (line: string) => {
  const { indent, body, semicolon } = splitLine(line);
  const match = body.match(/^(.*?)\s*(-->|->)\s*(.*?)\s*:(.*)$/);
  if (!match) {
    return null;
  }
  return {
    indent,
    from: match[1].trim(),
    arrow: match[2],
    to: match[3].trim(),
    content: match[4],
    semicolon,
  };
};

const creationLineParts = (line: string) => {
  const { indent, body, semicolon } = splitLine(line);
  const match = body.match(/^new\s+(\w+)\s*\(([^)]*)\)$/);
  if (!match) return null;
  return { indent, target: match[1], args: match[2].trim(), semicolon };
};

const isSyncableContent = (content: string): boolean => {
  const trimmed = content.trim();
  if (!trimmed) return false;
  const methodName = trimmed.replace(/\(.*\)$/, "");
  return methodName.length > 0 && !/\s/.test(methodName);
};

export const transformMessageType = ({
  line,
  currentType,
  targetType,
  source,
  target,
  signature,
}: TransformMessageTypeInput): string | null => {
  if (currentType === targetType || hasInlineBlock(line) || !target)
    return null;
  const hasCaller = Boolean(source && source !== STARTER);

  if (currentType === "sync") {
    if (!signature) return null;
    const { indent, semicolon } = splitLine(line);
    if (targetType === "async") {
      const prefix = hasCaller ? `${source}->${target}` : target;
      return `${indent}${prefix}: ${signature}${semicolon}`;
    }
    if (targetType === "creation") {
      return `${indent}new ${target}(${signature})${semicolon}`;
    }
    return hasCaller
      ? `${indent}${source}-->${target}: ${signature}${semicolon}`
      : null;
  }

  if (currentType === "creation" && targetType === "sync") {
    const parts = creationLineParts(line);
    // A creation's argument must be a single method identifier.
    if (!parts || !hasCaller || !/^\w+$/.test(parts.args)) return null;
    return `${parts.indent}${source}->${parts.target}.${parts.args}()${parts.semicolon}`;
  }

  const colonParts = colonMessageParts(line);
  if (!colonParts) {
    return null;
  }

  if (targetType === "sync") {
    if (!isSyncableContent(colonParts.content)) return null;
    const content = colonParts.content.trim();
    const methodCall = content.endsWith(")") ? content : `${content}()`;
    const prefix = colonParts.from
      ? `${colonParts.from}->${colonParts.to}`
      : colonParts.to;
    return `${colonParts.indent}${prefix}.${methodCall}${colonParts.semicolon}`;
  }

  if (!hasCaller) return null;
  const arrow = targetType === "return" ? "-->" : "->";
  return `${colonParts.indent}${colonParts.from}${arrow}${colonParts.to}:${colonParts.content}${colonParts.semicolon}`;
};

export const canTransformMessageType = (input: TransformMessageTypeInput) =>
  transformMessageType(input) !== null;

type RetypeMessageInput = TransformMessageTypeInput & {
  code: string;
  lineHead: number;
};

/**
 * Re-types the message on `line` (which starts at `lineHead` in `code`).
 * Returns the whole new `code`, the new line, and the label's inclusive
 * `[start, end]` in the new code (`null` when the signature is empty or not
 * on the new line). Returns `null` when the change is not allowed.
 */
export const retypeMessageInDsl = ({
  code,
  lineHead,
  ...input
}: RetypeMessageInput): {
  code: string;
  line: string;
  labelPosition: [number, number] | null;
} | null => {
  const nextLine = transformMessageType(input);
  if (!nextLine) {
    return null;
  }
  const lineTail = lineHead + input.line.length;
  const labelOffset = input.signature
    ? nextLine.lastIndexOf(input.signature)
    : -1;
  let labelPosition: [number, number] | null = null;
  if (labelOffset >= 0 && input.signature) {
    const start = lineHead + labelOffset;
    labelPosition = [start, start + input.signature.length - 1];
  }
  return {
    code: code.slice(0, lineHead) + nextLine + code.slice(lineTail),
    line: nextLine,
    labelPosition,
  };
};
