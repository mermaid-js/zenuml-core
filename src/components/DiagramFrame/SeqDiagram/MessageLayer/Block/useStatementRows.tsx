import { useAtom, useAtomValue, useSetAtom } from "jotai";
import type { PointerEvent } from "react";
import {
  enableMessageReorderAtom,
  messageReorderAtom,
  selectedAtom,
  selectedMessageAtom,
} from "@/store/Store";
import { useCan } from "@/store/interaction/useCan";
import {
  exitMenuAtom,
  interactionAtom,
} from "@/store/interaction/interactionAtom";

/**
 * The reorder behaviour of a block's statement rows: a press on a row's
 * reorder handle starts a reorder, and a drag over a row marks the drop
 * before or after it. Call once per block; `row(key)` gives one row's
 * classes, attributes, handlers and drop line.
 */
export function useStatementRows() {
  const [reorder, setReorder] = useAtom(messageReorderAtom);
  const dragged = reorder?.phase === "dragging" ? reorder : null;
  const enableMessageReorder = useAtomValue(enableMessageReorderAtom);
  const canReorder = useCan("reorder");
  // A row reveals its reorder handle on hover only when hover affordances are
  // allowed (idle), or when the row is part of the current state: the moving
  // message of a reorder, or the selected message of an open menu (the other
  // rows render no handle then).
  const canHover = useCan("hoverAffordance");
  const interactionKind = useAtomValue(interactionAtom).kind;
  const setSelectedMessage = useSetAtom(selectedMessageAtom);
  const setSelectedParticipants = useSetAtom(selectedAtom);
  const exitMenu = useSetAtom(exitMenuAtom);
  // Unlike every other editing surface, this drag used to run with no
  // `enable*` flag and no respect for `RenderMode.Static` — a render-only
  // host (SVG export, a static embed) could have its diagram silently
  // rewritten by an accidental drag. `reorder` also covers the mode, text
  // editing and any other interaction that owns the diagram (ADR 0002).
  const reorderEnabled = enableMessageReorder && canReorder;

  return (statementKey: string) => {
    const reorderState = reorder?.key === statementKey ? reorder.phase : "idle";
    const hoverReveal =
      canHover || interactionKind === "messageMenu" || reorderState !== "idle";
    return {
      className: {
        "select-none": reorderState !== "idle",
        "cursor-grabbing": reorderState === "dragging",
      },
      props: {
        "data-statement-key": statementKey,
        "data-reorder-state": reorderState,
        "data-hover-reveal": hoverReveal ? undefined : "off",
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
          if (!reorderEnabled || event.button !== 0) {
            return;
          }
          const target = event.target as HTMLElement | null;
          if (!target?.closest(".message-reorder-handle")) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          // R1: the reorder drag replaces the open message menu.
          exitMenu({ kind: "messageMenu" });
          setSelectedMessage(null);
          setSelectedParticipants([]);
          setReorder({
            phase: "pending",
            key: statementKey,
            startX: event.clientX,
            startY: event.clientY,
          });
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
          if (!dragged || !reorderEnabled) {
            return;
          }
          if (statementKey === dragged.key) {
            return;
          }
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          setReorder({
            ...dragged,
            drop: {
              key: statementKey,
              place:
                event.clientY < rect.top + rect.height / 2 ? "before" : "after",
            },
          });
        },
      },
      dropLine: dragged?.drop?.key === statementKey && (
        <div
          className="absolute left-0 right-0 h-0.5 bg-sky-500 z-20"
          style={{
            [dragged.drop.place === "before" ? "top" : "bottom"]: -8,
          }}
        />
      ),
    };
  };
}
