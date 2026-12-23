import { Fragment, type CSSProperties } from "react";
import type { MessageEdit } from "@/utils/messageEdit";
import { useMessageSelection } from "../../Message/useMessageSelection";
import { Numbering } from "../../../../Numbering";
import { MessageLabel } from "../../../../MessageLabel";
import { SELF_CALL_LINE_HEIGHT } from "@/positioning/Constants";
import {
  selfCallLabelWidth,
  type WrappedSelfCall,
} from "@/positioning/wrapSelfCallLabel";
import { ArrowHead } from "../../Message/ArrowHead";
import { MessageReorderHandle } from "../../Message/MessageReorderHandle";
import {
  asyncMessageNormalizer,
  syncMessageNormalizer,
} from "@/utils/messageNormalizers";

export const SelfInvocation = (props: {
  context?: any;
  edit: MessageEdit;
  signature?: string;
  /** The label's lines, when the layout wraps it (Coordinates). */
  wrapped?: WrappedSelfCall;
  number?: string;
  textStyle?: CSSProperties;
  classNames?: any;
  type: "sync" | "async";
}) => {
  // `content()` only exists on async message contexts, and `Assignment()` /
  // `messageBody()` only exist on sync ones. Every context accessor
  // below must stay behind the matching branch.
  const isAsync = props.type === "async";
  const assignee = isAsync ? "" : props.context?.Assignment()?.getText() || "";

  const { wrapped } = props;
  // The space the lines take, which the text keeps while it is edited.
  const space = wrapped && {
    width:
      selfCallLabelWidth(wrapped.signature, wrapped.assignee ?? assignee) + 12,
    minHeight: wrapped.rows * SELF_CALL_LINE_HEIGHT,
    // A sync label on one line is 15px tall, not 20px. This keeps the first
    // line and the arrow where that height puts them.
    margin: isAsync ? undefined : "-2px 0 -3px",
  };

  const { ref, onClick, isSelected, reorderEnabled } = useMessageSelection(
    props.edit,
    true,
    props.edit.inlineLabel[0] !== -1,
    true,
  );

  return (
    <div
      ref={ref}
      className={
        isAsync
          ? "message text-[15px] self flex items-start flex-col !border-none"
          : "self-invocation message text-[15px] leading-none self flex items-start flex-col border-none"
      }
      onClick={onClick}
      data-cap="select"
      data-selected={isSelected ? "true" : "false"}
    >
      {reorderEnabled && <MessageReorderHandle />}
      <label
        className={
          isAsync
            ? "name group px-px min-h-[1em]"
            : "name text-left group px-px relative min-h-[1em] w-full"
        }
      >
        <Numbering number={props.number} />
        <div
          className={wrapped ? "label wrapped-label" : "label"}
          style={{ ...props.textStyle, ...space }}
        >
          {!isAsync && assignee && (
            <span>
              <span className="assignee px-1">
                {(wrapped?.assignee ?? [assignee]).map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && <br />}
                    {line}
                  </Fragment>
                ))}
              </span>
              <span>=</span>
            </span>
          )}
          <MessageLabel
            className={props.classNames}
            labelText={props.signature!}
            lines={wrapped?.signature}
            labelPosition={props.edit.inlineLabel}
            normalizeText={
              isAsync ? asyncMessageNormalizer : syncMessageNormalizer
            }
          />
        </div>
      </label>
      <svg className="arrow text-skin-message-arrow" width="30" height="24">
        <path
          className="stroke-current stroke-1 fill-none"
          d={
            isAsync
              ? "M0,2 L26,2 Q28,2 28,4 L28,13 Q28,15 26,15 L1,15"
              : "M0,2 L26,2 Q28,2 28,4 L28,13 Q28,15 26,15 L14,15"
          }
        />
        <g transform={isAsync ? "translate(0, 10)" : "translate(7, 10)"}>
          <ArrowHead fill={!isAsync} rtl={true} />
        </g>
      </svg>
    </div>
  );
};
