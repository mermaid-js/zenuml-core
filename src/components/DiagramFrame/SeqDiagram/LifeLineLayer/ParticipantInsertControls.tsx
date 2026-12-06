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

type Edges = (name: string) => { boxLeft: number; boxRight: number };

/**
 * The insert buttons in order: before the first participant, in each gap
 * (midpoint of the two DOM box edges; both boxes have symmetric padding),
 * after the last. The edge buttons sit MARGIN/2 off the box, whatever the
 * participant count.
 */
export const insertButtons = (names: string[], edges: Edges) => {
  const add = "Add participant";
  const buttons = names.map((name, i) => {
    const previous = names[i - 1];
    if (!previous)
      return {
        left: edges(name).boxLeft - MARGIN / 2,
        testId: "participant-prepend-button",
        title: add,
        label: "Add participant at the start",
      };
    const title = `Insert participant between ${previous} and ${name}`;
    return {
      left: (edges(previous).boxRight + edges(name).boxLeft) / 2,
      testId: `participant-insert-button-${i - 1}`,
      title,
      label: title,
    };
  });
  const last = names[names.length - 1];
  if (last)
    buttons.push({
      left: edges(last).boxRight + MARGIN / 2,
      testId: "participant-append-button",
      title: add,
      label: add,
    });
  return buttons;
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

  // Layout edges are inset by MARGIN/2 to approximate the DOM box for the
  // first render before useLayoutEffect runs.
  const edges: Edges = (name) =>
    domEdges[name] ?? {
      boxLeft: coordinates.left(name) + MARGIN / 2,
      boxRight: coordinates.right(name) - MARGIN / 2,
    };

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

  const buttons = insertButtons(participantNames, edges);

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
            left,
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
