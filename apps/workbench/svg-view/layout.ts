import { atom } from "jotai";
import {
  coordinatesAtom,
  identityKeysAtom,
  rootContextAtom,
} from "@/store/Store";
import { firstRootGapClearanceAtom } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/gapHandleAtoms";
import type { LayoutOptions } from "@/svg/walkStatements";
import { statementsByKey } from "./anchors";

/**
 * The identity keys of the fragments and calls the viewer collapsed. As in
 * the HTML view, a collapse survives a re-parse and ends when the statement
 * becomes another element: its new identity key is not in the set.
 */
export const collapsedIdsAtom = atom<ReadonlySet<string>>(new Set<string>());

export const toggleCollapsedAtom = atom(null, (get, set, id: string) => {
  const next = new Set(get(collapsedIdsAtom));
  if (!next.delete(id)) next.add(id);
  set(collapsedIdsAtom, next);
});

/** How the SVG view lays the diagram out, where it differs from native SVG. */
export const svgLayoutAtom = atom((get): LayoutOptions => {
  // The HTML view's editing mode opens space above the first statement.
  const firstGapClearance = get(firstRootGapClearanceAtom);
  const ids = get(collapsedIdsAtom);
  const { selfCallLines } = get(coordinatesAtom);
  if (!ids.size) return { firstGapClearance, selfCallLines };
  const keys = get(identityKeysAtom);
  const collapsed = new Set<string>();
  for (const [key, stat] of statementsByKey(get(rootContextAtom))) {
    const id = keys.get(stat);
    if (id && ids.has(id)) collapsed.add(key);
  }
  return { firstGapClearance, collapsed, selfCallLines };
});
