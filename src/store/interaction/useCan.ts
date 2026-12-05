import { pendingEditableRangeAtom, textEditingAtom } from "@/store/Store";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import {
  activeSurfaceAtom,
  canAtom,
  interactionAtom,
  type Capability,
  type InteractionState,
} from "./interactionAtom";

/**
 * Render gate (ADR 0002, gate A): whether the diagram's current interaction
 * state allows `cap`. Callers still AND their own embedder flag.
 */
export const useCan = (cap: Capability): boolean => useAtomValue(canAtom(cap));

/**
 * The state whose own UI shows (`activeSurfaceAtom`), or `null`. The
 * participant editor and the message menu render while this is their state.
 */
export const useActiveSurface = (): InteractionState | null =>
  useAtomValue(activeSurfaceAtom);

/**
 * The text-edit overlay: a label editor is active in this diagram. It is not
 * a capability; `can()` already folds it in. Read it only for what the
 * policy cannot say: stepping out of an active editor's way (hit-testing)
 * and ending a state when an edit starts inside it.
 */
export const useTextEditing = (): boolean => useAtomValue(textEditingAtom);

/**
 * `reorder` for one message. While the message menu is open, only the
 * selected message (the one the menu belongs to) can be reordered.
 */
export const useCanReorderMessage = (isSelected: boolean): boolean => {
  const canReorder = useCan("reorder");
  const kind = useAtomValue(interactionAtom).kind;
  return canReorder && (kind !== "messageMenu" || isSelected);
};

/**
 * Gate a click-activated control on the state at the moment of the press.
 *
 * Spread `pressProps` on an element that contains the click target. It
 * declares the capability (`data-cap`) for the input gate (gate B), which
 * consumes a press — and its click — that the primary state does not allow.
 *
 * The press-time record covers the text-edit overlay, which gate B leaves
 * alone: a press outside an active label editor ends the edit on blur,
 * before `click` fires, so checking `can` at click time would let that same
 * press also run the control.
 */
export const useCapClick = (cap: Capability, onClick?: () => void) => {
  const allowed = useCan(cap);
  const pressAllowed = useRef<boolean | null>(null);
  return {
    allowed,
    pressProps: {
      "data-cap": cap,
      onPointerDown: () => {
        pressAllowed.current = allowed;
      },
    },
    onClick: () => {
      const ok = pressAllowed.current ?? allowed;
      pressAllowed.current = null;
      if (ok && allowed) onClick?.();
    },
  };
};

/**
 * Why the current state exits: a press outside its active surface (click-away
 * or gate B), or Escape.
 */
export type ExitCause =
  | { type: "press"; target: Element | null }
  | { type: "escape" };

export type ExitListener = (state: InteractionState, cause: ExitCause) => void;

type Store = ReturnType<typeof useStore>;
const exitListeners = new WeakMap<Store, Set<ExitListener>>();

/** The exit listeners registered for the diagram that owns `store`. */
export const exitListenersOf = (store: Store): Set<ExitListener> => {
  let set = exitListeners.get(store);
  if (!set) {
    set = new Set();
    exitListeners.set(store, set);
  }
  return set;
};

/**
 * Run `listener` just before the interaction state exits, while the owner
 * still sees the state it is leaving. The model exit itself is central
 * (`exitInteractionAtom`); a listener only adds the owner's side effects.
 */
export const useInteractionExit = (listener: ExitListener) => {
  const store = useStore();
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const call: ExitListener = (state, cause) => ref.current(state, cause);
    const listeners = exitListenersOf(store);
    listeners.add(call);
    return () => {
      listeners.delete(call);
    };
  }, [store]);
};

/** Ask the label at this inclusive range to enter editing after the DOM commit. */
export function useRequestInlineEdit() {
  const setPending = useSetAtom(pendingEditableRangeAtom);
  return useCallback(
    (start: number, end: number) =>
      setPending({ start, end, token: Date.now() }),
    [setPending],
  );
}

/** Listen for moves until release or cleanup. Each drag still owns its transitions. */
export function listenToPointerDrag(
  move: (event: PointerEvent) => void,
  up: (event: PointerEvent) => void,
  cancel?: () => void,
) {
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up, { once: true });
  if (cancel) window.addEventListener("pointercancel", cancel);
  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (cancel) window.removeEventListener("pointercancel", cancel);
  };
}
