import type { MessageEdit } from "@/utils/messageEdit";
import {
  enableMessageReorderAtom,
  onMessageClickAtom,
  selectedMessageAtom,
} from "@/store/Store";
import { useCan, useCanReorderMessage } from "@/store/interaction/useCan";
import { useAtomValue, useSetAtom } from "jotai";
import { useRef } from "react";

export function useMessageSelection(
  edit: MessageEdit,
  allowReorder = true,
  canSetRange = edit.inlineLabel.every((value) => value != null),
  requireSelection = false,
) {
  const [start, end] = edit.inlineLabel;
  const ref = useRef<HTMLDivElement>(null);
  const notify = useAtomValue(onMessageClickAtom);
  const selected = useAtomValue(selectedMessageAtom);
  const select = useSetAtom(selectedMessageAtom);
  const enabled = useAtomValue(enableMessageReorderAtom);
  const canSelect = useCan("select");
  const isSelected =
    // A creation without a label range historically matches an empty selection.
    selected?.start === start &&
    selected?.end === end &&
    (!requireSelection || !!selected);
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
      notify(edit, ref.current);
    },
  };
}
