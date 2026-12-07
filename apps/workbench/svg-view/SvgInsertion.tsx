import { useMemo, type PointerEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  beginMessageDragAtom,
  coordinatesAtom,
  diagramElementAtom,
  enableMessageInsertionAtom,
} from "@/store/Store";
import { useCan } from "@/store/interaction/useCan";
import { CollapseButton } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Interaction/Occurrence/CollapseButton";
import { ParticipantInsertControls } from "@/components/DiagramFrame/SeqDiagram/LifeLineLayer/ParticipantInsertControls";
import { MessageCreateControls } from "@/components/DiagramFrame/SeqDiagram/LifeLineLayer/MessageCreateControls";
import { GapHandleZone } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/GapHandleZone";
import { FIRST_GAP_CLEARANCE } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/gapHandleAtoms";
import { centerOf } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/utils";
import { AllMessages } from "@/parser/MessageCollector";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import type { RootContextNode } from "@/parser/AntlrTypes";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { statementInfosOf } from "@/svg/walkStatements";
import { svgLayoutAtom } from "./layout";
import { clientToLocal, rectToLocal } from "@/utils/diagramCoords";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import { cn } from "@/utils";
import { within, type Box, type OccurrenceAnchor } from "./anchors";

/** Where the drawing's content group starts, in the overlays' units. */
export type Origin = { x: number; y: number };

/**
 * The HTML view's participant "+" buttons. They centre on the participant
 * boxes: ParticipantInsertControls draws them 40 px below its own top.
 */
export function SvgParticipantInsert({ boxes }: { boxes: Box[] }) {
  if (!boxes.length) return null;
  const centre = boxes[0].top + boxes[0].height / 2;
  return (
    <div className="svg-insert-layer" style={{ top: centre - 40 }}>
      <ParticipantInsertControls />
    </div>
  );
}

/** The HTML view's drag preview for a message being created. */
export function SvgMessageCreate() {
  return (
    <div className="svg-insert-layer svg-create-layer">
      <MessageCreateControls />
    </div>
  );
}

/**
 * The HTML view's gap handles of the root block: one zone above each root
 * statement and one after the last. Each zone sits where the HTML view puts
 * it, at the top of the statement below it or 16 px under the last one.
 * Nested blocks have none, as in the HTML view.
 */
export function SvgGapHandles({
  root,
  origin,
  width,
  emptyTop,
  headersBottom,
}: {
  root: RootContextNode | null;
  origin: Origin;
  width: number;
  /** Below the participants: where an empty diagram's zone goes. */
  emptyTop: number;
  /** The participant headers' bottom edge. */
  headersBottom: number;
}) {
  const coordinates = useAtomValue(coordinatesAtom);
  const from = useMemo(
    () => (root ? AllMessages(root)[0]?.from : undefined) || _STARTER_,
    [root],
  );
  const block = (root as any)?.block?.();
  const layout = useAtomValue(svgLayoutAtom);
  const gaps = useMemo(() => {
    const infos = new Map(
      statementInfosOf(root, layout).map((i) => [i.key, i]),
    );
    const tops: number[] = [];
    let bottom = NaN;
    for (const stat of block?.stat?.() ?? []) {
      const info = infos.get(createStatementKey(stat));
      if (!info) return [];
      tops.push(info.top + info.adjust);
      bottom = info.top + info.adjust + info.height;
    }
    return tops.length ? [...tops, bottom + 16] : [];
  }, [root, block, layout]);
  if (!root) return null;
  const left = centerOf(coordinates, from) + 1;
  const place = (top: number) => ({
    left: origin.x + left,
    top,
    width: width - left,
  });
  if (!gaps.length)
    return (
      <div className="svg-gap" style={place(emptyTop)}>
        <GapHandleZone
          insertIndex={0}
          blockContext={block}
          origin={from}
          isEmpty
        />
      </div>
    );
  // The first zone hangs below the headers as the HTML view's does: its
  // message layer starts FIRST_GAP_CLEARANCE above their bottom edge.
  return gaps.map((top, index) => (
    <div
      key={index}
      className="svg-gap"
      style={place(
        index ? origin.y + top : headersBottom - FIRST_GAP_CLEARANCE,
      )}
    >
      <GapHandleZone
        insertIndex={index}
        blockContext={block}
        origin={from}
        isFirstRootGap={index === 0}
      />
    </div>
  ));
}

// Occurrence.tsx: a press on the bar starts a message from its participant
// into the block the bar draws, after its last statement.
export function OccurrenceTarget({
  anchor: { participant, message, box },
  parent,
  collapsed,
  onToggle,
}: {
  anchor: OccurrenceAnchor;
  parent: Box;
  /** The viewer collapsed the call: the drawing shows its returns only. */
  collapsed: boolean;
  onToggle: () => void;
}) {
  const enabled = useAtomValue(enableMessageInsertionAtom);
  const canCreate = useCan("createMessage");
  const canHover = useCan("hoverAffordance");
  const diagramElement = useAtomValue(diagramElementAtom);
  const beginDrag = useSetAtom(beginMessageDragAtom);
  const dragEnabled = enabled && canCreate;
  // Occurrence.tsx: a call collapses unless it holds only a return.
  const stats = invocationLayoutOf(message).block?.stat?.() || [];
  const collapsible =
    stats.length > 1 || (stats.length === 1 && !stats[0].ret?.());
  const showHint = dragEnabled && canHover;
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragEnabled || !diagramElement) return;
    const target = event.target as Element;
    if (
      target.closest("[contenteditable='true'], .occurrence-collapsible-header")
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const { centerX: sourceX } = rectToLocal(
      diagramElement,
      event.currentTarget.getBoundingClientRect(),
    );
    const { y: sourceY } = clientToLocal(
      diagramElement,
      event.clientX,
      event.clientY,
    );
    const { block } = invocationLayoutOf(message);
    beginDrag({
      source: participant,
      sourceX,
      sourceY,
      insertIndex:
        message.Statements?.()?.length ?? block?.stat?.()?.length ?? 0,
      blockContext: block ?? null,
      hostContext: message,
    });
  };
  return (
    <div
      className={cn("svg-occurrence-hit", showHint && "cursor-crosshair")}
      style={within(box, parent)}
      data-el-type="occurrence"
      data-belongs-to={participant}
      data-cap={enabled ? "createMessage" : undefined}
      title={
        showHint ? `Drag to create a message from ${participant}` : undefined
      }
      onPointerDown={start}
    >
      {collapsible && (
        <CollapseButton collapsed={collapsed} onClick={onToggle} />
      )}
    </div>
  );
}
