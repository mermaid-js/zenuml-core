import { useLayoutEffect, type RefObject } from "react";
import { useAtomValue } from "jotai";
import {
  diagramElementAtom,
  modeAtom,
  RenderMode,
  stickyOffsetAtom,
} from "@/store/Store";
import useDocumentScroll from "@/functions/useDocumentScroll";
import useIntersectionTop from "@/functions/useIntersectionTop";
import { stickyOffset } from "@/functions/stickyOffset";
import { getElementDistanceToTop } from "@/utils/dom";
import type { ParticipantAnchor } from "./anchors";
import type { Origin } from "./SvgInsertion";

/** LifeLineLayer's `pt-2`: the HTML participants sit 8 px into the diagram. */
const LIFELINE_LAYER_TOP = 8;

/**
 * Participant.tsx's sticky header: how far each participant moves down to
 * stay in view while the page scrolls past it. The HTML sequence diagram
 * starts at the drawing's content origin and ends 1 px above its bottom.
 */
export function useStickyOffsets(
  anchors: ParticipantAnchor[],
  origin: Origin,
  height: number,
): Map<string, number> {
  const mode = useAtomValue(modeAtom);
  const sticky = useAtomValue(stickyOffsetAtom);
  const container = useAtomValue(diagramElementAtom);
  const intersectionTop = useIntersectionTop();
  const [scrollTop] = useDocumentScroll();
  const offsets = new Map<string, number>();
  if (mode === RenderMode.Static || sticky === false || !container)
    return offsets;
  const diagramTop = getElementDistanceToTop(container) + origin.y;
  for (const { name, box } of anchors) {
    const offset = stickyOffset({
      intersectionTop,
      scrollTop,
      stickyOffset: sticky,
      diagramTop,
      diagramHeight: height - 1 - origin.y,
      participantOffsetTop: box.top - origin.y - LIFELINE_LAYER_TOP,
    });
    if (offset) offsets.set(name, offset);
  }
  return offsets;
}

/**
 * Moves the drawn participants by their sticky offsets, painted last as the
 * HTML view's lifeline layer (z-30) is: above messages and fragments.
 */
export function useStickyDrawing(
  scene: RefObject<SVGGElement | null>,
  offsets: Map<string, number>,
  drawing: unknown,
) {
  const key = JSON.stringify([...offsets]);
  useLayoutEffect(() => {
    const moved: { node: SVGGElement; next: Node | null }[] = [];
    for (const [name, offset] of offsets) {
      const node = scene.current?.querySelector<SVGGElement>(
        `g.participant[data-participant="${CSS.escape(name)}"]`,
      );
      if (!node?.parentNode) continue;
      moved.push({ node, next: node.nextSibling });
      node.style.transform = `translateY(${offset}px)`;
      node.parentNode.appendChild(node);
    }
    return () => {
      for (const { node, next } of moved.reverse()) {
        node.style.transform = "";
        if (next?.parentNode === node.parentNode)
          node.parentNode?.insertBefore(node, next);
      }
    };
    // `key` stands for `offsets`; `drawing` re-applies after a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, key, drawing]);
}
