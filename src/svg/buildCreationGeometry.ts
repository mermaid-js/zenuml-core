import { activation, type Activation } from "./activation";
/**
 * Geometry for one creation statement (`new B`): the creation arrow, the
 * created participant's occurrence bar, and the assignment return.
 */
import {
  OCCURRENCE_BAR_SIDE_WIDTH,
  OCCURRENCE_EMPTY_HEIGHT,
} from "@/positioning/Constants";
import { CREATION_MESSAGE_HEIGHT } from "@/positioning/vertical/LayoutMetrics";
import type { CreationGeometry } from "./geometry";
import { PARTICIPANT_VISUAL_HEIGHT } from "./svgConstants";
import type { StatementInfo } from "./walkStatements";
import type { StatementContext } from "./statementContext";

export interface CreationStatementGeometry extends Activation {
  /** Unset when the created participant has no geometry. */
  creation?: CreationGeometry;
}

export function buildCreationGeometry(
  info: StatementInfo,
  ctx: StatementContext,
): CreationStatementGeometry {
  const { coord, messageStyle, coordinates, participants } = ctx;
  const result: CreationStatementGeometry = {};
  const rawFromX = coordinates.getPosition(info.from);
  let fromX = rawFromX;
  const toX = coordinates.getPosition(info.to);

  // When sender has an active occurrence, arrow starts from its near edge
  // For nested occurrences, offset further by OCCURRENCE_BAR_SIDE_WIDTH per extra level
  if (info.senderOccurrenceDepth >= 1) {
    const occOffset =
      OCCURRENCE_BAR_SIDE_WIDTH +
      (info.senderOccurrenceDepth - 1) * OCCURRENCE_BAR_SIDE_WIDTH;
    const isLTR = fromX < toX;
    fromX = isLTR ? fromX + occOffset : fromX - occOffset;
  }

  // Find the already-built participant (buildParticipants handles creationTop)
  const targetParticipant = participants.find((p) => p.name === info.to);
  // Center the arrow on the participant box visual center (y + height/2).
  const messageY = targetParticipant
    ? targetParticipant.y + PARTICIPANT_VISUAL_HEIGHT / 2
    : coord.top + CREATION_MESSAGE_HEIGHT / 2;
  if (targetParticipant) {
    result.creation = {
      participant: targetParticipant,
      message: {
        fromX,
        toX,
        y: messageY,
        label: info.label, // already «guillemet-wrapped» from SignatureText()
        arrowStyle: "open",
        isSelf: false,
        isReverse: toX < fromX,
        number: info.number,
        style: messageStyle,
      },
    };
  }

  // Creation always reserves occurrence space
  // -2px matches HTML's Occurrence mt-[-2px]
  const occY = targetParticipant
    ? targetParticipant.y + PARTICIPANT_VISUAL_HEIGHT - 2
    : coord.top + CREATION_MESSAGE_HEIGHT - 2;
  // Compute occurrence from its top to the bottom of the statement coordinate.
  // Align the bottom edge with HTML's CSS-computed occurrence bottom.
  const occHeight = Math.max(
    coord.top + coord.height - occY,
    OCCURRENCE_EMPTY_HEIGHT,
  );
  return {
    ...result,
    ...activation(info, ctx, toX, occY, occHeight, () => {
      // The created lifeline is not shifted by earlier activations. The sender
      // endpoint uses its nested activation wall and the SVG stroke inset.
      const isLTR = rawFromX < toX;
      const side = OCCURRENCE_BAR_SIDE_WIDTH;
      const senderNest = Math.max(info.senderOccurrenceDepth - 1, 0) * side;
      const sender =
        info.senderOccurrenceDepth >= 1
          ? rawFromX + senderNest + (isLTR ? side + 2 : -side)
          : rawFromX;
      const created = isLTR ? toX - side + 1 : toX + side + 1;
      return { fromX: created, toX: sender, isReverse: created > sender };
    }),
  };
}
