import { listenToPointerDrag } from "@/store/interaction/listenToPointerDrag";
import { useCommitCode } from "@/store/useCommitCode";
import { useEffect } from "react";
import { useAtomValue, useStore } from "jotai";
import {
  codeAtom,
  diagramElementAtom,
  enableMessageReorderAtom,
  messageReorderDragAtom,
  messageReorderDropAtom,
  messageReorderPendingAtom,
} from "@/store/Store";
import { reorderMessageInDsl } from "@/utils/messageReorderTransform";
import { canAtom } from "@/store/interaction/interactionAtom";
import { parseStatementKey } from "@/positioning/vertical/StatementIdentifier";

const DRAG_THRESHOLD = 4;

/**
 * The statement row under the pointer and which half of it the pointer is in.
 * Touch implicitly captures pointer events on the handle, so `event.target`
 * stays on that handle even while the finger crosses another message; touch
 * therefore hit-tests with `elementFromPoint` and must land inside the diagram.
 */
export const rowUnderPointer = (
  event: PointerEvent,
  diagramElement: HTMLElement | null | undefined,
): { key: string; place: "before" | "after" } | null => {
  const hit =
    event.pointerType === "touch"
      ? document.elementFromPoint(event.clientX, event.clientY)
      : (event.target as Element | null);
  const target =
    event.pointerType === "touch" && !diagramElement?.contains(hit)
      ? null
      : hit;
  const row = target?.closest?.(
    ".statement-container[data-statement-key]",
  ) as HTMLElement | null;
  const key = row?.getAttribute("data-statement-key");
  if (!row || !key) {
    return null;
  }
  const rect = row.getBoundingClientRect();
  return {
    key,
    place: event.clientY < rect.top + rect.height / 2 ? "before" : "after",
  };
};

/**
 * The message drag-to-reorder session. Call it once, from the root `Block`;
 * it owns the body cursor, the window pointer listeners and the DSL rewrite.
 */
export const useMessageReorderDrag = () => {
  const store = useStore();
  const commitCode = useCommitCode();
  const drag = useAtomValue(messageReorderDragAtom);
  const pending = useAtomValue(messageReorderPendingAtom);
  const active = Boolean(drag || pending);
  const canReorder = useAtomValue(canAtom("reorder"));

  useEffect(() => {
    const clear = () => {
      store.set(messageReorderPendingAtom, null);
      store.set(messageReorderDragAtom, null);
      store.set(messageReorderDropAtom, null);
    };
    if (!canReorder) {
      clear();
      return;
    }
    if (!active) return;

    const enabled = () =>
      store.get(enableMessageReorderAtom) && store.get(canAtom("reorder"));
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "grabbing";

    const cleanup = listenToPointerDrag(
      (event) => {
        if (!enabled()) return;
        const source = store.get(messageReorderDragAtom);
        const pending = store.get(messageReorderPendingAtom);
        if (!source) {
          if (
            !pending ||
            Math.max(
              Math.abs(event.clientX - pending.startX),
              Math.abs(event.clientY - pending.startY),
            ) < DRAG_THRESHOLD
          )
            return;
          store.set(messageReorderDragAtom, pending.key);
          store.set(messageReorderPendingAtom, null);
        }

        const row = rowUnderPointer(event, store.get(diagramElementAtom));
        const from = source ?? pending?.key;
        // Mouse rows publish the drop through their bubbling handler. Touch
        // cannot, because its handle captured the pointer at press time.
        if (event.pointerType === "touch") {
          store.set(messageReorderDropAtom, row?.key !== from ? row : null);
        } else if (source && (!row || row.key === from)) {
          store.set(messageReorderDropAtom, null);
        }
      },
      () => {
        const source = store.get(messageReorderDragAtom);
        const drop = store.get(messageReorderDropAtom);
        if (enabled() && source && drop && drop.key !== source) {
          const next = reorderMessageInDsl({
            code: store.get(codeAtom),
            sourceRange: parseStatementKey(source),
            targetRange: parseStatementKey(drop.key),
            place: drop.place,
          });
          commitCode(next, { action: "message_reordered" });
        }
        clear();
      },
      clear,
    );

    return () => {
      cleanup();
      document.body.style.cursor = previousCursor;
    };
  }, [active, canReorder, commitCode, store]);
};
