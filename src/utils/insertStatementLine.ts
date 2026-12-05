import { getLineHead, getLineTail } from "./StringUtil";
import { editWithLabel, lineBreaks, type SourceNode } from "./dslEdits";

/** Insert a DSL statement on its own line and select just its editable label. */
export function insertStatementLine(
  code: string,
  statements: SourceNode[],
  index: number,
  prefix: string,
  label: string,
  suffix = "",
) {
  const last = statements.at(-1);
  const offset = !last
    ? code.length
    : index >= statements.length
      ? getLineTail(code, last.stop.stop)
      : getLineHead(code, statements[index].start.start);
  const [before, after] = lineBreaks(code, offset, "");
  return editWithLabel(
    code,
    [offset, offset],
    before + prefix,
    label,
    suffix + after,
  );
}
