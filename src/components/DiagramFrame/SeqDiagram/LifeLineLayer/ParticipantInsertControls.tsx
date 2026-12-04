import { useCommitCode } from "@/store/useCommitCode";
import {
  coordinatesAtom,
  enableParticipantInsertionAtom,
  codeAtom,
  insertableParticipantsAtom,
  rootContextAtom,
} from "@/store/Store";
import { insertParticipantIntoDsl } from "@/utils/participantInsertTransform";
import { MARGIN } from "@/positioning/Constants";
import { useAtomValue } from "jotai";
import { useCan } from "@/store/interaction/useCan";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

interface AnchorCoordinates {
  // DOM-measured edges of the rendered participant box, relative to the
  // insert-controls layer.
  boxLeft(name: string): number;
  boxRight(name: string): number;
}

// Fixed offset from the leading/trailing participant edge to its prepend/
// append "+" button. Chosen so the leading/trailing buttons are at the same
// distance from the participant regardless of how many participants exist.
const EDGE_BUTTON_OFFSET = MARGIN / 2;

// Midpoint of the gap between two adjacent participants. Both DOM boxes have
// symmetric internal padding, so the box-edge midpoint equals the visible-
// content midpoint.
export const computeGapAnchor = (
  coordinates: AnchorCoordinates,
  leftName: string,
  rightName: string,
): number =>
  (coordinates.boxRight(leftName) + coordinates.boxLeft(rightName)) / 2;

export const computeAppendAnchor = (
  coordinates: AnchorCoordinates,
  participantNames: string[],
): number | null => {
  if (participantNames.length === 0) return null;
  const last = participantNames[participantNames.length - 1];
  return coordinates.boxRight(last) + EDGE_BUTTON_OFFSET;
};

export const computePrependAnchor = (
  coordinates: AnchorCoordinates,
  participantNames: string[],
): number | null => {
  if (participantNames.length === 0) return null;
  const first = participantNames[0];
  return coordinates.boxLeft(first) - EDGE_BUTTON_OFFSET;
};

const BUTTON_CENTER_Y = 40;
const BUTTON_SIZE = 16;
const HIT_AREA_SIZE = 36;
const HIT_AREA_TOP = BUTTON_CENTER_Y - HIT_AREA_SIZE / 2;
const BUTTON_INSET = (HIT_AREA_SIZE - BUTTON_SIZE) / 2;

const generateName = (existingNames: Set<string>) => {
  for (let i = 1; ; i++) {
    const candidate = String.fromCharCode(64 + i);
    if (candidate.length === 1 && i <= 26 && !existingNames.has(candidate)) {
      return candidate;
    }
    if (i > 26) {
      const fallback = `P${i - 26}`;
      if (!existingNames.has(fallback)) return fallback;
    }
  }
};

export const ParticipantInsertControls = () => {
  const enabled = useAtomValue(enableParticipantInsertionAtom);
  // ADR 0002: the policy covers the mode, the text-edit overlay and every
  // interaction that owns the diagram (the participant editor, an open menu,
  // a drag). The embedder flag stays here.
  const canInsert = useCan("insertParticipant");
  const coordinates = useAtomValue(coordinatesAtom);
  const rootContext = useAtomValue(rootContextAtom);
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();

  const participants = useAtomValue(insertableParticipantsAtom);
  const participantNames = useMemo(
    () => participants.map(({ name }) => name),
    [participants],
  );

  const sentinelRef = useRef<HTMLDivElement>(null);
  const [domEdges, setDomEdges] = useState<
    Record<string, { boxLeft: number; boxRight: number }>
  >({});

  useLayoutEffect(() => {
    if (!sentinelRef.current || participantNames.length === 0) return;
    const sentinelLeft = sentinelRef.current.getBoundingClientRect().left;
    const next: Record<string, { boxLeft: number; boxRight: number }> = {};
    for (const name of participantNames) {
      const el = document.querySelector(
        `[data-participant-id="${CSS.escape(name)}"]`,
      );
      if (!el) continue;
      const r = el.getBoundingClientRect();
      next[name] = {
        boxLeft: r.left - sentinelLeft,
        boxRight: r.right - sentinelLeft,
      };
    }
    setDomEdges(next);
  }, [participantNames, coordinates]);

  const anchorCoordinates: AnchorCoordinates = useMemo(
    () => ({
      // Layout edges are inset by MARGIN/2 to approximate the DOM box for the
      // first render before useLayoutEffect runs.
      boxLeft: (name: string) =>
        domEdges[name]?.boxLeft ?? coordinates.left(name) + MARGIN / 2,
      boxRight: (name: string) =>
        domEdges[name]?.boxRight ?? coordinates.right(name) - MARGIN / 2,
    }),
    [coordinates, domEdges],
  );

  const handleInsert = (insertIndex: number) => {
    if (!rootContext || !enabled || !canInsert) return;
    const name = generateName(new Set(participantNames));
    const nextCode = insertParticipantIntoDsl({
      code,
      rootContext,
      insertIndex,
      name,
      type: "default",
    });
    commitCode(nextCode, { action: "participant_added", label: "gap" });
  };

  if (!enabled || !canInsert || participantNames.length === 0) {
    return null;
  }

  // P4: the 16 px circle is what is painted; the pseudo-element stretches the
  // click target over the whole 36 px reveal wrapper (BUTTON_INSET + 1 px
  // border = 11 px each side). Opacity, border, colour and shadow keep their
  // transitions through .zu-press-insert (tailwind.css).
  const insertButtonClass =
    "zu-press zu-press-insert absolute flex items-center justify-center rounded-full border border-slate-300 bg-white text-slate-400 text-xs leading-none opacity-0 before:absolute before:-inset-[11px] before:content-[''] group-hover:opacity-80 hover:!opacity-100 hover:border-sky-400 hover:text-sky-500 hover:shadow-zu-sm focus-visible:opacity-100 focus-visible:outline-none focus-visible:shadow-zu-focus";
  const insertButtonStyle = {
    top: BUTTON_INSET,
    left: BUTTON_INSET,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
  };

  const add = "Add participant";
  const buttons = participantNames.map((name, i) => {
    const previous = participantNames[i - 1];
    const title = previous
      ? `Insert participant between ${previous} and ${name}`
      : add;
    return previous
      ? {
          left: computeGapAnchor(anchorCoordinates, previous, name),
          testId: `participant-insert-button-${i - 1}`,
          title,
          label: title,
        }
      : {
          left: computePrependAnchor(anchorCoordinates, participantNames),
          testId: "participant-prepend-button",
          title,
          label: "Add participant at the start",
        };
  });
  buttons.push({
    left: computeAppendAnchor(anchorCoordinates, participantNames),
    testId: "participant-append-button",
    title: add,
    label: add,
  });

  return (
    <>
      <div
        ref={sentinelRef}
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          pointerEvents: "none",
        }}
      />
      {buttons.map(({ left, testId, title, label }, position) => (
        <div
          key={testId}
          className="group absolute -translate-x-1/2"
          style={{
            left: left ?? undefined,
            top: HIT_AREA_TOP,
            width: HIT_AREA_SIZE,
            height: HIT_AREA_SIZE,
            pointerEvents: "auto",
          }}
        >
          <button
            type="button"
            data-cap="insertParticipant"
            data-testid={testId}
            title={title}
            aria-label={label}
            className={insertButtonClass}
            style={insertButtonStyle}
            onClick={() => handleInsert(position)}
          >
            +
          </button>
        </div>
      ))}
    </>
  );
};
