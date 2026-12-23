import type { StatementInfo } from "@/svg/walkStatements";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import Anchor2 from "./Anchor2";
import {
  FRAGMENT_PADDING_X,
  OCCURRENCE_BAR_SIDE_WIDTH,
  SELF_CALL_LABEL_INSET,
} from "./Constants";
import { contextFrame } from "./ContextFrame";
import type { Coordinates } from "./Coordinates";
import { fragmentMinimumWidth } from "./FragmentHeaderWidth";
import { selfCallLabelWidth } from "./wrapSelfCallLabel";

/** Space between a label and the border that moved to contain it. */
const CLEARANCE = 4;
/** The `px-2.5` around the diagram. */
const DIAGRAM_PADDING_X = 10;

const labelRight = (info: StatementInfo, coordinates: Coordinates) => {
  const wrapped = coordinates.selfCallLines.get(info.key);
  return (
    new Anchor2(
      coordinates.getPosition(info.from),
      info.senderOccurrenceDepth,
    ).rightEdgeOfRightWall() +
    SELF_CALL_LABEL_INSET +
    selfCallLabelWidth(
      wrapped?.signature ?? [info.label],
      wrapped?.assignee ?? info.assignment?.getText(),
    )
  );
};

type Span = { left: number; width: number };
interface Borders {
  spans: Map<StatementInfo, Span>;
  /** Right borders before any label widens them, with and without numbers. */
  rights: Record<"numbered" | "plain", Map<StatementInfo, number>>;
}

// The diagram and every fragment component ask for the same borders. Each
// parse creates new Coordinates, so an edit starts with an empty entry.
const bordersByCoordinates = new WeakMap<Coordinates, Borders>();

function bordersOf(coordinates: Coordinates): Borders {
  let borders = bordersByCoordinates.get(coordinates);
  if (!borders) {
    borders = {
      spans: new Map(),
      rights: { numbered: new Map(), plain: new Map() },
    };
    bordersByCoordinates.set(coordinates, borders);
  }
  return borders;
}

/** A fragment's left border and content width in the HTML view. */
function spanOf(own: StatementInfo, coordinates: Coordinates): Span {
  const { spans } = bordersOf(coordinates);
  let span = spans.get(own);
  if (!span) {
    const frame = contextFrame(own.statNode, coordinates);
    // A fragment that starts at the participant that sends its messages moves
    // right with that participant's nested activation bars.
    const shift =
      own.from === frame.left
        ? Math.max(own.senderOccurrenceDepth - 1, 0) * OCCURRENCE_BAR_SIDE_WIDTH
        : 0;
    span = {
      left: frame.x + shift,
      width: TotalWidth(own.statNode, coordinates, frame),
    };
    spans.set(own, span);
  }
  return span;
}

/** A nested fragment's right border before any label widens it. */
function plainRight(
  own: StatementInfo,
  infos: readonly StatementInfo[],
  coordinates: Coordinates,
  enableNumbering: boolean,
) {
  const rights =
    bordersOf(coordinates).rights[enableNumbering ? "numbered" : "plain"];
  let right = rights.get(own);
  if (right === undefined) {
    const { left, width } = spanOf(own, coordinates);
    right =
      left +
      Math.max(
        fragmentMinimumWidth(own, infos, coordinates, enableNumbering),
        width,
      );
    rights.set(own, right);
  }
  return right;
}

/**
 * Where the right border of `own` (the diagram without one) has to be for the
 * self-call labels inside it. TotalWidth counts a label's text but not the
 * activation bars it starts after. The border stays at `edge` unless a label,
 * or a nested fragment that grew for one, needs more.
 */
function selfCallEdge(
  infos: readonly StatementInfo[],
  coordinates: Coordinates,
  edge: number,
  enableNumbering: boolean,
  own?: StatementInfo,
): number {
  let fitted = edge;
  const within = (info: StatementInfo, outer: StatementInfo) =>
    info.number.startsWith(`${outer.number}.`);
  /** The fragments around the statement, inside `own`; the innermost last. */
  const open: StatementInfo[] = [];
  // Statements are in document order: those inside `own` follow it directly.
  for (let i = own ? infos.indexOf(own) + 1 : 0; i < infos.length; i++) {
    const info = infos[i];
    if (own && !within(info, own)) break;
    while (open.length && !within(info, open[open.length - 1])) open.pop();
    if (info.kind === "fragment") open.push(info);
    if (!info.isSelf || (info.kind !== "sync" && info.kind !== "async"))
      continue;
    // The diagram already grows with its fragments.
    if (!own && open.length) continue;
    const padding = open.length * FRAGMENT_PADDING_X;
    const right = labelRight(info, coordinates);
    if (right <= edge - padding) continue;
    const inner = open[open.length - 1];
    if (
      inner &&
      right <= plainRight(inner, infos, coordinates, enableNumbering)
    )
      continue;
    fitted = Math.max(fitted, right + CLEARANCE + padding);
  }
  return fitted;
}

/** The width of a fragment, and its right border when a label widens it. */
export function fitFragment(
  own: StatementInfo,
  infos: readonly StatementInfo[],
  coordinates: Coordinates,
  enableNumbering: boolean,
  minimum: number,
) {
  const { left, width } = spanOf(own, coordinates);
  const edge = left + Math.max(minimum, width);
  const right = selfCallEdge(infos, coordinates, edge, enableNumbering, own);
  return right > edge ? { width: right - left, right } : { width: minimum };
}

/**
 * The width of the diagram's content with room for its own self-call labels.
 * As in renderToSvg, a label may reach into the diagram's padding.
 */
export function fitDiagram(
  infos: readonly StatementInfo[],
  coordinates: Coordinates,
  enableNumbering: boolean,
  width: number,
) {
  const edge = width + DIAGRAM_PADDING_X;
  const right = selfCallEdge(infos, coordinates, edge, enableNumbering);
  return right > edge ? right : width;
}
