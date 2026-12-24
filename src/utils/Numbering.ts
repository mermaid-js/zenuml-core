import type { BlockNode } from "@/parser/AntlrTypes";

export const blockLength = (block: BlockNode | null | undefined): number =>
  block?.stat?.()?.filter((statement) => !statement.divider?.()).length ?? 0;

export const increaseNumber = (number: string, value: number) => {
  if (!number) return String(value);
  const last = number.lastIndexOf(".") + 1;
  return number.slice(0, last) + (Number(number.slice(last)) + value);
};
