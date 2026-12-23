import { AllMessages } from "@/parser/ToCollector";
import { contextFrame } from "@/positioning/ContextFrame";
import { Coordinates } from "@/positioning/Coordinates";
import { FRAGMENT_MIN_WIDTH } from "@/positioning/Constants";
import { _STARTER_ } from "@/parser/OrderedParticipants";

export function TotalWidth(
  ctx: any,
  coordinates: Coordinates,
  frame?: ReturnType<typeof contextFrame>,
) {
  if (!ctx || coordinates.orderedParticipantNames().length === 0) return 0;
  const {
    left: leftParticipant,
    right: rightParticipant,
    border,
    halfLeft,
  } = frame ?? contextFrame(ctx, coordinates);
  const extraWidth = extraWidthDueToSelfMessage(
    ctx,
    rightParticipant,
    coordinates,
  );
  const participantWidth =
    coordinates.distance(leftParticipant, rightParticipant) +
    halfLeft +
    coordinates.half(rightParticipant);
  return (
    Math.max(participantWidth, FRAGMENT_MIN_WIDTH) +
    border.left +
    border.right +
    extraWidth
  );
}

function extraWidthDueToSelfMessage(
  ctx: any,
  rightParticipant: string,
  coordinates: Coordinates,
) {
  const allMessages = AllMessages(ctx);
  const widths = allMessages
    .filter((m) => m.from === m.to)
    // 37 is arrow width (30) + half occurrence width(7)
    .map(
      (m) =>
        // A label with a lifeline to its right stays before it or wraps.
        Math.min(
          coordinates.getMessageWidth(m),
          coordinates.gapAfter(m.from || _STARTER_),
        ) -
        coordinates.distance(m.from || _STARTER_, rightParticipant) -
        coordinates.half(rightParticipant),
    );
  return Math.max.apply(null, [0, ...widths]);
}
