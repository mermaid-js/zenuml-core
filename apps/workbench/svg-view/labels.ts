import { useLayoutEffect, useState, type RefObject } from "react";
import { useAtomValue } from "jotai";
import type { RenderResult } from "@/svg/renderToSvg";
import type { RootContextNode } from "@/parser/AntlrTypes";
import { statementScene } from "@/parser/statementScene";
import { statementInfosOf, type LayoutOptions } from "@/svg/walkStatements";
import { labelTargets } from "@/svg/sourceKeys";
import { describeMessageEdit, type MessageEdit } from "@/utils/messageEdit";
import { measurer, statementsByKey } from "./anchors";
import { svgLayoutAtom } from "./layout";

export type Label = ReturnType<typeof mapLabels>[number];

function mapLabels(
  scene: SVGGElement,
  root: RootContextNode | null,
  result: RenderResult,
  layout: LayoutOptions,
) {
  const statements = statementsByKey(root);
  const infos = new Map(
    statementInfosOf(root, layout).map((info) => [info.key, info]),
  );
  const measure = measurer(scene.ownerSVGElement!);
  if (!result.geometry) return [];
  return labelTargets(scene, result.geometry).flatMap((pair) => {
    if (pair.kind === "assignment") return [];
    const group = pair.element;
    const info = infos.get(pair.key);
    const stat = statements.get(pair.key);
    if (!info || !stat) return [];
    const parsed = statementScene(stat);
    if (
      parsed.kind === "fragment" ||
      parsed.kind === "empty" ||
      parsed.kind === "divider"
    )
      return [];
    const { kind, context } = parsed;
    const self = pair.kind === "self-call";
    const signature = layout.selfCallLines?.get(pair.key)?.signature;
    const ret = kind === "return" ? context : undefined;
    const retPayload =
      (ret?.asyncMessage() || ret?.returnAsyncMessage())?.content() ||
      ret?.expr();
    const edit = describeMessageEdit(
      kind,
      ret ? retPayload : context,
      self ? "self" : undefined,
    );
    let target = group.querySelector<SVGTextContentElement>(
      ".message-label,.return-label",
    );
    if (kind === "creation" && target?.children.length === 3)
      target = target.children[1] as SVGTSpanElement;
    // An assigned self-call draws `assignee =` before the signature.
    target =
      target?.querySelector<SVGTSpanElement>(".message-signature") ?? target;
    const text =
      kind === "async"
        ? edit.payload?.getFormattedText()
        : kind === "creation"
          ? context.ParametersText()
          : kind === "return"
            ? context.Signature()
            : context.SignatureText();
    // A message without a label range or text is selectable, not editable.
    const editable = validSpan(edit) && target && text;
    return [
      {
        key: pair.key,
        stat,
        kind,
        self,
        edit,
        text: String(text ?? ""),
        // One line after a wrapped assignee is an ordinary field.
        lines: signature && signature.length > 1 ? signature : undefined,
        source: info.from,
        dest: info.to,
        labelBox: editable ? measure(target!) : undefined,
        drawn: target ?? undefined,
        messageBox: measure(group),
        font: target ? drawnFont(target) : undefined,
      },
    ];
  });
}
/** The drawn label's ink and face, which the field shows while active. */
const drawnFont = (text: Element) => {
  const style = getComputedStyle(text);
  return {
    color: style.fill,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    textDecoration: style.textDecorationLine,
  };
};
const validSpan = (edit: MessageEdit) =>
  edit.inlineLabel.every((n) => n != null && n >= 0);

/** The editable message labels of the drawing, measured once it is drawn. */
export function useLabels(
  scene: RefObject<SVGGElement | null>,
  result: RenderResult,
  root: RootContextNode | null,
) {
  const [labels, setLabels] = useState<Label[]>([]);
  const layout = useAtomValue(svgLayoutAtom);
  useLayoutEffect(() => {
    if (scene.current)
      setLabels(mapLabels(scene.current, root, result, layout));
  }, [scene, result, root, layout]);
  return labels;
}
