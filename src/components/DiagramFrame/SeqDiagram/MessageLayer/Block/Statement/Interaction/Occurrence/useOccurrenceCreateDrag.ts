import { useAtomValue, useSetAtom } from "jotai";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  beginMessageDragAtom,
  diagramElementAtom,
  enableMessageInsertionAtom,
} from "@/store/Store";
import { useCan } from "@/store/interaction/useCan";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import { clientToLocal, rectToLocal } from "@/utils/diagramCoords";

/**
 * A drag from an activation bar creates a message from its participant,
 * added at the end of the call's block. Spread `startCreateDrag` on the
 * bar; presses on its collapse control, its messages, its nested block or
 * an editing field do not start one.
 */
export function useOccurrenceCreateDrag(props: {
  context: any;
  participant: string;
  enableCreateDrag?: boolean;
}) {
  const messageInsertionEnabled = useAtomValue(enableMessageInsertionAtom);
  const canCreateMessage = useCan("createMessage");
  const canHover = useCan("hoverAffordance");
  const diagramElement = useAtomValue(diagramElementAtom);
  const beginDrag = useSetAtom(beginMessageDragAtom);
  const { block } = invocationLayoutOf(props.context);
  const stats = block?.stat?.() || [];
  const insertIndex = props.context?.Statements?.()?.length ?? stats.length;

  const dragEnabled =
    !!props.enableCreateDrag && messageInsertionEnabled && canCreateMessage;
  // The crosshair and the title are hover hints. A running create drag keeps
  // `createMessage` (it must finish) but not `hoverAffordance`.
  const showDragHint = dragEnabled && canHover;

  const startCreateDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragEnabled || !diagramElement) {
      return;
    }

    const currentTarget = event.currentTarget as HTMLDivElement;
    const target = event.target as HTMLElement | null;
    const nestedBlockElement = Array.from(currentTarget.children).find(
      (child) => child.classList.contains("block"),
    );
    if (
      target?.closest(".occurrence-collapsible-header") ||
      target?.closest(".message") ||
      (nestedBlockElement?.contains(target) ?? false) ||
      target?.closest("[contenteditable='true']")
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const { centerX: sourceX } = rectToLocal(
      diagramElement,
      currentTarget.getBoundingClientRect(),
    );
    const { y: sourceY } = clientToLocal(
      diagramElement,
      event.clientX,
      event.clientY,
    );

    beginDrag({
      source: props.participant,
      sourceX,
      sourceY,
      insertIndex,
      blockContext: block ?? null,
      hostContext: props.context,
    });
  };

  return {
    /** `data-cap` for the input gate: set while the host allows insertion. */
    cap:
      props.enableCreateDrag && messageInsertionEnabled
        ? "createMessage"
        : undefined,
    showDragHint,
    startCreateDrag,
  };
}
