import {
  coordinatesAtom,
  identityKeysAtom,
  modeAtom,
  participantsAtom,
  RenderMode,
} from "@/store/Store";
import { useAtomValue } from "jotai";
import { LifeLine } from "./LifeLine";
import { LifeLineGroup } from "./LifeLineGroup";
import { MessageCreateControls } from "./MessageCreateControls";
import { useMemo } from "react";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import { blankParticipant } from "@/parser/Participants";
import { GroupContext, ParticipantContext, Participants } from "@/parser";

export const LifeLineLayer = (props: {
  context: any;
  leftGap: number;
  renderParticipants?: boolean;
  renderLifeLine?: boolean;
}) => {
  const mode = useAtomValue(modeAtom);
  const coordinates = useAtomValue(coordinatesAtom);
  const participants = useAtomValue(participantsAtom);
  const identityKeys = useAtomValue(identityKeysAtom);

  const starterParticipant = useMemo(() => {
    const names = coordinates.orderedParticipantNames();
    if (names.length === 0) return null;
    const firstName = names[0];
    if (firstName === _STARTER_) {
      return {
        ...blankParticipant,
        name: _STARTER_,
        explicit: false,
        isStarter: true,
      };
    }
    return null;
  }, [coordinates]);

  const explicitChildren = useMemo(() => {
    const seen = new Set<string>();
    return ((props.context?.children as any[]) || [])
      .filter(
        (c) => c instanceof GroupContext || c instanceof ParticipantContext,
      )
      .filter((c) => {
        if (!(c instanceof ParticipantContext)) return true;
        const name = Participants(c).First()?.name;
        if (!name || seen.has(name)) return false;
        seen.add(name);
        return true;
      });
  }, [props.context]);

  return (
    <div
      className="life-line-layer lifeline-layer z-30 absolute h-full flex flex-col top-0 pt-2"
      data-participant-names="participantNames"
      style={{
        minWidth: mode === RenderMode.Dynamic ? "200px" : "auto",
        width: `calc(100% - ${props.leftGap}px)`,
        // Always pass through pointer events at the container level.
        // Participant boxes opt back in via pointerEvents: "auto".
        pointerEvents: "none",
      }}
    >
      <div className="z-lifeline-container relative grow">
        {starterParticipant && !starterParticipant?.explicit && (
          <LifeLine
            entity={starterParticipant}
            className="starter"
            renderParticipants={props.renderParticipants}
            renderLifeLine={props.renderLifeLine}
          />
        )}
        {[
          ...explicitChildren.map((child, index) => ({
            key: identityKeys.get(child) ?? `index-${index}`,
            child,
          })),
          // Same list and element type as the explicit participants, so a
          // participant that an edit declares keeps its DOM node.
          ...participants.ImplicitArray().map((entity: any) => ({
            key: identityKeys.name(entity.name) ?? entity.name,
            child: entity,
          })),
        ].map(({ key, child }) =>
          child instanceof GroupContext ? (
            <LifeLineGroup
              key={key}
              context={child}
              renderParticipants={props.renderParticipants}
              renderLifeLine={props.renderLifeLine}
            />
          ) : (
            <LifeLine
              key={key}
              entity={
                child instanceof ParticipantContext
                  ? Participants(child).First()
                  : child
              }
              renderParticipants={props.renderParticipants}
              renderLifeLine={props.renderLifeLine}
            />
          ),
        )}
        {props.renderParticipants && <MessageCreateControls />}
      </div>
    </div>
  );
};
