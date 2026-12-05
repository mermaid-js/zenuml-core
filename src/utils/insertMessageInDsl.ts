import { indentOf } from "./StringUtil";
import { editWithLabel, lineRange } from "./dslEdits";
import { insertStatementLine } from "./insertStatementLine";

type InsertMessageInput = {
  code: string;
  from: string;
  to: string;
  signature?: string;
  blockContext?: any;
  hostContext?: any;
  insertIndex: number;
};

const spell = (name: string) => (name.includes(" ") ? `"${name}"` : name);

export const insertMessageInDsl = ({
  code,
  from,
  to,
  signature = "newMessage()",
  blockContext,
  hostContext,
  insertIndex,
}: InsertMessageInput) => {
  const prefix = `${spell(from)}->${spell(to)}.`;
  const block = blockContext ?? hostContext?.braceBlock?.()?.block?.();
  if (!block && hostContext) {
    const range = lineRange(code, [
      hostContext.start.start,
      hostContext.stop.stop,
    ]);
    const original = code.slice(...range);
    const indent = indentOf(original.replace(/\n$/, ""));
    const tail = original.endsWith("\n") ? "\n" : "";
    return editWithLabel(
      code,
      range,
      `${indent}${original.replace(/\n$/, "").trimStart()} {\n${indent}  ${prefix}`,
      signature,
      `\n${indent}}${tail}`,
    );
  }
  return insertStatementLine(
    code,
    block?.stat?.() || [],
    insertIndex,
    prefix,
    signature,
  );
};
