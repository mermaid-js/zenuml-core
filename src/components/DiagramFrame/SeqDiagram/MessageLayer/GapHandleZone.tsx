import { useRequestInlineEdit } from "@/store/interaction/useCan";
import { useCommitCode } from "@/store/useCommitCode";
import { cn } from "@/utils/cn";
import {
  codeAtom,
  coordinatesAtom,
  beginMessageDragAtom,
  createMessageDragAtom,
  diagramElementAtom,
  enableDividerInsertionAtom,
  insertableParticipantsAtom,
} from "@/store/Store";
import { centerOf } from "./Block/Statement/utils";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { useCan, useTextEditing } from "@/store/interaction/useCan";
import {
  enterMenuAtom,
  exitMenuAtom,
  interactionAtom,
} from "@/store/interaction/interactionAtom";
import { clientToLocal, rectToLocal } from "@/utils/diagramCoords";
import { insertDividerInDsl } from "@/utils/insertDividerInDsl";
import { useAtomValue, useSetAtom } from "jotai";
import {
  configuredMessageCreationAtom,
  FIRST_GAP_CLEARANCE,
  gapHandlesShownAtom,
} from "./gapHandleAtoms";
import { useCallback, useEffect, useId, useRef, useState } from "react";

const GAP_HEIGHT_EMPTY = 48;
const HANDLE_SIZE = 12;
const HOVER_ZONE_HEIGHT = 16;
const GAP_OFFSET_UP = 5;
const TOOLTIP_DELAY = 350;

/** A dark tooltip above a point, clamped 90 px inside its container. */
export const tooltipClass =
  "absolute -translate-x-1/2 -translate-y-full rounded-zu-sm bg-gray-900 px-2 py-1 text-[11px] leading-4 text-white shadow-zu-sm pointer-events-none";
export const tooltipStyle = {
  width: "max-content",
  maxWidth: "min(180px, calc(100% - 16px))",
  whiteSpace: "normal",
  overflowWrap: "anywhere",
} as const;
export const clampTip = (x: number, width: number) =>
  Math.max(90, Math.min(x, width - 90));

export const GapHandleZone = (props: {
  insertIndex: number;
  blockContext: any;
  origin: string;
  isEmpty?: boolean;
  isFirstRootGap?: boolean;
}) => {
  const dividerInsertionEnabled = useAtomValue(enableDividerInsertionAtom);
  // Mode and text editing are part of the policy; the embedder flags stay
  // here because createMessage spans two of them.
  const canCreate = useCan("createMessage");
  // The handle and its tooltip are hover affordances: only idle shows them.
  const canHover = useCan("hoverAffordance");
  // While a label editor is active the zone steps out of its way: the zone
  // overlaps the rows next to the gap.
  const textEditing = useTextEditing();
  const coordinates = useAtomValue(coordinatesAtom);
  const diagramElement = useAtomValue(diagramElementAtom);
  const dragState = useAtomValue(createMessageDragAtom);
  const beginDrag = useSetAtom(beginMessageDragAtom);
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const requestInlineEdit = useRequestInlineEdit();

  const [hovered, setHovered] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<string | null>(null);
  // The insert menu's open state is the diagram's interaction state (ADR
  // 0002, P2): at most one gap menu is open, and while it is, the policy
  // blocks every other affordance. The menu's own item is not gated.
  const menuId = useId();
  const interaction = useAtomValue(interactionAtom);
  const menuOpen = interaction.kind === "gapMenu" && interaction.id === menuId;
  const enterMenu = useSetAtom(enterMenuAtom);
  const exitMenu = useSetAtom(exitMenuAtom);
  const closeMenu = useCallback(
    () => exitMenu({ kind: "gapMenu", id: menuId }),
    [exitMenu, menuId],
  );
  const [menuX, setMenuX] = useState(0);
  const activeRef = useRef<string | null>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const menuItemRef = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tooltipTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const clearTimers = () => {
    clearTimeout(hideTimer.current);
    clearTimeout(tooltipTimer.current);
  };
  const hide = () => {
    setHovered(false);
    activeRef.current = null;
    setActive(null);
  };

  useEffect(() => clearTimers, []);

  useEffect(() => {
    if (canCreate) return;
    clearTimers();
    hide();
    setTooltip(null);
  }, [canCreate]);

  // Close this gap's menu when the zone unmounts.
  useEffect(() => closeMenu, [closeMenu]);

  // A press outside the zone closes the menu through the interaction state
  // (ADR 0002, P3); the zone is the menu's active surface while it is open.
  useEffect(() => {
    if (menuOpen) menuItemRef.current?.focus();
  }, [menuOpen]);

  const participants = useAtomValue(insertableParticipantsAtom);
  const configuredMessageCreation = useAtomValue(configuredMessageCreationAtom);
  const gapHandlesShown = useAtomValue(gapHandlesShownAtom);
  const canCreateMessage = canCreate && configuredMessageCreation;
  const canInsertDivider = canCreate && dividerInsertionEnabled;
  // The open menu's own item is its active surface: the policy blocks
  // `createMessage` while the menu is open, but this item must still work.
  const canUseMenuItem = menuOpen && dividerInsertionEnabled;
  if (!gapHandlesShown) return null;

  const updateNearest = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canCreateMessage || !canHover) return;
    const { x } = clientToLocal(
      event.currentTarget,
      event.clientX,
      event.clientY,
    );
    const distance = (name: string) =>
      Math.abs(x - centerOf(coordinates, name));
    const nearest = participants.reduce<string | null>(
      (best, { name }) =>
        !best || distance(name) < distance(best) ? name : best,
      null,
    );
    if (nearest === activeRef.current) return;
    activeRef.current = nearest;
    setActive(nearest);
    setTooltip(null);
    clearTimeout(tooltipTimer.current);
    if (nearest)
      tooltipTimer.current = setTimeout(
        () => setTooltip(nearest),
        TOOLTIP_DELAY,
      );
  };

  const openMenu = (clientX: number, currentTarget: HTMLDivElement) => {
    const { x } = clientToLocal(currentTarget, clientX, 0);
    setMenuX(Math.max(0, Math.min(x, currentTarget.offsetWidth - 140)));
    enterMenu({ kind: "gapMenu", id: menuId });
  };

  const showHandle = hovered && active && canCreateMessage && canHover;
  // P4: the 12 px circle is painted; before: on the handle stretches the
  // pointer target to 24 x 24. It is a descendant of the hover zone, so the
  // zone stays hovered while the pointer is on it.
  const handles = (
    <>
      {showHandle && (
        <button
          type="button"
          className="zu-press zu-press-offset absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full before:absolute before:-inset-[7px] before:content-[''] border border-slate-500 bg-white text-slate-700 flex items-center justify-center cursor-crosshair hover:border-slate-700 hover:shadow-zu-sm focus-visible:outline-none focus-visible:shadow-zu-focus"
          style={{
            width: HANDLE_SIZE,
            height: HANDLE_SIZE,
            left: `${centerOf(coordinates, active)}px`,
            zIndex: 50,
            pointerEvents: "auto",
          }}
          data-testid={`message-create-handle-${props.insertIndex}-${active}`}
          aria-label={`Drag to create a message from ${active}`}
          onPointerDown={(event) => {
            if (event.button !== 0 || !canCreateMessage) return;
            event.preventDefault();
            event.stopPropagation();
            if (!diagramElement) return;
            const { centerX, centerY } = rectToLocal(
              diagramElement,
              event.currentTarget.getBoundingClientRect(),
            );
            beginDrag({
              source: active,
              sourceX: centerX,
              sourceY: centerY,
              insertIndex: props.insertIndex,
              blockContext: props.blockContext,
            });
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <svg
            width="8"
            height="8"
            viewBox="0 0 10 10"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M2 5H8 M5 2V8"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </button>
      )}
      {showHandle && tooltip === active && (
        <div
          className={cn("zu-fade-enter", tooltipClass)}
          style={{
            left: `${clampTip(
              centerOf(coordinates, active),
              zoneRef.current?.offsetWidth ?? 300,
            )}px`,
            top: props.isFirstRootGap ? -46 : -8,
            zIndex: 60,
            ...tooltipStyle,
          }}
          data-testid={`message-create-tooltip-${props.insertIndex}`}
        >
          Drag from {active} to a participant
        </div>
      )}
      {canUseMenuItem && (
        <div
          role="menu"
          data-testid={`gap-insert-menu-${props.insertIndex}`}
          className="absolute top-full mt-1 min-w-[140px] rounded-zu-lg border border-slate-200 bg-white p-1 shadow-zu-pop zu-pop-enter"
          style={{ left: menuX, zIndex: 60, pointerEvents: "auto" }}
        >
          <button
            ref={menuItemRef}
            type="button"
            role="menuitem"
            data-testid={`divider-insert-${props.insertIndex}`}
            className="zu-press block w-full rounded-zu-md px-2 py-1 text-left text-xs text-slate-800 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none focus:shadow-zu-focus"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const result = insertDividerInDsl({
                code,
                blockContext: props.blockContext,
                insertIndex: props.insertIndex,
              });
              commitCode(result.code, { action: "divider_inserted" });
              requestInlineEdit(...result.labelPosition);
              closeMenu();
            }}
          >
            Insert divider
          </button>
        </div>
      )}
    </>
  );

  const paddingLeft = centerOf(coordinates, props.origin) + 1;
  // ADR 0002: the zone remains the menu's active surface while it is open.
  const hoverZoneProps = {
    ref: zoneRef,
    "data-cap": "createMessage",
    "data-interaction-surface": menuOpen ? "gapMenu" : undefined,
    ...(!props.isEmpty && { className: "absolute left-0 right-0" }),
    onPointerEnter: (event: React.PointerEvent<HTMLDivElement>) => {
      clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
      if (canCreate && canHover) {
        setHovered(true);
        updateNearest(event);
      }
    },
    onPointerMove: updateNearest,
    onPointerLeave: () => {
      clearTimeout(tooltipTimer.current);
      setTooltip(null);
      if (dragState) hide();
      else hideTimer.current = setTimeout(hide, 80);
    },
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!canInsertDivider) return;
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.clientX, event.currentTarget);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (menuOpen && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        zoneRef.current?.focus();
      } else if (
        canInsertDivider &&
        (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      ) {
        event.preventDefault();
        event.stopPropagation();
        openMenu(
          event.currentTarget.getBoundingClientRect().left + 20,
          event.currentTarget,
        );
      }
    },
    tabIndex: canInsertDivider || menuOpen ? 0 : undefined,
    "aria-label":
      canInsertDivider || menuOpen ? "Insertion options" : undefined,
  };
  const zoneWidth = {
    marginLeft: `-${paddingLeft}px`,
    width: `calc(100% + ${paddingLeft}px)`,
  };
  const gapId = `message-gap-${props.insertIndex}`;
  // A reorder drag over this gap drops before the statement below it, or
  // after the last one; the drop line is drawn here.
  const statements: any[] = props.blockContext?.stat() || [];
  const below = statements[props.insertIndex];
  const dropTarget = below ?? statements[statements.length - 1];

  if (props.isEmpty) {
    return (
      <div
        className="relative flex items-center"
        style={{
          height: GAP_HEIGHT_EMPTY,
          ...zoneWidth,
          pointerEvents: textEditing ? "none" : undefined,
        }}
        data-testid={gapId}
        {...hoverZoneProps}
      >
        {handles}
      </div>
    );
  }

  return (
    <div
      className="relative"
      style={{
        // The message layer starts 12px above the participant headers' bottom.
        // This clearance ends at the headers; the hover strip below it uses the
        // first statement's existing top margin.
        height: props.isFirstRootGap ? FIRST_GAP_CLEARANCE : 0,
        ...zoneWidth,
        pointerEvents: "none",
      }}
      data-testid={gapId}
    >
      {/* Hover zone tall enough to fully contain the handle buttons (no overflow),
         so pointerLeave never fires when moving between the zone and a button. */}
      <div
        data-testid={`message-gap-hover-${props.insertIndex}`}
        data-drop-key={dropTarget ? createStatementKey(dropTarget) : undefined}
        data-drop-place={below ? "before" : "after"}
        {...hoverZoneProps}
        style={{
          top: props.isFirstRootGap
            ? FIRST_GAP_CLEARANCE
            : -(HOVER_ZONE_HEIGHT / 2) - GAP_OFFSET_UP,
          height: HOVER_ZONE_HEIGHT,
          pointerEvents: textEditing ? "none" : "auto",
        }}
      >
        {handles}
      </div>
    </div>
  );
};
