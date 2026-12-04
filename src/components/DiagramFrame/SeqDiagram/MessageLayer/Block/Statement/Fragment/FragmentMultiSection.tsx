import type CommentClass from "@/components/Comment/Comment";
import { cn } from "@/utils";
import { fragmentOf } from "@/parser/fragmentOf";
import { FragmentFrame } from "./FragmentFrame";
import { FragmentSections } from "./FragmentSections";
import { useMemo } from "react";

export const FragmentMultiSection = (props: {
  kind: "alt" | "tcf";
  context: any;
  origin: string;
  comment?: string;
  commentObj?: CommentClass;
  number?: string;
  className?: string;
}) => {
  const { kind, context, origin, comment, commentObj, number, className } =
    props;
  const sections = useMemo(
    () => fragmentOf(context)?.sections ?? [],
    [context],
  );
  const isAlt = kind === "alt";

  const frame = (
    <FragmentFrame
      context={context}
      origin={origin}
      label={isAlt ? "Alt" : "Try"}
      icon={isAlt ? "alt-fragment" : "try-catch-fragment"}
      number={number}
      comment={comment}
      commentObj={commentObj}
      className={
        isAlt
          ? cn(
              "group fragment fragment-alt alt border-skin-fragment rounded",
              className,
            )
          : "group fragment fragment-tcf tcf border-skin-fragment rounded"
      }
      collapseStyle={commentObj?.messageStyle}
      collapseClassName={cn(commentObj?.messageClassNames)}
      expandedClassName={isAlt ? "block" : ""}
    >
      {(layout) => (
        <FragmentSections
          kind={kind}
          sections={sections}
          number={number}
          layout={layout}
        />
      )}
    </FragmentFrame>
  );

  // Try/catch has an outer statement box. Alt applies those classes directly.
  return isAlt ? frame : <div className={className}>{frame}</div>;
};
