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

  // interaction-gate.spec.ts: the native layout draws the first message
  // 12 px closer to the headers than HTML (no first-gap clearance), so its
  // label covers the middle of the first gap's zone, where this presses.
  "a right-click on another gap only closes the open gap menu": SVG_DRAWING_GAP,
  // message-create.spec.ts: measures that same clearance.
  "fits the first insert handle inside the existing space before the message":
    SVG_DRAWING_GAP,
  // message-reorder.spec.ts: the first message's hidden reorder handle sits
  // in the first gap's zone, which takes the hover that would reveal it.
  "a handle click and an invalid drop leave the menu closed and content unchanged":
    SVG_DRAWING_GAP,

  "collapse button": COLLAPSE,
  "expand icon": COLLAPSE,
};

const escape = (title: string) => title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const SVG_VIEW_NOT_PORTED = Object.keys(notPorted).length
  ? new RegExp(Object.keys(notPorted).map(escape).join("|"))
  : undefined;
