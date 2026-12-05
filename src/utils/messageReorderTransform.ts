import { moveDslBlock } from "./dslEdits";

export const reorderMessageInDsl = ({
  code,
  sourceRange,
  targetRange,
  place,
}: {
  code: string;
  sourceRange: [number, number];
  targetRange: [number, number];
  place: "before" | "after";
}) => moveDslBlock(code, sourceRange, targetRange, place);
