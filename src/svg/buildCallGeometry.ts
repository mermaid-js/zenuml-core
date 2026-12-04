/**
 * Geometry for one sync or async message statement: the arrow (or self-call
 * loop), the target's occurrence bar, and the assignment return.
 */
import {
  OCCURRENCE_WIDTH,
  OCCURRENCE_BAR_SIDE_WIDTH,
  LIFELINE_WIDTH,
} from "@/positioning/Constants";
import {
  ASYNC_SELF_MESSAGE_HEIGHT,
  MESSAGE_HEIGHT,
  SELF_MESSAGE_HEIGHT,
} from "@/positioning/vertical/LayoutMetrics";
import Anchor2 from "@/positioning/Anchor2";
import type {
  MessageGeometry,
  SelfCallGeometry,
  OccurrenceGeometry,
  ReturnGeometry,
} from "./geometry";
import type { StatementInfo } from "./walkStatements";
import type { StatementContext } from "./statementContext";

export interface CallGeometry {
  /** Set for a non-self call. */
  message?: MessageGeometry;
  /** Set for a self call. */
  selfCall?: SelfCallGeometry;
  /** Set for a sync call whose occurrence has height. */
  occurrence?: OccurrenceGeometry;
  /** Assignment return, e.g. `ret0 = C.method() { ... }`. */
  assignmentReturn?: ReturnGeometry;
  /** Lowest point the assignment return needs below it; unset without one. */
  returnBottom?: number;
}

export function buildCallGeometry(
  info: StatementInfo,
  ctx: StatementContext,
): CallGeometry {
  const { coord, adjust, messageStyle, coordinates, adjustMap } = ctx;
  const result: CallGeometry = {};
  let fromX = coordinates.getPosition(info.from);
  const toX = coordinates.getPosition(info.to);
  const isAsync = info.kind === "async";
  const messageHeight = !info.isSelf
    ? MESSAGE_HEIGHT
    : isAsync
      ? ASYNC_SELF_MESSAGE_HEIGHT
      : SELF_MESSAGE_HEIGHT;
  const { commentHeight } = ctx;
  const messageY = coord.top + adjust + commentHeight + messageHeight - 0.5;
  if (info.senderOccurrenceDepth >= 1 && !info.isSelf) {
    const senderAnchor = new Anchor2(fromX, info.senderOccurrenceDepth);
    fromX = senderAnchor.facingEdge(fromX < toX);
  }

  // When target already has active occurrences, the new occurrence is nested
  // (stacked inward by OCCURRENCE_BAR_SIDE_WIDTH per level). Arrow endpoints shift accordingly.
  const targetDepth =
    info.targetOccurrenceDepth || (info.targetHasOccurrence ? 1 : 0);
  const nestingOffset = targetDepth * OCCURRENCE_BAR_SIDE_WIDTH;

  const toRight = fromX < toX;
  // SVG offsets nested activations from a one-layer wall, regardless of direction.
  const targetWall = new Anchor2(toX, 1).facingEdge(!toRight) + nestingOffset;
  if (info.isSelf) {
    const selfX = new Anchor2(
      fromX,
      info.senderOccurrenceDepth,
    ).rightEdgeOfRightWall();
    result.selfCall = {
      x: selfX,
      y: coord.top + commentHeight,
      width: isAsync ? 28 : OCCURRENCE_WIDTH,
      height: messageHeight,
      label: info.label,
      arrowStyle: isAsync ? "open" : "solid",
      number: info.number,
      style: messageStyle,
    };
  } else {
    const arrowToX = isAsync
      ? toX + (toRight ? -nestingOffset : nestingOffset)
      : targetWall;

    result.message = {
      fromX,
      toX: arrowToX,
      y: messageY,
      label: info.label,
      arrowStyle: info.kind === "async" ? "open" : "solid",
      isSelf: false,
      isReverse: arrowToX < fromX,
      number: info.number,
      style: messageStyle,
    };
  }

  if (info.kind === "sync") {
    const { assignment } = info;
    const assignee = info.isSelf ? undefined : assignment?.assignee;
    const occX = toX - OCCURRENCE_BAR_SIDE_WIDTH;
    const occY = messageY - 1.5;
    // Stroke is centered; block returns need the remaining 4px of CSS height.
    const occHeight =
      coord.height -
      messageHeight -
      commentHeight +
      2 +
      (adjustMap.get(`inner:${info.key}`) || 0) +
      (assignee && info.hasBlock ? 4 : 0);
    const returnArrowY = occY + occHeight - 2;
    if (occHeight > 0) {
      result.occurrence = {
        x: occX,
        y: occY,
        width: OCCURRENCE_WIDTH,
        height: occHeight,
        participantName: info.to,
      };
      if (assignee) {
        // SVG endpoints include the lifeline or activation stroke.
        let senderX = fromX;
        if (info.senderOccurrenceDepth === 0) {
          senderX += toRight ? LIFELINE_WIDTH + 1 : LIFELINE_WIDTH;
        } else if (toRight) {
          senderX += 2;
        }
        const assignReturnNumber = info.number
          ? `${info.number}.${(ctx.blockChildCount.get(info.number) || 0) + 1}`
          : undefined;
        result.assignmentReturn = {
          fromX: targetWall + 1,
          toX: senderX,
          y: returnArrowY,
          label: assignee,
          isReverse: toRight,
          isSelf: false,
          number: assignReturnNumber,
        };
        result.returnBottom = returnArrowY + 46;
      }
    }
  }
  return result;
}
