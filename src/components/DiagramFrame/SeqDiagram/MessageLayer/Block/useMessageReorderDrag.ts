import { listenToPointerDrag } from "@/store/interaction/listenToPointerDrag";
import { useCommitCode } from "@/store/useCommitCode";
import { useEffect } from "react";
import { useAtomValue, useStore } from "jotai";
import {
  codeAtom,
  diagramElementAtom,
  enableMessageReorderAtom,
  messageReorderAtom,
  type MessageDrop,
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
): MessageDrop | null => {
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
  const active = Boolean(useAtomValue(messageReorderAtom));
  const canReorder = useAtomValue(canAtom("reorder"));

  useEffect(() => {
    const clear = () => store.set(messageReorderAtom, null);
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
        const session = store.get(messageReorderAtom);
        if (!session) return;
        if (
          session.phase === "pending" &&
          Math.max(
            Math.abs(event.clientX - session.startX),
            Math.abs(event.clientY - session.startY),
          ) < DRAG_THRESHOLD
        )
          return;

        const row = rowUnderPointer(event, store.get(diagramElementAtom));
        // Mouse rows publish the drop through their bubbling handler. Touch
        // cannot, because its handle captured the pointer at press time.
        const touch = event.pointerType === "touch";
        const drop = row?.key !== session.key && touch ? row : null;
        if (
          session.phase === "pending" ||
          touch ||
          !row ||
          row.key === session.key
        ) {
          if (session.phase === "pending" || session.drop !== drop)
            store.set(messageReorderAtom, {
              phase: "dragging",
              key: session.key,
              drop,
            });
        }
      },
      () => {
        const session = store.get(messageReorderAtom);
        if (
          enabled() &&
          session?.phase === "dragging" &&
          session.drop &&
          session.drop.key !== session.key
        ) {
          const { key, drop } = session;
          const next = reorderMessageInDsl({
            code: store.get(codeAtom),
            sourceRange: parseStatementKey(key),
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
