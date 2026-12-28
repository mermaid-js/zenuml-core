import { FragmentBody } from "./Fragment/FragmentBody";
import { statementScene } from "@/parser/statementScene";
import { FragmentRef } from "./Fragment/FragmentRef";
import { Creation } from "./Creation/Creation";
import { Interaction } from "./Interaction/Interaction";
import { InteractionAsync } from "./InteractionAsync/Interaction-async";
import { Divider } from "./Divider/Divider";
import { Return } from "./Return/Return";
import Comment from "../../../../../Comment/Comment";
import { cn } from "@/utils/cn";
import { useMemo } from "react";

export const Statement = (props: {
  context: any;
  origin: string;
  number?: string;
  collapsed?: boolean;
}) => {
  // getComment walks the token stream and Comment parses styling per line;
  // both depend only on the (immutable) context.
  const { comment, commentObj } = useMemo(() => {
    const comment = props.context.getComment() || "";
    return { comment, commentObj: new Comment(comment) };
  }, [props.context]);

  const scene = statementScene(props.context);
  const subProps = {
    className: cn("text-left text-sm text-skin-message", {
      hidden: props.collapsed && scene.kind !== "return",
    }),
    context: props.context,
    origin: props.origin,
    comment: comment,
    commentObj: commentObj,
    number: props.number,
  };

  if (scene.kind === "fragment") {
    const { fragment } = scene;
    return fragment.kind === "ref" ? (
      <FragmentRef {...subProps} />
    ) : (
      <FragmentBody key={fragment.kind} fragment={fragment} {...subProps} />
    );
  }

  switch (scene.kind) {
    case "creation":
      return <Creation {...subProps} />;
    case "sync":
      return <Interaction {...subProps} />;
    case "async":
      return <InteractionAsync {...subProps} />;
    case "divider":
      return <Divider {...subProps} />;
    case "return":
      return (
        <Return {...subProps} className="text-left text-sm text-skin-message" />
      );
  }
};
