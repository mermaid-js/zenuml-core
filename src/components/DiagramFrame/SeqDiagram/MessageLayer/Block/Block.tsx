import { increaseNumber } from "@/utils/Numbering";
import { Statement } from "./Statement/Statement";
import { cn } from "@/utils/cn";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { useAtomValue } from "jotai";
import { identityKeysAtom, writingMotionActiveAtom } from "@/store/Store";
import { Fragment } from "react";
import { GapHandleZone } from "../GapHandleZone";
import { MessageReorderSession } from "./MessageReorderSession";
import { useStatementRows } from "./useStatementRows";

export const Block = (props: {
  origin?: string;
  context?: any;
  number?: string;
  incremental?: boolean;
  collapsed?: boolean;
  style?: React.CSSProperties;
  className?: string;
  enableGapHandles?: boolean;
  isRoot?: boolean;
}) => {
  const statements: any[] = props.context?.stat() || [];
  const identityKeys = useAtomValue(identityKeysAtom);
  const motion = useAtomValue(writingMotionActiveAtom);
  const enableGapHandles = props.enableGapHandles ?? false;
  const row = useStatementRows();

  const getNumber = (index: number) => {
    if (props.number) {
      return props.incremental
        ? increaseNumber(props.number, index)
        : `${props.number}.${index + 1}`;
    }
    return String(index + 1);
  };

  return (
    <div
      className={cn("block", props.className)}
      style={props.style}
      data-origin={props.origin}
    >
      {props.isRoot && <MessageReorderSession />}
      {enableGapHandles && statements.length === 0 && (
        <GapHandleZone
          insertIndex={0}
          blockContext={props.context}
          origin={props.origin || ""}
          isEmpty
        />
      )}
      {statements.map((stat, index) => {
        const statementKey = createStatementKey(stat);
        const r = row(statementKey);
        return (
          <Fragment key={identityKeys.get(stat) ?? `index-${index}`}>
            {enableGapHandles && (
              <GapHandleZone
                insertIndex={index}
                blockContext={props.context}
                origin={props.origin || ""}
                isFirstRootGap={props.isRoot && index === 0}
              />
            )}
            <div
              className={cn(
                "statement-container group/stmt my-4 flex flex-col relative",
                r.className,
              )}
              data-origin={props.origin}
              data-identity={motion ? identityKeys.get(stat) : undefined}
              {...r.props}
            >
              {r.dropLine}
              <Statement
                origin={props.origin || ""}
                context={stat}
                collapsed={Boolean(props.collapsed)}
                number={getNumber(index)}
              />
            </div>
          </Fragment>
        );
      })}
      {enableGapHandles && statements.length > 0 && (
        <GapHandleZone
          insertIndex={statements.length}
          blockContext={props.context}
          origin={props.origin || ""}
        />
      )}
    </div>
  );
};
