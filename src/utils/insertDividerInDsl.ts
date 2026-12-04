import { insertStatementLine } from "./insertStatementLine";

type InsertDividerInput = {
  code: string;
  label?: string;
  blockContext: any;
  insertIndex: number;
};

export const insertDividerInDsl = ({
  code,
  label = "Divider",
  blockContext,
  insertIndex,
}: InsertDividerInput) =>
  insertStatementLine(
    code,
    blockContext?.stat() || [],
    insertIndex,
    "==",
    label,
    "==",
  );
