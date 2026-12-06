import sequenceParser from "@/generated-parser/sequenceParser";
import type { MessageArrowType } from "./messageTypeTransform";

export type SourceSpan = [number | undefined, number | undefined];

const span = (node: any, missing?: number): SourceSpan => [
  node?.start?.start ?? missing,
  node?.stop?.stop ?? missing,
];

export function describeMessageEdit(
  type: MessageArrowType,
  context: any,
  view?: "self" | "assignment",
) {
  const statement = span(context);
  const func = type === "sync" ? context?.messageBody().func() : undefined;
  const payload =
    type === "creation"
      ? context?.creationBody()?.parameters()
      : type === "async"
        ? context?.content()
        : type === "return"
          ? context
          : func?.signature()[0];
  const menuLabel = span(payload);
  let inlineLabel = menuLabel;
  if (view === "assignment") inlineLabel = statement;
  else if (view === "self")
    inlineLabel = span(type === "sync" ? func : payload, -1);
  else if (type === "return") {
    inlineLabel =
      context instanceof sequenceParser.AtomExprContext
        ? span(context.atom())
        : context instanceof sequenceParser.ContentContext
          ? menuLabel
          : [-1, -1];
  }
  return { type, statement, menuLabel, inlineLabel, payload };
}

export type MessageEdit = ReturnType<typeof describeMessageEdit>;
