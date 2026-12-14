import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  modeAtom,
  onSelectAtom,
  participantsAtom,
  RenderMode,
  selectedAtom,
} from "@/store/Store";
import { useActiveSurface, useCan } from "@/store/interaction/useCan";
import { ParticipantLabel } from "@/components/DiagramFrame/SeqDiagram/LifeLineLayer/ParticipantLabel";
import { _STARTER_ } from "@/parser/Participants";
import { useHideWhileEditing, within, type ParticipantAnchor } from "./anchors";

/**
 * One HTML box over each drawn participant: the hit target, the selection
 * ring and the name editor, laid out as the HTML view's `.participant`.
 */
export function SvgParticipants({
  anchors,
  sticky,
}: {
  anchors: ParticipantAnchor[];
  /** How far each participant moves to stay in view (Participant.tsx). */
  sticky: Map<string, number>;
}) {
  // The HTML view nests each participant in its lifeline; selectors such
  // as `[data-lifeline-id=A] .participant` reach the overlay the same way.
  return anchors.map((anchor) => (
    <div
      key={anchor.id}
      className="svg-lifeline"
      data-lifeline-id={anchor.name}
    >
      <ParticipantOverlay {...anchor} offset={sticky.get(anchor.name)} />
    </div>
  ));
}

function ParticipantOverlay({
  name,
  box,
  label,
  text,
  color,
  offset,
}: ParticipantAnchor & { offset?: number }) {
  const mode = useAtomValue(modeAtom);
  const participants = useAtomValue(participantsAtom);
  const selected = useAtomValue(selectedAtom);
  const setSelected = useSetAtom(selectedAtom);
  const onSelectParticipant = useSetAtom(onSelectAtom);
  const canSelect = useCan("select");
  const surface = useActiveSurface();
  const [isEditingName, setIsEditingName] = useState(false);
  const field = useHideWhileEditing<HTMLDivElement>(text);
  const entity = participants.Get(name);
  const starter = name === _STARTER_;
  const dynamic = mode === RenderMode.Dynamic && !starter;
  const isSelected = selected.includes(name);
  // Participant.tsx: the open editor switches to another participant on click.
  const select = () => {
    if (!canSelect) return;
    if (surface?.kind === "participantEditor") {
      if (surface.participant !== name) setSelected([name]);
    } else onSelectParticipant(name);
  };
  const sort = (positions?: Iterable<[number, number]>) =>
    Array.from(positions ?? []).sort((a, b) => b[0] - a[0]);
  return (
    <div
      className={[
        "participant svg-participant-hit",
        isSelected && "selected",
        isSelected && !isEditingName && "ring-1 ring-sky-400",
        dynamic && "cursor-pointer",
      ]
        .filter(Boolean)
        .join(" ")}
      style={offset ? { ...box, transform: `translateY(${offset}px)` } : box}
      data-participant-id={name}
      data-cap="select"
      data-selected={isSelected}
      tabIndex={dynamic ? 0 : undefined}
      role={dynamic ? "button" : undefined}
      title={dynamic ? "Click to style participant" : undefined}
      aria-label={entity?.label || name}
      onClick={select}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      }}
    >
      {label && !starter && (
        <div
          className="svg-text-overlay"
          style={{ ...within(label, box), color }}
          ref={field}
        >
          <ParticipantLabel
            labelText={
              entity?.assignee ? name.split(":")[1] : entity?.label || name
            }
            labelPositions={sort(participants.GetPositions(name))}
            assignee={entity?.assignee}
            assigneePositions={sort(participants.GetAssigneePositions(name))}
            onNameEditingChange={setIsEditingName}
          />
        </div>
      )}
    </div>
  );
}
