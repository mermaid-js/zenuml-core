import { activation, type Activation } from "./activation";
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
import type { MessageGeometry, SelfCallGeometry } from "./geometry";
import type { StatementInfo } from "./walkStatements";
import type { StatementContext } from "./statementContext";

export interface CallGeometry extends Activation {
  /** Set for a non-self call. */
  message?: MessageGeometry;
  /** Set for a self call. */
  selfCall?: SelfCallGeometry;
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
    const occY = messageY - 1.5;
    // Stroke is centered; block returns need the remaining 4px of CSS height.
    const occHeight =
      coord.height -
      messageHeight -
      commentHeight +
      2 +
      (adjustMap.get(`inner:${info.key}`) || 0) +
      (assignee && info.hasBlock ? 4 : 0);
    return {
      ...result,
      ...activation(info, ctx, toX, occY, occHeight, () => {
        // SVG endpoints include the lifeline or activation stroke.
        let senderX = fromX;
        if (info.senderOccurrenceDepth === 0) {
          senderX += toRight ? LIFELINE_WIDTH + 1 : LIFELINE_WIDTH;
        } else if (toRight) {
          senderX += 2;
        }
        return { fromX: targetWall + 1, toX: senderX, isReverse: toRight };
      }),
    };
  }
  return result;
}
