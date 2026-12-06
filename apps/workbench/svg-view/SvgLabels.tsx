import { useLayoutEffect, useState, type RefObject } from "react";
import { useAtomValue } from "jotai";
import {
  EditableLabelField,
  useReselectSavedMessage,
} from "@/components/DiagramFrame/SeqDiagram/MessageLayer/EditableLabelField";
import { useMessageSelection } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Message/useMessageSelection";
import type { RenderResult } from "@/svg/renderToSvg";
import type { RootContextNode, StatNode } from "@/parser/AntlrTypes";
import { statementScene } from "@/parser/statementScene";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { statementInfosOf } from "@/svg/walkStatements";
import { labelTargets, trackSourceKeys } from "@/svg/sourceKeys";
import { describeMessageEdit, type MessageEdit } from "@/utils/messageEdit";
import {
  asyncMessageNormalizer,
  syncMessageNormalizer,
} from "@/utils/messageNormalizers";
import { identityKeysAtom } from "@/store/Store";

// This view edits labels by statement key; the render path records them only now.
trackSourceKeys(true);

type Label = ReturnType<typeof mapLabels>[number];
type Box = { left: number; top: number; width: number; height: number };
const box = (r: DOMRect, origin: DOMRect, scale: number): Box => ({
  left: (r.left - origin.left) / scale,
  top: (r.top - origin.top) / scale,
  width: r.width / scale,
  height: r.height / scale,
});

function mapLabels(
  scene: SVGGElement,
  root: RootContextNode | null,
  result: RenderResult,
) {
  const statements = new Map<string, StatNode>();
  const walk = (node: any) => {
    if (
      typeof node?.message === "function" &&
      typeof node?.divider === "function"
    )
      statements.set(createStatementKey(node), node);
    node?.children?.forEach(walk);
  };
  walk(root);
  const infos = new Map(statementInfosOf(root).map((info) => [info.key, info]));
  const svg = scene.ownerSVGElement!;
  const origin = svg.getBoundingClientRect();
  const scale = origin.width / svg.viewBox.baseVal.width || 1;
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
    if (!validSpan(edit)) return [];
    let target = group.querySelector<SVGTextContentElement>(
      ".message-label,.return-label",
    )!;
    if (kind === "creation" && target.children.length === 3)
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
    if (!target || !text) return [];
    return [
      {
        stat,
        kind,
        edit,
        text: String(text),
        source: info.from,
        dest: info.to,
        labelBox: box(target.getBoundingClientRect(), origin, scale),
        messageBox: box(group.getBoundingClientRect(), origin, scale),
        color: getComputedStyle(target).fill,
      },
    ];
  });
}
const validSpan = (edit: MessageEdit) =>
  edit.inlineLabel.every((n) => n != null && n >= 0);

function LabelOverlay({ label }: { label: Label }) {
  const reselect = useReselectSavedMessage();
  const selection = useMessageSelection(label.edit, false);
  return (
    <div
      ref={selection.ref}
      data-selected={selection.isSelected}
      data-source={label.source}
      data-target={label.dest}
      data-signature={label.text}
      className={`interaction message svg-message-overlay ${label.kind}`}
      style={label.messageBox}
    >
      <button
        className="svg-arrow-hit"
        data-cap="select"
        aria-label={`Select message ${label.text}`}
        onClick={selection.onClick}
      />
      <div
        className="svg-label-overlay"
        data-cap="textEdit"
        style={{
          left: label.labelBox.left - label.messageBox.left - 4,
          top:
            label.labelBox.top -
            label.messageBox.top +
            (label.labelBox.height - 15) / 2,
          color: label.color,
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
