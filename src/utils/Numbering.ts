import type { BlockNode } from "@/parser/AntlrTypes";

export const blockLength = (block: BlockNode | null | undefined): number =>
  block?.stat?.()?.filter((statement) => !statement.divider?.()).length ?? 0;

export const increaseNumber = (number: string, value: number) => {
  if (number) {
    const arr: Array<number | string> = number.split(".");
    arr[arr.length - 1] = Number(arr[arr.length - 1]) + value;
    return arr.join(".");
  } else {
    return String(value);
  }
};
