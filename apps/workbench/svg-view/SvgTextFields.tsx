import type { ReactNode } from "react";
import { DiagramTitle } from "@/components/DiagramFrame/DiagramTitle";
import { CollapseButton } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Fragment/CollapseButton";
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
      <DiagramTitle context={context} overlay />
    </div>
  );
}

/**
 * A box over a drawn fragment, classed as the HTML view's, holding the HTML
 * view's condition editor over each drawn condition and the fragment's
 * statement rows.
 */
export function FragmentOverlay({
  anchor: { kind, box, header, conditions },
  parent,
  collapsed,
  onToggle,
  children,
}: {
  anchor: FragmentAnchor;
  parent: Box;
  /** The viewer collapsed it: the drawing shows the header only. */
  collapsed: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      className={`fragment svg-fragment group ${kind === "opt" ? "opt" : `fragment-${kind} ${kind}`}`}
      style={within(box, parent)}
    >
      {/* The HTML header's collapse control, over the drawn header bar. */}
      {header && (
        <div
          className="header svg-fragment-header text-skin-fragment-header"
          style={within(header, box)}
        >
          <CollapseButton label="" collapsed={collapsed} onClick={onToggle} />
        </div>
      )}
      <div className={collapsed ? "hidden" : undefined}>
        {conditions.map((condition, i) => (
          <ConditionField key={i} {...condition} parent={box} />
        ))}
        {children}
      </div>
    </div>
  );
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
