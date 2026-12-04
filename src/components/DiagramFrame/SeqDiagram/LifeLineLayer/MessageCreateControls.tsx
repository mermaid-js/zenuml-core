import { useRequestInlineEdit } from "@/store/interaction/useRequestInlineEdit";
import { listenToPointerDrag } from "@/store/interaction/listenToPointerDrag";
import { useCommitCode } from "@/store/useCommitCode";
import { OrderedParticipants, _STARTER_ } from "@/parser/OrderedParticipants";
import {
  codeAtom,
  createMessageDragAtom,
  diagramElementAtom,
  enableMessageInsertionAtom,
  rootContextAtom,
  selectedAtom,
} from "@/store/Store";
import { useCan } from "@/store/interaction/useCan";
import { canAtom } from "@/store/interaction/interactionAtom";
import { elementScale, rectToLocal } from "@/utils/diagramCoords";
import { insertMessageInDsl } from "@/utils/insertMessageInDsl";
import { useAtomValue, useStore } from "jotai";
import { useEffect, useId, useMemo, useRef } from "react";

const DRAG_THRESHOLD = 6;

function nearestTarget(
  centers: ReadonlyMap<string, number>,
  x: number,
  source: string,
  scale: number,
) {
  let nearest: string | null = null;
  let minDist = Infinity;
  for (const [name, center] of centers) {
    const distance = Math.abs(x - center);
    if (distance < minDist) {
      minDist = distance;
      nearest = name;
    }
  }
  if (!nearest || nearest === source) return null;
  const nearestX = centers.get(nearest)!;
  const neighborDistance = Math.min(
    ...Array.from(centers.values())
      .filter((center) => center !== nearestX)
      .map((center) => Math.abs(center - nearestX)),
  );
  return minDist <= Math.max(24 * scale, neighborDistance / 2) ? nearest : null;
}

export const MessageCreateControls = () => {
  const store = useStore();
  const enabled = useAtomValue(enableMessageInsertionAtom);
  // ADR 0002: `createMessage` is allowed while a create drag runs and covers
  // the mode and the text-edit overlay.
  const canCreate = useCan("createMessage");
  const diagramElement = useAtomValue(diagramElementAtom);
  const rootContext = useAtomValue(rootContextAtom);
  const requestInlineEdit = useRequestInlineEdit();
  const commitCode = useCommitCode();
  const dragState = useAtomValue(createMessageDragAtom);
  const active = Boolean(dragState);
  const containerRef = useRef<HTMLDivElement>(null);
  const arrowId = useId();

  const participants = useMemo(
    () =>
      OrderedParticipants(rootContext).filter(
        (participant) => participant.name !== _STARTER_,
      ),
    [rootContext],
  );

  useEffect(() => {
    if (!canCreate && active) store.set(createMessageDragAtom, null);
    if (!active || !diagramElement || !canCreate) return;
    if (enabled) diagramElement.dataset.messageCreateDragging = "true";

    const centers = new Map<string, number>();
    for (const { name } of participants) {
      const box = diagramElement
        .querySelector(`[data-participant-id="${CSS.escape(name)}"]`)
        ?.getBoundingClientRect();
      if (box) centers.set(name, box.left + box.width / 2);
    }

    const locate = (
      { clientX, clientY }: PointerEvent,
      current: NonNullable<typeof dragState>,
    ) => {
      const rect = diagramElement.getBoundingClientRect();
      const scale = elementScale(diagramElement, rect);
      const x = (clientX - rect.left) / scale;
      const y = (clientY - rect.top) / scale;
      const target =
        Math.hypot(
          clientX - (rect.left + current.sourceX * scale),
          clientY - (rect.top + current.sourceY * scale),
        ) >= DRAG_THRESHOLD &&
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
          ? nearestTarget(centers, clientX, current.source, scale)
          : null;
      return { pointerX: x, pointerY: y, hoverTarget: target };
    };

    const currentDrag = () =>
      store.get(canAtom("createMessage"))
        ? store.get(createMessageDragAtom)
        : null;
    const cleanup = listenToPointerDrag(
      (event) => {
        const current = currentDrag();
        if (current)
          store.set(createMessageDragAtom, {
            ...current,
            ...locate(event, current),
          });
      },
      (event) => {
        const current = currentDrag();
        if (current) {
          const { hoverTarget } = locate(event, current);
          if (hoverTarget) {
            const next = insertMessageInDsl({
              code: store.get(codeAtom),
              from: current.source,
              to: hoverTarget,
              blockContext: current.blockContext,
              hostContext: current.hostContext,
              insertIndex: current.insertIndex,
            });
            commitCode(next.code, { action: "message_inserted" });
            requestInlineEdit(...next.labelPosition);
          }
        }
        store.set(createMessageDragAtom, null);
        if (current) store.set(selectedAtom, []);
      },
    );
    return () => {
      cleanup();
      delete diagramElement.dataset.messageCreateDragging;
    };
  }, [
    active,
    canCreate,
    commitCode,
    diagramElement,
    enabled,
    participants,
    requestInlineEdit,
    store,
  ]);

  if (!enabled || !canCreate || !diagramElement || participants.length === 0) {
    return null;
  }

  const diagramRect = diagramElement.getBoundingClientRect();
  const scale = elementScale(diagramElement, diagramRect);
  const containerRect = containerRef.current?.getBoundingClientRect();
  const containerLocal = containerRect
    ? rectToLocal(diagramElement, containerRect)
    : null;
  const offsetX = containerLocal ? containerLocal.x : 0;
  const offsetY = containerLocal ? containerLocal.y : 0;
  const targetElement = dragState?.hoverTarget
    ? (diagramElement.querySelector(
        `[data-participant-id="${CSS.escape(dragState.hoverTarget)}"]`,
      ) as HTMLElement | null)
    : null;
  const targetRect = targetElement?.getBoundingClientRect();
  const targetX = targetRect
    ? rectToLocal(diagramElement, targetRect).centerX - offsetX
    : null;
  const tooltipX =
    targetX === null
      ? 0
      : Math.max(
          90,
          Math.min(
            targetX,
            (containerRef.current?.offsetWidth ?? diagramElement.offsetWidth) -
              90,
          ),
        );

  return (
    <div
      ref={containerRef}
      className="absolute inset-0"
      style={{ pointerEvents: "none" }}
    >
      {dragState && (
        <>
          <svg
            className="absolute inset-0 z-30"
            style={{ pointerEvents: "none", overflow: "visible" }}
          >
            <defs>
              <marker
                id={arrowId}
                markerWidth="7"
                markerHeight="10"
                viewBox="0 0 7 9"
                markerUnits="userSpaceOnUse"
                refX="6.15"
                refY="4.5"
                orient="auto"
              >
                <path
                  d="M1 1.25 L6.15 4.5 L1 7.75"
                  fill="none"
                  stroke="#2563eb"
                  strokeLinecap="round"
                  strokeWidth="1"
                />
              </marker>
            </defs>
            <line
              data-testid="message-create-preview-line"
              x1={dragState.sourceX - offsetX}
              y1={dragState.sourceY - offsetY}
              x2={targetX ?? dragState.pointerX - offsetX}
              y2={dragState.sourceY - offsetY}
              stroke="#2563eb"
              strokeWidth="1"
              shapeRendering="crispEdges"
              markerEnd={`url(#${arrowId})`}
            />
          </svg>
          <div
            data-testid="message-create-source-dot"
            className="absolute z-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-600 pointer-events-none"
            style={{
              width: 6,
              height: 6,
              left: dragState.sourceX - offsetX,
              top: dragState.sourceY - offsetY,
            }}
            aria-hidden="true"
          />
        </>
      )}
      {dragState?.hoverTarget && targetRect && (
        <div
          key={`highlight-${dragState.hoverTarget}`}
          data-testid={`message-create-target-${dragState.hoverTarget}`}
          className="absolute z-20 rounded-zu-md border-2 border-blue-600 pointer-events-none"
          style={{
            left:
              (targetRect.left - (containerRect?.left ?? diagramRect.left)) /
                scale -
              4,
            top:
              (targetRect.top - (containerRect?.top ?? diagramRect.top)) /
                scale -
              4,
            width: targetRect.width / scale + 8,
            height: targetRect.height / scale + 8,
          }}
        />
      )}
      {dragState && targetRect && (
        <div
          data-testid="message-create-release-tooltip"
          className="absolute z-40 -translate-x-1/2 -translate-y-full rounded-zu-sm bg-gray-900 px-2 py-1 text-[11px] leading-4 text-white shadow-zu-sm pointer-events-none"
          style={{
            left: tooltipX,
            top:
              (targetRect.top - (containerRect?.top ?? diagramRect.top)) /
                scale -
              8,
            width: "max-content",
            maxWidth: "min(180px, calc(100% - 16px))",
            whiteSpace: "normal",
            overflowWrap: "anywhere",
          }}
        >
          Release to insert {dragState.source} → {dragState.hoverTarget}
        </div>
      )}
    </div>
  );
};
