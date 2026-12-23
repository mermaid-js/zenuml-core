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

/** A fragment's borders in the HTML view before any label widens it. */
function plainEdges(
  own: StatementInfo,
  coordinates: Coordinates,
  minimum: number,
) {
  const frame = contextFrame(own.statNode, coordinates);
  // A fragment that starts at the participant that sends its messages moves
  // right with that participant's nested activation bars.
  const shift =
    own.from === frame.left
      ? Math.max(own.senderOccurrenceDepth - 1, 0) * OCCURRENCE_BAR_SIDE_WIDTH
      : 0;
  const left = frame.x + shift;
  const width = TotalWidth(own.statNode, coordinates, frame);
  return { left, right: left + Math.max(minimum, width) };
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
  for (const info of infos) {
    if (own && !within(info, own)) continue;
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
      right <=
        plainEdges(
          inner,
          coordinates,
          fragmentMinimumWidth(inner, infos, coordinates, enableNumbering),
        ).right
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
  const { left, right: edge } = plainEdges(own, coordinates, minimum);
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
