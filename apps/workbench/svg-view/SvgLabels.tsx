import { useLayoutEffect, useState, type RefObject } from "react";
import { useAtomValue } from "jotai";
import {
  EditableLabelField,
  useReselectSavedMessage,
} from "@/components/DiagramFrame/SeqDiagram/MessageLayer/EditableLabelField";
import { useMessageSelection } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Message/useMessageSelection";
import type { RenderResult } from "@/svg/renderToSvg";
import type { RootContextNode } from "@/parser/AntlrTypes";
import { statementScene } from "@/parser/statementScene";
import { statementInfosOf } from "@/svg/walkStatements";
import { labelTargets } from "@/svg/sourceKeys";
import { describeMessageEdit, type MessageEdit } from "@/utils/messageEdit";
import {
  asyncMessageNormalizer,
  syncMessageNormalizer,
} from "@/utils/messageNormalizers";
import { identityKeysAtom } from "@/store/Store";
import { measurer, statementsByKey, useHideWhileEditing } from "./anchors";

type Label = ReturnType<typeof mapLabels>[number];

function mapLabels(
  scene: SVGGElement,
  root: RootContextNode | null,
  result: RenderResult,
) {
  const statements = statementsByKey(root);
  const infos = new Map(statementInfosOf(root).map((info) => [info.key, info]));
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
        stat,
        kind,
        self,
        edit,
        text: String(text ?? ""),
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

function LabelOverlay({ label }: { label: Label }) {
  const reselect = useReselectSavedMessage();
  // Message.tsx and SelfInvocation.tsx pass these.
  const selection = useMessageSelection(
    label.edit,
    false,
    label.self
      ? label.edit.inlineLabel[0] !== -1
      : label.edit.inlineLabel.every((value) => value != null),
    label.self,
  );
  const self = label.self ? " self" : "";
  const field = useHideWhileEditing<HTMLDivElement>(label.drawn);
  return (
    <div
      data-source={label.source}
      data-target={label.dest}
      data-signature={label.text}
      className={`interaction ${label.kind}${self} svg-message-overlay`}
      style={label.messageBox}
    >
      <div
        ref={selection.ref}
        className={`message${label.self ? " self-invocation" : ""}`}
        data-selected={selection.isSelected}
      >
        <button
          className="svg-arrow-hit"
          data-cap="select"
          aria-label={`Select message ${label.text}`}
          onClick={selection.onClick}
        />
        {label.labelBox && (
          <div
            className="svg-label-overlay"
            data-cap="textEdit"
            ref={field}
            style={{
              left: label.labelBox.left - label.messageBox.left - 4,
              top:
                label.labelBox.top -
                label.messageBox.top +
                (label.labelBox.height - 15) / 2,
              ...label.font,
            }}
          >
            <EditableLabelField
              text={label.text}
              position={label.edit.inlineLabel}
              normalizeText={
                label.kind === "async"
                  ? asyncMessageNormalizer
                  : syncMessageNormalizer
              }
              afterSave={reselect}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function SvgLabels({
  scene,
  result,
  root,
}: {
  scene: RefObject<SVGGElement | null>;
  result: RenderResult;
  root: RootContextNode | null;
}) {
  const [labels, setLabels] = useState<Label[]>([]);
  const keys = useAtomValue(identityKeysAtom);
  useLayoutEffect(() => {
    if (scene.current) setLabels(mapLabels(scene.current, root, result));
  }, [scene, result, root]);
  return labels.map((label) => (
    <LabelOverlay
      key={keys.get(label.stat) ?? label.edit.inlineLabel[0]}
      label={label}
    />
  ));
}
