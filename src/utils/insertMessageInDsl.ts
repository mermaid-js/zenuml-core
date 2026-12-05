import { getLineHead, getLineTail, indentOf } from "./StringUtil";
import { replaceDslRange } from "./dslEdits";
import { insertStatementLine, withInsertedLabel } from "./insertStatementLine";

type InsertMessageInput = {
  code: string;
  from: string;
  to: string;
  signature?: string;
  blockContext?: any;
  hostContext?: any;
  insertIndex: number;
};

const quoteParticipantIfNecessary = (name: string) =>
  name.includes(" ") ? `"${name}"` : name;

export const insertMessageInDsl = ({
  code,
  from,
  to,
  signature = "newMessage()",
  blockContext,
  hostContext,
  insertIndex,
}: InsertMessageInput) => {
  const prefix = `${quoteParticipantIfNecessary(from)}->${quoteParticipantIfNecessary(to)}.`;
  const resolvedBlockContext =
    blockContext ?? hostContext?.braceBlock?.()?.block?.();

  if (!resolvedBlockContext && hostContext) {
    const lineStart = getLineHead(code, hostContext.start.start);
    const lineEnd = getLineTail(code, hostContext.stop.stop);
    const originalLine = code.slice(lineStart, lineEnd).replace(/\n$/, "");
    const indent = indentOf(originalLine);
    const trimmedLine = originalLine.trimStart();
    const innerIndent = `${indent}  `;
    const trailingNewline =
      lineEnd > 0 && code[lineEnd - 1] === "\n" ? "\n" : "";
    const beforeLabel = `${indent}${trimmedLine} {\n${innerIndent}${prefix}`;
    const replacement = `${beforeLabel}${signature}\n${indent}}${trailingNewline}`;
    return withInsertedLabel(
      replaceDslRange(code, lineStart, lineEnd, replacement),
      lineStart + beforeLabel.length,
      signature,
    );
  }

  return insertStatementLine(
    code,
    resolvedBlockContext?.stat?.() || [],
    insertIndex,
    prefix,
    signature,
  );
};
