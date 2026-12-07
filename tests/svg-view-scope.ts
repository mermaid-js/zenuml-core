/**
 * The specs the `svg-view` Playwright project runs on the editable SVG view,
 * and the tests in them that do not apply to it yet, each with its reason.
 * A later phase that ports a feature removes its entries here.
 */
export const SVG_VIEW_SPECS = [/interaction\/.*\.spec\.ts$/];

/** Checks of the HTML drawing itself, not of an editing control. */
const HTML_DRAWING = "checks the HTML view's drawing";
/** The native SVG draws this differently today; not an editing gap. */
const SVG_DRAWING_GAP = "native SVG drawing gap";
const INSERT = "not ported yet: participant insert and message create";
const REORDER = "not ported yet: message reorder, gap menu and divider";
const COLLAPSE = "not ported yet: collapse";

const notPorted: Record<string, string> = {
  // diagram-strokes.spec.ts
  "message lines, arrowheads, and occurrence borders are 1px": HTML_DRAWING,
  // message-arrow-alignment.spec.ts
  "arrow tips extend 1px farther in the message direction": HTML_DRAWING,
  // participant-insert.spec.ts
  "participant borders are 1px without changing box or label geometry":
    HTML_DRAWING,
  // participant-stereotype-align.spec.ts
  "stereotype, name and box share a centre": HTML_DRAWING,
  // participant-click-after-edit.spec.ts: a participant declared in a group
  // and again at the top level draws one box in SVG, two in HTML.
  "a plain click on the second box of a participant selects it":
    SVG_DRAWING_GAP,
  // style-panel-apply.spec.ts: SVG labels ignore Tailwind comment classes
  // such as [font-bold]; the HTML view draws them bold.
  "message toolbar keeps its styles and applies bold to the selected message":
    SVG_DRAWING_GAP,

  "diagram title edit hides insertion and reorder controls until it ends":
    INSERT,
  "fragment condition edit hides insertion and reorder controls until it ends":
    INSERT,
  "one real click on a message label opens inline editing": INSERT,
  "participant insert button": INSERT,
  "message create handle": INSERT,
  "participant insert button: 16 px circle": INSERT,
  "gap create handle: 12 px circle": INSERT,
  "gap handles do not offer message creation": INSERT,
  "message-create.spec.ts": INSERT,
  "participant-insert.spec.ts": INSERT,
  "insert button": INSERT,
  "the gap handle scales in place": INSERT,
  "insert a participant, click another one": INSERT,
  "text-editing-guard.spec.ts": INSERT,

  "gap insert menu": REORDER,
  "gap menu": REORDER,
  "a press on a participant only closes an open gap menu": REORDER,
  "a press on a message only closes an open gap menu": REORDER,
  "a right-click on another gap only closes the open gap menu": REORDER,
  "only the selected message offers a reorder handle": REORDER,
  "the open message menu and the participant editor keep their own controls":
    REORDER,
  "message-reorder.spec.ts": REORDER,
  "message-reorder-fragment.spec.ts": REORDER,
  "message-reorder-touch.spec.ts": REORDER,

  "collapse button": COLLAPSE,
  "expand icon": COLLAPSE,
};

const escape = (title: string) => title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const SVG_VIEW_NOT_PORTED = Object.keys(notPorted).length
  ? new RegExp(Object.keys(notPorted).map(escape).join("|"))
  : undefined;
