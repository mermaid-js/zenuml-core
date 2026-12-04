import { useCallback } from "react";
import { useSetAtom } from "jotai";
import { pendingEditableRangeAtom } from "@/store/Store";

/** Ask the label at this inclusive range to enter editing after the DOM commit. */
export function useRequestInlineEdit() {
  const setPending = useSetAtom(pendingEditableRangeAtom);
  return useCallback(
    (start: number, end: number) =>
      setPending({ start, end, token: Date.now() }),
    [setPending],
  );
}
