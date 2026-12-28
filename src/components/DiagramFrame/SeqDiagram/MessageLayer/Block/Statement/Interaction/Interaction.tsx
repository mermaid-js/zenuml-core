import { describeMessageEdit } from "@/utils/messageEdit";
import type CommentClass from "@/components/Comment/Comment";
import { CodeRange } from "@/parser/CodeRange";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { coordinatesAtom, cursorAtom, onElementClickAtom } from "@/store/Store";
import { cn } from "@/utils/cn";
import {
  asyncMessageNormalizer,
  syncMessageNormalizer,
} from "@/utils/messageNormalizers";
import { useAtomValue } from "jotai";
import { MessageLabel } from "../../../MessageLabel";
import { Comment } from "../Comment/Comment";
import { Message } from "../Message/Message";
import { useArrow } from "../useArrow";
import { Occurrence } from "./Occurrence/Occurrence";
import { SelfInvocation } from "./SelfInvocation/SelfInvocation";

interface InteractionProps {
  context: any;
  origin: string;
  comment?: string;
  commentObj?: CommentClass;
  number?: string;
  className?: string;
}

function Call({
  context,
  origin,
  comment,
  commentObj,
  number,
  className,
  type,
}: InteractionProps & {
  type: "sync" | "async";
}) {
  const cursor = useAtomValue(cursorAtom);
  const onElementClick = useAtomValue(onElementClickAtom);
  const async = type === "async";
  const message = async ? context?.asyncMessage() : context?.message();
  // Async calls without an explicit source display at the enclosing origin.
  const source = async
    ? message?.ProvidedFrom() || origin
    : message?.From() || _STARTER_;
  const to = async ? message?.to() : undefined;
  const target = async
    ? to?.name?.()?.getFormattedText() || to?.getFormattedText()
    : message?.Owner() || _STARTER_;
  const highlight = async
    ? cursor != null &&
      cursor >= message.start.start &&
      cursor <= message.stop.stop + 1
    : message?.isCurrent(cursor);
  const {
    translateX,
    interactionWidth,
    originLayers,
    sourceLayers,
    targetLayers,
    rightToLeft,
    isSelf,
  } = useArrow({ context, origin, source, target });

  const edit = describeMessageEdit(type, message, isSelf ? "self" : undefined);
  const signature = async
    ? edit.payload?.getFormattedText()
    : message?.SignatureText();
  const wrapped = useAtomValue(coordinatesAtom).selfCallLines.get(
    createStatementKey(context),
  );
  const styles = commentObj?.messageStyle;
  const classes = commentObj?.messageClassNames;

  const wrapperClass = cn(
    async ? "interaction async" : "interaction sync inline-block",
    {
      "left-to-right": async && !rightToLeft,
      "right-to-left": rightToLeft,
      highlight,
      "self-invocation": async && isSelf,
      self: !async && isSelf,
    },
    className,
  );
  // The browser's serialized HTML preserves the public attribute order.
  const wrapper = async
    ? {
        "data-origin": origin,
        "data-to": target,
        "data-source": source,
        "data-target": target,
        className: wrapperClass,
      }
    : {
        className: wrapperClass,
        "data-to": target,
        "data-origin": origin,
        "data-source": source,
        "data-target": target,
      };
  return (
    <div
      {...wrapper}
      onClick={(event) => {
        if (async) onElementClick(CodeRange.from(context));
        else event.stopPropagation();
      }}
      data-origin-layers={async ? undefined : originLayers}
      data-source-layers={async ? undefined : sourceLayers}
      data-target-layers={async ? undefined : targetLayers}
      data-type={async ? undefined : "interaction"}
      data-signature={signature}
      style={{
        width: !async && isSelf ? undefined : interactionWidth + "px",
        transform: "translateX(" + translateX + "px)",
      }}
    >
      {(async ? comment : commentObj?.text) && (
        <Comment commentObj={commentObj} />
      )}
      {isSelf ? (
        <SelfInvocation
          classNames={async ? cn(classes) : classes}
          textStyle={styles}
          context={message}
          wrapped={wrapped}
          edit={edit}
          signature={signature}
          number={number}
          type={type}
        />
      ) : (
        <Message
          className={cn(classes)}
          textStyle={styles}
          edit={edit}
          rtl={rightToLeft}
          type={type}
          number={number}
        >
          <MessageLabel
            labelText={signature}
            labelPosition={edit.inlineLabel}
            normalizeText={
              async ? asyncMessageNormalizer : syncMessageNormalizer
            }
          />
        </Message>
      )}
      {!async && (
        <Occurrence
          context={message}
          participant={target}
          rtl={rightToLeft}
          number={number}
          textStyle={styles}
          messageClassNames={classes}
          isSelf={isSelf}
          interactionWidth={isSelf ? undefined : interactionWidth}
          enableCreateDrag
        />
      )}
    </div>
  );
}

export const Interaction = (props: InteractionProps) => (
  <Call {...props} type="sync" />
);
export const InteractionAsync = (props: InteractionProps) => (
  <Call {...props} type="async" />
);
