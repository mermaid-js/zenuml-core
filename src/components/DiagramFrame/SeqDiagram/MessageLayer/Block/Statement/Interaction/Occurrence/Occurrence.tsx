import { describeMessageEdit } from "@/utils/messageEdit";
import { invocationLayoutOf } from "@/parser/InvocationLayout";
import { CollapseButton } from "./CollapseButton";
import { useOccurrenceCreateDrag } from "./useOccurrenceCreateDrag";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";
import { Block } from "../../../Block";
import { centerOf } from "../../utils";
import { useAtomValue } from "jotai";
import { coordinatesAtom } from "@/store/Store";
import { useIdentityKey } from "@/store/useIdentityKey";
import { Message } from "../../Message/Message";
import { syncMessageNormalizer } from "@/utils/messageNormalizers";
import { CSSProperties } from "react";
import { AssignmentReturnLabel } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/AssignmentReturnLabel";

export const Occurrence = (props: {
  context: any;
  participant: any;
  rtl?: boolean;
  number?: string;
  className?: string;
  textStyle?: CSSProperties;
  messageClassNames?: string[];
  isSelf?: boolean;
  interactionWidth?: number;
  enableCreateDrag?: boolean;
}) => {
  const coordinates = useAtomValue(coordinatesAtom);
  const { cap, showDragHint, startCreateDrag } = useOccurrenceCreateDrag(props);
  const [collapsed, setCollapsed] = useState(false);

  // Guarded: an embedder may block site data, and this component is reachable
  // from the package entry.
  let debug: string | null = null;
  try {
    debug = localStorage.getItem("zenumlDebug");
  } catch {
    debug = null;
  }

  const computedCenter = () => centerOf(coordinates, props.participant);
  const { block, assignment } = invocationLayoutOf(props.context);
  const stats = block?.stat?.() || [];
  const collapsible =
    stats.length > 1 || (stats.length === 1 && !stats[0].ret?.());
  const toggle = () => {
    setCollapsed(!collapsed);
  };

  // Expand again only when the message becomes another element, not on every
  // parse: each parse creates a new context, the identity key survives it.
  const identityKey = useIdentityKey(props.context);
  useEffect(() => {
    setCollapsed(false);
  }, [identityKey]);

  const statementNumber = props.number
    ? `${props.number}.${props.context?.Statements()?.length + 1}`
    : undefined;
  return (
    <div
      className={cn(
        "occurrence group min-h-6 shadow-occurrence border-skin-occurrence bg-skin-occurrence rounded-sm border relative left-full w-[15px] mt-[-2px] pl-[7px] pr-px pt-px pb-px",
        { "right-to-left left-[-14px]": props.rtl },
        {
          "cursor-crosshair": showDragHint,
        },
        props.className,
      )}
      data-el-type="occurrence"
      data-belongs-to={props.participant}
      data-x-offset={0}
      data-debug-center-of={computedCenter()}
      data-cap={cap}
      onPointerDown={startCreateDrag}
      title={
        showDragHint
          ? `Drag to create a message from ${props.participant}`
          : undefined
      }
    >
      {debug && (
        <>
          <div className="absolute w-full left-0 bg-amber-700 h-3 -top-1 flex justify-center items-center">
            <div className="w-px h-full bg-black"></div>
          </div>
          <div className="absolute w-full left-0 bg-amber-700 h-3 -bottom-1 flex justify-center items-center">
            <div className="w-px h-full bg-black"></div>
          </div>
        </>
      )}
      {collapsible && <CollapseButton collapsed={collapsed} onClick={toggle} />}
      {props.context.braceBlock() && (
        <Block
          origin={props.participant}
          context={block}
          number={props.number}
          collapsed={collapsed}
        ></Block>
      )}
      {/* Render return statement for non-self sync message and creation */}
      {assignment && !props.isSelf && (
        <div className={cn("statement-container my-4")}>
          <div
            className={cn(
              "interaction return relative right-to-left text-left text-sm text-skin-message",
            )}
          >
            <Message
              allowReorder={false}
              className={cn(
                "return transform -translate-y-full pointer-events-auto",
                props.messageClassNames,
              )}
              edit={describeMessageEdit("return", props.context, "assignment")}
              rtl={!props.rtl}
              type="return"
              number={statementNumber}
              textStyle={props.textStyle}
              style={
                props.interactionWidth !== undefined
                  ? {
                      width: `${props.interactionWidth}px`,
                      transform: props.rtl
                        ? `translateX(7px)`
                        : `translateX(calc(-100% - 7px))`,
                    }
                  : undefined
              }
            >
              <AssignmentReturnLabel
                assignee={assignment.assignee}
                type={assignment.type}
                assigneePosition={assignment.assigneePosition}
                typePosition={assignment.typePosition}
                normalizeText={syncMessageNormalizer}
              />
            </Message>
          </div>
        </div>
      )}
    </div>
  );
};
