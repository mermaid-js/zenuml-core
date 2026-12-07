import { DiagramTitle } from "@/components/DiagramFrame/DiagramTitle";
import { ConditionLabel } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Fragment/ConditionLabel";
import type { RootContextNode } from "@/parser/AntlrTypes";
import {
  useHideWhileEditing,
  within,
  type Box,
  type FragmentAnchor,
} from "./anchors";

/** The diagram title over the drawn one, or the "add title" prompt. */
export function SvgTitle({
  root,
  box,
  text,
}: {
  root: RootContextNode | null;
  box?: Box;
  /** The drawn title, hidden while its field edits. */
  text?: Element;
}) {
  const context = (root as any)?.title?.();
  // No drawn title: the prompt sits where the title starts, mid header.
  const style = box ?? { left: 5, top: 1, width: 0, height: 33 };
  const field = useHideWhileEditing<HTMLDivElement>(text);
  return (
    <div
      className="svg-text-overlay svg-title"
      data-drawn={Boolean(box)}
      style={style}
      ref={field}
    >
      <DiagramTitle context={context} />
    </div>
  );
}

/**
 * A box over each drawn fragment, classed as the HTML view's, holding the
 * HTML view's condition editor over each drawn condition.
 */
export function SvgFragments({ anchors }: { anchors: FragmentAnchor[] }) {
  return anchors.map(({ key, kind, box, conditions }) => (
    <div
      key={key}
      className={`fragment svg-fragment ${kind === "opt" ? "opt" : `fragment-${kind} ${kind}`}`}
      style={box}
    >
      {conditions.map((condition, i) => (
        <ConditionField key={i} {...condition} parent={box} />
      ))}
    </div>
  ));
}

function ConditionField({
  condition,
  box,
  text,
  parent,
}: FragmentAnchor["conditions"][number] & { parent: Box }) {
  const field = useHideWhileEditing<HTMLDivElement>(text);
  return (
    <div
      className="svg-text-overlay svg-condition"
      style={within(box, parent)}
      ref={field}
    >
      <ConditionLabel condition={condition} />
    </div>
  );
}
