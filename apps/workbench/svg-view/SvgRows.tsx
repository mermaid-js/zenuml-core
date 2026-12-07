import { useMemo, type ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  enableMessageReorderAtom,
  identityKeysAtom,
  messageReorderAtom,
  selectedAtom,
  selectedMessageAtom,
} from "@/store/Store";
import { useCan } from "@/store/interaction/useCan";
import {
  exitMenuAtom,
  interactionAtom,
} from "@/store/interaction/interactionAtom";
import { MessageReorderSession } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/MessageReorderSession";
import type { RootContextNode, StatNode } from "@/parser/AntlrTypes";
import {
  statementInfosOf,
  type LayoutOptions,
  type StatementInfo,
} from "@/svg/walkStatements";
import { collapsedIdsAtom, svgLayoutAtom, toggleCollapsedAtom } from "./layout";
import { cn } from "@/utils";
import {
  statementsByKey,
  within,
  type Box,
  type FragmentAnchor,
  type OccurrenceAnchor,
} from "./anchors";
import { LabelOverlay } from "./SvgLabels";
import type { Label } from "./labels";
import { FragmentOverlay } from "./SvgTextFields";
import { OccurrenceTarget, type Origin } from "./SvgInsertion";

type Row = { info: StatementInfo; stat?: StatNode; children: Row[] };

/** The statements as the HTML view nests them: each block inside its parent. */
const rowsOf = (root: RootContextNode | null, layout: LayoutOptions): Row[] => {
  const statements = statementsByKey(root);
  const top: Row[] = [];
  const open: Row[] = [];
  for (const info of statementInfosOf(root, layout)) {
    const row = { info, stat: statements.get(info.key), children: [] };
    while (open.length && open[open.length - 1].info.depth >= info.depth)
      open.pop();
    (open.length ? open[open.length - 1].children : top).push(row);
    open.push(row);
  }
  return top;
};

type Overlays = {
  origin: Origin;
  labels: Map<string, Label[]>;
  fragments: Map<string, FragmentAnchor>;
  occurrences: Map<string, OccurrenceAnchor[]>;
};

const group = <T extends { key: string }>(items: T[]) => {
  const map = new Map<string, T[]>();
  for (const item of items)
    map.set(item.key, [...(map.get(item.key) ?? []), item]);
  return map;
};

/**
 * The HTML view's message layer over the drawing: `.message-layer > .block`
 * holding one `.statement-container` row per statement, nested as the HTML
 * blocks nest. Each row holds its message, fragment and activation bar
 * overlays, and takes the HTML rows' reorder presses and drops.
 */
export function SvgMessageLayer({
  root,
  origin,
  width,
  labels,
  fragments,
  occurrences,
}: {
  root: RootContextNode | null;
  origin: Origin;
  width: number;
  labels: Label[];
  fragments: FragmentAnchor[];
  occurrences: OccurrenceAnchor[];
}) {
  const layout = useAtomValue(svgLayoutAtom);
  const rows = useMemo(() => rowsOf(root, layout), [root, layout]);
  const overlays: Overlays = {
    origin,
    labels: group(labels),
    fragments: new Map(fragments.map((anchor) => [anchor.key, anchor])),
    occurrences: group(occurrences),
  };
  const layer: Box = { left: 0, top: 0, width, height: 0 };
  return (
    <div className="message-layer svg-message-layer">
      <div className="block">
        <MessageReorderSession />
        <Rows rows={rows} parent={layer} overlays={overlays} />
      </div>
    </div>
  );
}

function Rows({
  rows,
  parent,
  overlays,
}: {
  rows: Row[];
  /** The box the rows are laid out in; they span its width. */
  parent: Box;
  overlays: Overlays;
}) {
  const identityKeys = useAtomValue(identityKeysAtom);
  return rows.map((row, index) => (
    <StatementRow
      key={(row.stat && identityKeys.get(row.stat)) ?? `index-${index}`}
      row={row}
      parent={parent}
      overlays={overlays}
    />
  ));
}

// Block.tsx: one row per statement; a press on its reorder handle starts a
// reorder, and a drag over it marks the drop before or after it.
function StatementRow({
  row: { info, stat, children },
  parent,
  overlays,
}: {
  row: Row;
  parent: Box;
  overlays: Overlays;
}) {
  const [reorder, setReorder] = useAtom(messageReorderAtom);
  const dragged = reorder?.phase === "dragging" ? reorder : null;
  const enableMessageReorder = useAtomValue(enableMessageReorderAtom);
  const canReorder = useCan("reorder");
  const canHover = useCan("hoverAffordance");
  const interactionKind = useAtomValue(interactionAtom).kind;
  const setSelectedMessage = useSetAtom(selectedMessageAtom);
  const setSelectedParticipants = useSetAtom(selectedAtom);
  const exitMenu = useSetAtom(exitMenuAtom);
  const reorderEnabled = enableMessageReorder && canReorder;
  const statementKey = info.key;
  const reorderState = reorder?.key === statementKey ? reorder.phase : "idle";
  const hoverReveal =
    canHover || interactionKind === "messageMenu" || reorderState !== "idle";

  const { origin } = overlays;
  const box: Box = {
    left: parent.left,
    top: origin.y + info.top + info.adjust,
    width: parent.width,
    height: info.height,
  };
  const fragment = overlays.fragments.get(statementKey);
  const identityKeys = useAtomValue(identityKeysAtom);
  const collapseId = stat ? identityKeys.get(stat) : undefined;
  const collapsed = useAtomValue(collapsedIdsAtom).has(collapseId ?? "");
  const toggle = useSetAtom(toggleCollapsedAtom);
  const collapse = {
    collapsed,
    onToggle: () => collapseId && toggle(collapseId),
  };
  // A fragment's statements sit inside its box, as in the HTML view.
  const nested: ReactNode = children.length > 0 && (
    <Rows
      rows={children}
      parent={fragment ? fragment.box : box}
      overlays={overlays}
    />
  );
  return (
    <div
      className={cn("statement-container svg-row", {
        "select-none": reorderState !== "idle",
        "cursor-grabbing": reorderState === "dragging",
      })}
      style={within(box, parent)}
      data-statement-key={statementKey}
      data-reorder-state={reorderState}
      data-hover-reveal={hoverReveal ? undefined : "off"}
      onPointerDown={(event) => {
        if (!reorderEnabled || event.button !== 0) return;
        const target = event.target as HTMLElement | null;
        if (!target?.closest(".message-reorder-handle")) return;
        event.preventDefault();
        event.stopPropagation();
        exitMenu({ kind: "messageMenu" });
        setSelectedMessage(null);
        setSelectedParticipants([]);
        setReorder({
          phase: "pending",
          key: statementKey,
          startX: event.clientX,
          startY: event.clientY,
        });
      }}
      onPointerMove={(event) => {
        if (!dragged || !reorderEnabled) return;
        if (statementKey === dragged.key) return;
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        setReorder({
          ...dragged,
          drop: {
            key: statementKey,
            place:
              event.clientY < rect.top + rect.height / 2 ? "before" : "after",
          },
        });
      }}
    >
      {dragged?.drop?.key === statementKey && (
        <div
          className="absolute left-0 right-0 h-0.5 bg-sky-500 z-20"
          style={{ [dragged.drop.place === "before" ? "top" : "bottom"]: -8 }}
        />
      )}
      {overlays.labels
        .get(statementKey)
        ?.map((label, i) => (
          <LabelOverlay key={i} label={label} parent={box} />
        ))}
      {overlays.occurrences
        .get(statementKey)
        ?.map((anchor, i) => (
          <OccurrenceTarget
            key={i}
            anchor={anchor}
            parent={box}
            {...collapse}
          />
        ))}
      {fragment ? (
        <FragmentOverlay anchor={fragment} parent={box} {...collapse}>
          {nested}
        </FragmentOverlay>
      ) : (
        nested
      )}
    </div>
  );
}
