import { PARTICIPANT_HEIGHT } from "@/positioning/Constants";

const INTERSECTION_ERROR_MARGIN = 10;

/**
 * How far a participant box moves down to stay in view while the page
 * scrolls past it. CSS sticky does not work out of an iframe, so the
 * diagram simulates it.
 *
 * `top` values are document offsets: `diagramTop` of the sequence diagram,
 * `participantOffsetTop` of the participant inside it. `intersectionTop` is
 * the visible top of the document inside its frame (useIntersectionTop).
 */
export function stickyOffset({
  intersectionTop,
  scrollTop,
  stickyOffset,
  diagramTop,
  diagramHeight,
  participantOffsetTop,
}: {
  intersectionTop: number;
  scrollTop: number;
  stickyOffset: number;
  diagramTop: number;
  diagramHeight: number;
  participantOffsetTop: number;
}): number {
  let top = intersectionTop + scrollTop;
  if (intersectionTop > INTERSECTION_ERROR_MARGIN) top += stickyOffset;
  if (top < participantOffsetTop + diagramTop) return 0;
  return (
    Math.min(top - diagramTop, diagramHeight - PARTICIPANT_HEIGHT - 50) -
    participantOffsetTop
  );
}
