import { getLineHead } from "./StringUtil";

type StatementRange = { start: { start: number }; stop: { stop: number } };

export const getLineTail = (code: string, offset: number) => {
  const next = code.indexOf("\n", offset);
  return next === -1 ? code.length : next + 1;
};

export function withInsertedLabel(code: string, start: number, label: string) {
  return {
    code,
    labelPosition: [start, start + label.length - 1] as [number, number],
  };
}

/** Insert a DSL statement on its own line and select just its editable label. */
export function insertStatementLine(
  code: string,
  statements: StatementRange[],
  index: number,
  prefix: string,
  label: string,
  suffix = "",
) {
  const offset =
    statements.length === 0
      ? code.length
      : index >= statements.length
        ? getLineTail(code, statements[statements.length - 1].stop.stop)
        : getLineHead(code, statements[index].start.start);
  const leading = offset > 0 && code[offset - 1] !== "\n" ? "\n" : "";
  const trailing = offset < code.length && code[offset] !== "\n" ? "\n" : "";

  return withInsertedLabel(
    code.slice(0, offset) +
      leading +
      prefix +
      label +
      suffix +
      trailing +
      code.slice(offset),
    offset + leading.length + prefix.length,
    label,
  );
}
