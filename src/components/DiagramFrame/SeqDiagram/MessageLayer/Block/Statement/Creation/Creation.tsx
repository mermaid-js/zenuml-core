import { describeMessageEdit } from "@/utils/messageEdit";
import { cn } from "@/utils/cn";
import { Message } from "../Message/Message";
import { Occurrence } from "../Interaction/Occurrence/Occurrence";
import { CodeRange } from "@/parser/CodeRange";
import {
  LIFELINE_WIDTH,
  OCCURRENCE_BAR_SIDE_WIDTH,
} from "@/positioning/Constants";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import CommentClass from "@/components/Comment/Comment";
import { useAtomValue } from "jotai";
import {
  coordinatesAtom,
  creatorsAtom,
  cursorAtom,
  onElementClickAtom,
} from "@/store/Store";
import { Comment } from "../Comment/Comment";
import { useEffect, useState } from "react";
import { useArrow } from "../useArrow";
import { centerOf } from "../utils";
import Anchor2 from "@/positioning/Anchor2";
import { syncMessageNormalizer } from "@/utils/messageNormalizers";
import { CreationMessageLabel } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/CreationMessageLabel";

export const Creation = (props: {
  context: any;
  origin: any;
  comment?: string;
  commentObj?: CommentClass;
  number?: string;
  className?: string;
}) => {
  const cursor = useAtomValue(cursorAtom);
  const onElementClick = useAtomValue(onElementClickAtom);
  const [participantWidth, setParticipantWidth] = useState(0);
  const creation = props.context?.creation();
  const target = creation?.Owner();
  // A participant has one box, on its first creation. A repeated creation's
  // arrow has no box to stop at, so it runs on to the lifeline or to the
  // activation open there.
  const creator = useAtomValue(creatorsAtom).get(target);
  const drawsBox =
    creator === undefined || creator === createStatementKey(props.context);
  const isCurrent = creation?.isCurrent(cursor);
  const edit = describeMessageEdit("creation", creation);

  // The creator is the statement's own origin, not the enclosing block's
  // `origin` prop: a fragment hands its left-most participant to its block,
  // which is not the creator (#322). Interaction resolves `source` the same way.
  const source = creation?.From() || props.origin;
  const coordinates = useAtomValue(coordinatesAtom);
  const {
    translateX,
    interactionWidth,
    rightToLeft,
    anchor2Source,
    targetLayers,
  } = useArrow({
    context: props.context,
    origin: props.origin,
    source,
    target: creation?.Owner(),
  });

  const messageTextStyle = props.commentObj?.messageStyle;
  const messageClassNames = props.commentObj?.messageClassNames;

  const containerOffset =
    participantWidth / 2 - OCCURRENCE_BAR_SIDE_WIDTH - LIFELINE_WIDTH;
  // `targetLayers` counts the bar this creation opens below its arrow; the
  // arrow itself ends on what is there before it.
  const repeatedWidth = Math.abs(
    anchor2Source.edgeOffset(
      new Anchor2(centerOf(coordinates, target), targetLayers - 1),
    ),
  );

  useEffect(() => {
    const participantElement = document.querySelector(
      `[data-participant-id="${target}"]`,
    );

    if (!participantElement) {
      console.warn(`Could not find participant element for ${target}`);
      setParticipantWidth(0);
      return;
    }

    // Get the actual width from the DOM element
    setParticipantWidth(participantElement.getBoundingClientRect().width);
  }, [target, participantWidth]);

  return (
    <div
      data-origin={props.origin}
      className={cn(
        "interaction creation sync",
        {
          "right-to-left": rightToLeft,
          highlight: isCurrent,
        },
        props.className,
      )}
      onClick={() => onElementClick(CodeRange.from(props.context))}
      data-source={props.origin}
      data-target={target}
      data-signature={creation?.SignatureText()}
      style={{
        transform: "translateX(" + translateX + "px)",
        width: interactionWidth + "px",
      }}
    >
      {props.comment && <Comment commentObj={props.commentObj} />}
      <div
        data-type="creation"
        className={cn(
          "message-container pointer-events-none flex items-center h-10 relative",
          { "flex-row-reverse": rightToLeft },
        )}
        data-to={target}
      >
        <Message
          className={cn(
            "invocation transform -translate-y-[calc(50%-1px)] pointer-events-auto",
            messageClassNames,
          )}
          edit={edit}
          rtl={rightToLeft}
          type="creation"
          number={props.number}
          textStyle={messageTextStyle}
          style={
            drawsBox
              ? { width: `calc(100% - ${containerOffset}px)` }
              : { width: `${repeatedWidth}px`, flexShrink: 0 }
          }
        >
          <CreationMessageLabel
            labelText={creation?.ParametersText()}
            labelPosition={edit.inlineLabel}
            normalizeText={syncMessageNormalizer}
          />
        </Message>
      </div>
      <Occurrence
        context={creation}
        className="pointer-events-auto"
        participant={target}
        number={props.number}
        textStyle={messageTextStyle}
        messageClassNames={messageClassNames}
        rtl={rightToLeft}
        interactionWidth={interactionWidth}
      />
    </div>
  );
};
