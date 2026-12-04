import {
  enableMessageReorderAtom,
  onMessageClickAtom,
  selectedMessageAtom,
} from "@/store/Store";
import { useCan, useCanReorderMessage } from "@/store/interaction/useCan";
import { useAtomValue, useSetAtom } from "jotai";
import { useRef } from "react";

export function useMessageSelection(
  context: unknown,
  [start, end]: [number | undefined, number | undefined],
  allowReorder = true,
  canSetRange = start != null && end != null,
) {
  const ref = useRef<HTMLDivElement>(null);
  const notify = useAtomValue(onMessageClickAtom);
  const selected = useAtomValue(selectedMessageAtom);
  const select = useSetAtom(selectedMessageAtom);
  const enabled = useAtomValue(enableMessageReorderAtom);
  const canSelect = useCan("select");
  const isSelected =
    selected?.start === start && selected?.end === end && !!selected;
  const canReorder = useCanReorderMessage(isSelected);

  return {
    ref,
    isSelected,
    reorderEnabled: allowReorder && enabled && canReorder,
    onClick() {
      if (!canSelect || !ref.current) return;
      select(
        canSetRange ? { start: start!, end: end!, token: Date.now() } : null,
      );
      notify(context, ref.current);
    },
  };
}
