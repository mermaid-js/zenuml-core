import FrameBuilder from "@/parser/FrameBuilder";
import type { RuleContext } from "@/parser/AntlrTypes";
import type { Coordinates } from "./Coordinates";
import FrameBorder from "./FrameBorder";
import { getLocalParticipantNames } from "./LocalParticipants";

/** Frame bounds in diagram coordinates, before either renderer paints them. */
export function contextFrame(
  ctx: RuleContext | null | undefined,
  coordinates: Coordinates,
  builder = new FrameBuilder(coordinates.orderedParticipantNames()),
) {
  const local = getLocalParticipantNames(ctx);
  const participants = coordinates.orderedParticipantNames();
  const left = participants.find((p) => local.includes(p)) || "";
  const right =
    participants
      .slice()
      .reverse()
      .find((p) => local.includes(p)) || "";
  const border = FrameBorder(builder.getFrame(ctx));
  const halfLeft = coordinates.half(left);
  return {
    left,
    right,
    border,
    halfLeft,
    x: left
      ? coordinates.getPosition(left) - halfLeft - border.left
      : -border.left,
  };
}
