import { atom, type Atom, type WritableAtom } from "jotai";
import {
  createMessageDragAtom,
  enableParticipantStyleEditingAtom,
  enableWritingAnimationAtom,
  messageReorderAtom,
  modeAtom,
  renderCodeAtom,
  RenderMode,
  selectedAtom,
  textEditingAtom,
} from "@/store/Store";

/**
 * Diagram interaction policy (ADR 0002).
 *
 * The diagram is in exactly one primary interaction state. Each state allows
 * a fixed set of capabilities; every on-canvas control asks `can()` (through
 * `useCan`) instead of AND-ing its own subset of atoms.
 *
 * Embedder flags (`enable*Atom`) are orthogonal: a component still checks its
 * own flag, because one capability can span several flags (`createMessage`
 * covers message insertion and divider insertion).
 */

export type InteractionState =
  | { kind: "idle" }
  | { kind: "participantEditor"; participant: string }
  | { kind: "messageMenu"; start: number; end: number }
  | { kind: "gapMenu"; id: string }
  | { kind: "createDrag"; source: string }
  | { kind: "reorderDrag"; key: string }
  | { kind: "writingHeld" };

/** The primary states that are stored, not derived (P2): open menus. */
export type MenuState = Extract<
  InteractionState,
  { kind: "messageMenu" } | { kind: "gapMenu" }
>;

export const CAPABILITIES = [
  "select",
  "insertParticipant",
  "createMessage",
  "reorder",
  "collapse",
  "textEdit",
  "hoverAffordance",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

type Setter = <V>(target: WritableAtom<unknown, [V], void>, value: V) => void;

/**
 * Every primary state in one table: the capabilities it allows, whether a
 * press outside its surface leaves it (a drag holds the pointer; only Escape
 * ends it), and how leaving it writes the atoms that hold it.
 */
const STATES: Record<
  InteractionState["kind"],
  { allows: readonly Capability[]; press?: true; exit?: (set: Setter) => void }
> = {
  idle: { allows: CAPABILITIES },
  // Click another participant to switch, click away to close. The editor's
  // own slots and pickers are its active surface and are not gated here.
  participantEditor: {
    allows: ["select"],
    press: true,
    exit: (set) => set(selectedAtom, []),
  },
  // Reorder is allowed for the selected message only
  // (`useCanReorderMessage`); the menu's own items are not gated here. A
  // selected message whose menu is closed is `idle`.
  messageMenu: {
    allows: ["select", "reorder", "textEdit"],
    press: true,
    exit: (set) => set(openMenuAtom, null),
  },
  // Only the gap menu's own item (insert divider) works; it is not gated.
  gapMenu: { allows: [], press: true, exit: (set) => set(openMenuAtom, null) },
  // Each drag keeps its own capability so the drag can complete. The create
  // drag selected its source participant; cancelling drops both.
  createDrag: {
    allows: ["createMessage"],
    exit: (set) => {
      set(createMessageDragAtom, null);
      set(selectedAtom, []);
    },
  },
  reorderDrag: {
    allows: ["reorder"],
    exit: (set) => set(messageReorderAtom, null),
  },
  // ADR 0009: the diagram draws gated text, so its token offsets do not match
  // the document. Nothing may write code; collapse only changes the view.
  // ADR 0009: the rendered text's token offsets may not match the document.
  // Collapse is safe because it changes the view without writing source.
  writingHeld: { allows: ["collapse"] },
};

/** Whether a press outside the surface of `state` leaves it. */
export const pressExits = (state: InteractionState) =>
  !!STATES[state.kind].press;

export interface PolicyContext {
  mode: RenderMode;
  /** Overlay: a text editor is active somewhere in this diagram. */
  textEditing: boolean;
}

export const can = (
  state: InteractionState,
  cap: Capability,
  { mode, textEditing }: PolicyContext,
): boolean => {
  // Collapse only changes the view, so it stays live in `RenderMode.Static`:
  // mermaid renders static diagrams and users collapse fragments there.
  if (mode !== RenderMode.Dynamic && cap !== "collapse") return false;
  // Text editing nests inside any state: nothing outside the active editor.
  if (textEditing && cap !== "textEdit") return false;
  return STATES[state.kind].allows.includes(cap);
};

/**
 * The open menu, stored (ADR 0002, P2). At most one menu is open per
 * diagram: entering a menu replaces whichever menu was open (R1). Write it
 * only through `enterMenuAtom` / `exitMenuAtom`.
 */
export const openMenuAtom = atom<MenuState | null>(null);

/** Open `menu`; the menu that was open, if any, closes (R1). */
export const enterMenuAtom = atom(null, (_get, set, menu: MenuState) => {
  set(openMenuAtom, menu);
});

export type MenuRef = { kind: "messageMenu" } | { kind: "gapMenu"; id: string };

/**
 * Close `menu` if it is the open one. An owner closing a menu that another
 * owner has since replaced must not close the newer menu.
 */
export const exitMenuAtom = atom(null, (get, set, menu: MenuRef) => {
  const open = get(openMenuAtom);
  if (!open || open.kind !== menu.kind) return;
  if (open.kind === "gapMenu" && menu.kind === "gapMenu" && open.id !== menu.id)
    return;
  set(openMenuAtom, null);
});

/**
 * The primary state derived from the atoms that already hold it (P1): drags
 * and the participant editor. `null` when none of them owns the diagram.
 *
 * Order matters: an occurrence create-drag also selects its participant, so
 * drags win over selection.
 */
export const derivedInteractionAtom = atom<InteractionState | null>((get) => {
  // ADR 0009: while the diagram draws gated text, editing is off.
  if (get(enableWritingAnimationAtom) && get(renderCodeAtom) !== null) {
    return { kind: "writingHeld" };
  }
  const createDrag = get(createMessageDragAtom);
  if (createDrag) return { kind: "createDrag", source: createDrag.source };

  const reorderKey = get(messageReorderAtom)?.key;
  if (reorderKey) return { kind: "reorderDrag", key: reorderKey };

  const selected = get(selectedAtom);
  if (get(enableParticipantStyleEditingAtom) && selected.length === 1) {
    return { kind: "participantEditor", participant: selected[0] };
  }
  return null;
});

/**
 * The diagram's primary interaction state.
 *
 * Drags and the participant editor are derived (`derivedInteractionAtom`).
 * Open menus are stored in `openMenuAtom` (P2). A selected message whose menu
 * is closed is idle. A derived state wins over a stored menu; from P3 the
 * `InteractionController` also drops that menu (`yieldMenuAtom`), so it does
 * not come back when the derived state ends.
 */
export const interactionAtom = atom<InteractionState>(
  (get) => get(derivedInteractionAtom) ?? get(openMenuAtom) ?? { kind: "idle" },
);

/**
 * R1 for derived states (P3): entering a drag or the participant editor exits
 * the stored menu in the model, whichever code path entered it.
 */
export const yieldMenuAtom = atom(null, (get, set) => {
  if (get(derivedInteractionAtom) && get(openMenuAtom)) set(openMenuAtom, null);
});

/**
 * Exit `state` in the model, if it is still the current state. This atom
 * only writes the atoms that hold the state; owners that need side effects
 * on exit (keep a selection, schedule a reselect) register an exit listener
 * with `useInteractionExit`.
 */
export const exitInteractionAtom = atom(
  null,
  (get, set, state: InteractionState) => {
    if (get(interactionAtom).kind === state.kind)
      STATES[state.kind].exit?.(set);
  },
);

/**
 * The state whose own UI shows (P4): the participant editor, a menu or a
 * drag's preview. `null` while idle, in `RenderMode.Static`, and while a text
 * edit overlays the state (the state stays; its UI comes back when the edit
 * ends). A surface reads this instead of combining the atoms itself.
 */
export const activeSurfaceAtom = atom<InteractionState | null>((get) => {
  if (get(modeAtom) !== RenderMode.Dynamic || get(textEditingAtom)) return null;
  const state = get(interactionAtom);
  return state.kind === "idle" ? null : state;
});

const canAtoms = new Map<Capability, Atom<boolean>>();

/** `can(cap)` for the diagram that owns the Jotai store. */
export const canAtom = (cap: Capability): Atom<boolean> => {
  let a = canAtoms.get(cap);
  if (!a) {
    a = atom((get) =>
      can(get(interactionAtom), cap, {
        mode: get(modeAtom),
        textEditing: get(textEditingAtom),
      }),
    );
    canAtoms.set(cap, a);
  }
  return a;
};
