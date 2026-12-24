import type { MessageEdit } from "@/utils/messageEdit";
import { atom } from "jotai";
import { atomWithLocalStorage, atomWithFunctionValue } from "./utils.ts";
import { RootContext, Participants } from "@/parser";
import { OrderedParticipants, _STARTER_ } from "@/parser/OrderedParticipants";
import WidthProviderOnBrowser, {
  WidthProviderOnCanvas,
} from "../positioning/WidthProviderFunc";
import type { WidthFunc } from "../positioning/Coordinate";
import { Coordinates } from "../positioning/Coordinates";
import { layoutOf } from "@/svg/walkStatements";
import type { CodeRange } from "../parser/CodeRange";
import type { DiagramPalette } from "../surface";
import { createIdentityTracker } from "@/parser/identity/identityKeys";

export const resolveWidthProvider = (): WidthFunc => {
  const urlParam =
    typeof location !== "undefined"
      ? new URLSearchParams(location.search).get("WIDTH_PROVIDER")
      : null;
  const mode =
    (urlParam || import.meta.env.VITE_WIDTH_PROVIDER) === "canvas"
      ? "canvas"
      : "browser";
  return mode === "canvas" ? WidthProviderOnCanvas : WidthProviderOnBrowser;
};

/*
 * RenderMode
 * Static: Compatible with Mermaid which renders once and never updates. It also disables sticky participants.
 * Dynamic: Render once and update when code changes
 */
export const enum RenderMode {
  Static = "static",
  Dynamic = "dynamic",
}

export const codeAtom = atom("");
/** A monotonically increasing request id observed after React commits. */
export const renderRevisionAtom = atom(0);
export const committedRenderRevisionAtom = atom(0);

/**
 * `enableWritingAnimation` (ADR 0009). Experimental, off by default. While
 * on, `render()` gates incomplete text before the diagram parses it.
 */
export const enableWritingAnimationAtom = atom(false);

/**
 * The gated text the diagram draws while it differs from `codeAtom`; `null`
 * when the diagram draws the raw text. Only `rootContextAtom` reads it, and
 * only while the option is on: editing controls, `onContentChange`,
 * `parse()` and `renderToSvg` keep the raw text.
 */
export const renderCodeAtom = atom<string | null>(null);

/**
 * Writing-time motion (ADR 0009, Decision 4). Internal and off: it is not a
 * `Config` option. Only the prototype and trial pages set it, until gates G5
 * and G6 pass. `"gated"` plays while `enableWritingAnimation` is on (trial
 * arm C); `"raw"` plays on every raw frame without the gate (trial arm B).
 */
export type WritingMotion = false | "gated" | "raw";
export const writingMotionAtom = atom<WritingMotion>(false);

/** Whether writing-time motion plays now (Dynamic mode only). */
export const writingMotionActiveAtom = atom((get) => {
  const motion = get(writingMotionAtom);
  if (!motion || get(modeAtom) !== RenderMode.Dynamic) return false;
  return motion === "raw" || get(enableWritingAnimationAtom);
});

/** Stroke time D in ms, from the typing tempo (ADR 0009, Decision 4). */
export const writingStrokeAtom = atom(240);

export const rootContextAtom = atom((get) => {
  const gated = get(enableWritingAnimationAtom) ? get(renderCodeAtom) : null;
  const code = gated ?? get(codeAtom);
  if (!code.trim()) return null;
  return RootContext(code);
});

/**
 * One identity tracker per store. A read-only atom with no dependencies is
 * created once per store, so two diagrams never share the previous parse.
 */
const identityTrackerAtom = atom(() => createIdentityTracker());

/**
 * Identity keys of the current parse (ADR 0009, gate G7): statements,
 * fragment sections and header participants and groups keep their key while
 * the text around them changes. Components use them as React keys.
 */
export const identityKeysAtom = atom((get) =>
  get(identityTrackerAtom).update(get(rootContextAtom)),
);

/** Visible participants that can be used by canvas insertion controls. */
export const insertableParticipantsAtom = atom((get) =>
  OrderedParticipants(get(rootContextAtom)).filter(
    ({ name }) => name !== _STARTER_,
  ),
);

export const participantsAtom = atom((get) => {
  const rootContext = get(rootContextAtom);
  if (!rootContext) return Participants(null);
  return Participants(rootContext);
});

export const coordinatesAtom = atom(
  (get) => new Coordinates(get(rootContextAtom), resolveWidthProvider()),
);

/** Created participants' tops from the shared layout walk. */
export const creationTopsAtom = atom((get) => {
  const rootContext = get(rootContextAtom);
  const { selfCallLines } = get(coordinatesAtom);
  return rootContext
    ? layoutOf(rootContext, { selfCallLines }).creationTops
    : null;
});

/** The statement key that draws each created participant's box. */
export const creatorsAtom = atom(
  (get) => layoutOf(get(rootContextAtom)).creators,
);

/** The theme every instance starts with and falls back to. */
export const DEFAULT_THEME = "theme-default";
export const themeAtom = atom(DEFAULT_THEME);
export const paletteAtom = atom<DiagramPalette | undefined>(undefined);

export const enableScopedThemingAtom = atom<boolean>(false);

export const enableMultiThemeAtom = atom(true);

export const scaleAtom = atom(1);

export const selectedAtom = atom<string[]>([]);

export const onSelectAtom = atom(null, (get, set, payload: string) => {
  const selected = get(selectedAtom);
  if (selected.includes(payload)) {
    set(
      selectedAtom,
      selected.filter((item) => item !== payload),
    );
  } else {
    set(selectedAtom, [...selected, payload]);
  }
});

export const cursorAtom = atom<number | null | undefined>(null);

export const modeAtom = atom(RenderMode.Dynamic);

// Editing feature flags. Default off so embedders (e.g. mermaid) get safe behavior;
// embedders opt in per surface. The demo pages enable them via demoConfig() in apps/shared/config.ts.
export const enableParticipantInsertionAtom = atom(false);
export const enableMessageInsertionAtom = atom(false);
export const enableDividerInsertionAtom = atom(false);
export const enableParticipantStyleEditingAtom = atom(false);
export const enableMessageReorderAtom = atom(false);

// Each ZenUml instance has its own Jotai store, so text editing blocks only
// structural controls in that diagram. Tokens let multiple editors clean up
// independently if a component unmounts while editing.
export const activeTextEditorsAtom = atom<Set<symbol>>(new Set<symbol>());
export const textEditingAtom = atom(
  (get) => get(activeTextEditorsAtom).size > 0,
);

export const enableNumberingAtom = atomWithLocalStorage(
  () => `${location.hostname}-zenuml-numbering`,
  true,
);

export const stickyOffsetAtom = atom<number | false>(0);

export const diagramElementAtom = atom<HTMLElement | null>(null);

export const onElementClickAtom = atomWithFunctionValue<
  (codeRange: CodeRange) => void
>(() => {});

export const onMessageClickAtom = atomWithFunctionValue<
  (edit: MessageEdit, element: HTMLElement) => void
>(() => {});

export const selectedMessageAtom = atom<{
  start: number;
  end: number;
  token: number;
} | null>(null);

export const onContentChangeAtom = atomWithFunctionValue<
  (code: string) => void
>(() => {});

export const pendingEditableRangeAtom = atom<{
  start: number;
  end: number;
  token: number;
} | null>(null);

export const onThemeChangeAtom = atomWithFunctionValue<
  (data: { theme: string; scoped: boolean }) => void
>(() => {});

export const onEventEmitAtom = atomWithFunctionValue<
  (name: string, data: any) => void
>(() => {});

interface MessageDrag {
  source: string;
  sourceX: number;
  sourceY: number;
  pointerX: number;
  pointerY: number;
  hoverTarget: string | null;
  insertIndex: number;
  blockContext: any | null;
  hostContext?: any;
}

export const createMessageDragAtom = atom<MessageDrag | null>(null);

export const beginMessageDragAtom = atom(
  null,
  (
    _get,
    set,
    from: Omit<MessageDrag, "pointerX" | "pointerY" | "hoverTarget">,
  ) => {
    set(selectedMessageAtom, null);
    set(selectedAtom, from.hostContext ? [from.source] : []);
    set(createMessageDragAtom, {
      ...from,
      pointerX: from.sourceX,
      pointerY: from.sourceY,
      hoverTarget: null,
    });
  },
);

export type MessageDrop = { key: string; place: "before" | "after" };

export const messageReorderAtom = atom<
  | { phase: "pending"; key: string; startX: number; startY: number }
  | { phase: "dragging"; key: string; drop: MessageDrop | null }
  | null
>(null);

export const lifelineReadyAtom = atom<string[]>([]);

export const renderingReadyAtom = atom((get) => {
  const lifeLineReady = get(lifelineReadyAtom);
  const participants = get(participantsAtom);
  return participants
    .Array()
    .every((participant) => lifeLineReady.includes(participant.name));
});

export { participantPreviewAtom } from "./participantPreviewAtom";
