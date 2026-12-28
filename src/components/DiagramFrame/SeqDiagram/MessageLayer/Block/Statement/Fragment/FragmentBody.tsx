import type CommentClass from "@/components/Comment/Comment";
import type { FragmentView } from "@/parser/fragmentOf";
import { fragmentHeaderLabel } from "@/positioning/FragmentHeaderWidth";
import { cn } from "@/utils/cn";
import { Block } from "../../Block";
import { ConditionLabel } from "./ConditionLabel";
import { FragmentFrame } from "./FragmentFrame";
import { FragmentSections } from "./FragmentSections";

export const FragmentBody = ({
  fragment,
  context,
  origin,
  comment,
  commentObj,
  number,
  className,
}: {
  fragment: FragmentView;
  context: any;
  origin: string;
  comment?: string;
  commentObj?: CommentClass;
  number?: string;
  className?: string;
}) => {
  const { kind, sections } = fragment;
  const multi = kind === "alt" || kind === "tcf";
  const wrapped = kind !== "alt" && kind !== "opt";
  const opt = kind === "opt";
  const first = sections[0];
  const frame = (
    <FragmentFrame
      context={context}
      origin={origin}
      label={fragment.heading ?? fragmentHeaderLabel(kind)}
      icon={kind === "tcf" ? "try-catch-fragment" : `${kind}-fragment`}
      number={number}
      comment={comment}
      commentObj={commentObj}
      className={cn(
        "group fragment",
        multi && `fragment-${kind} ${kind}`,
        "border-skin-fragment rounded",
        !multi && (opt ? "opt" : `fragment-${kind} ${kind}`),
        !wrapped && className,
      )}
      headerClassName={
        opt ? "relative" : multi ? undefined : "relative rounded-t"
      }
      expandedClassName={kind === "alt" ? "block" : ""}
      collapseStyle={opt ? commentObj?.textStyle : commentObj?.messageStyle}
      collapseClassName={cn(
        opt ? commentObj?.classNames : commentObj?.messageClassNames,
      )}
    >
      {(layout) =>
        multi ? (
          <FragmentSections
            sections={sections}
            number={number}
            layout={layout}
          />
        ) : (
          <div className="segment">
            {kind === "section" ? (
              <div className="text-skin-fragment flex" />
            ) : (
              first?.conditionContext && (
                <div className="text-skin-fragment">
                  <ConditionLabel
                    keyword={opt ? "if" : first.guardKeyword}
                    condition={first.conditionContext}
                  />
                </div>
              )
            )}
            {(opt || kind === "loop" || first?.block) && (
              <Block
                origin={layout.leftParticipant}
                className={
                  kind === "par"
                    ? "[&>.statement-container:not(:first-child)]:border-t"
                    : undefined
                }
                style={{ paddingLeft: `${layout.paddingLeft}px` }}
                context={first?.block}
                number={kind === "section" ? number : `${number}.1`}
                incremental={kind !== "section"}
              />
            )}
          </div>
        )
      }
    </FragmentFrame>
  );
  return wrapped ? <div className={className}>{frame}</div> : frame;
};
