import { useLayoutEffect, useRef } from "react";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { fragmentOf } from "@/parser/fragmentOf";
import { statementScene } from "@/parser/statementScene";
import type { RootContextNode, StatNode } from "@/parser/AntlrTypes";
import type { RenderResult } from "@/svg/renderToSvg";
import { sourceKeyOf } from "@/svg/sourceKeys";

/** A rectangle in the SVG's user units, relative to its top-left corner. */
export type Box = { left: number; top: number; width: number; height: number };

/** The box of a drawn element, in the units the overlays are laid out in. */
export const measurer = (svg: SVGSVGElement) => {
  const origin = svg.getBoundingClientRect();
  const scale = origin.width / svg.viewBox.baseVal.width || 1;
  return (element: Element): Box => {
    const r = element.getBoundingClientRect();
    return {
      left: (r.left - origin.left) / scale,
      top: (r.top - origin.top) / scale,
      width: r.width / scale,
      height: r.height / scale,
    };
  };
};

/**
 * `box` grown by half the element's stroke: the outer edge of the drawn
 * border, as the HTML view's border box measures it.
 */
export const outerEdge = (box: Box, element: Element): Box => {
  const half = (parseFloat(getComputedStyle(element).strokeWidth) || 0) / 2;
  return {
    left: box.left - half,
    top: box.top - half,
    width: box.width + 2 * half,
    height: box.height + 2 * half,
  };
};

/** `box` relative to `parent`, for a child laid out inside it. */
export const within = (box: Box, parent: Box): Box => ({
  ...box,
  left: box.left - parent.left,
  top: box.top - parent.top,
});

/** A drawn element, or how to find it when it may have been redrawn. */
export type Drawn = Element | (() => Element | null | undefined);

/**
 * A ref for a field laid over drawn text: while a contenteditable inside it
 * edits, the drawn text hides, so only the text being typed shows.
 */
export function useHideWhileEditing<T extends HTMLElement>(drawn?: Drawn) {
  const field = useRef<T>(null);
  useLayoutEffect(() => {
    const root = field.current;
    if (!root || !drawn) return;
    let hidden: Element | null | undefined;
    const sync = () => {
      const editing = root.querySelector('[contenteditable="true"]');
      if (editing && !hidden) {
        hidden = typeof drawn === "function" ? drawn() : drawn;
        hidden?.setAttribute("visibility", "hidden");
      } else if (!editing && hidden) {
        hidden.removeAttribute("visibility");
        hidden = undefined;
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributeFilter: ["contenteditable"],
    });
    sync();
    return () => {
      observer.disconnect();
      hidden?.removeAttribute("visibility");
    };
  }, [drawn]);
  return field;
}

/** Every statement of the parse tree by its source key. */
export function statementsByKey(root: RootContextNode | null) {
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
  return statements;
}

export type ParticipantAnchor = {
  /**
   * The identity key when measured. A rename keeps it, so the overlay a
   * press landed on survives the render that renames its participant.
   */
  id: string;
  name: string;
  box: Box;
  label?: Box;
  /**
   * The drawn name, hidden while its field edits. Found when editing starts:
   * a style preview redraws the participant's group.
   */
  text?: Drawn;
  /** The drawn name's colour, for the field while it shows its own text. */
  color?: string;
};

/** Drawn participant boxes and name labels, from the rendered scene. */
export const participantAnchors = (
  scene: SVGGElement,
  measure: (element: Element) => Box,
  identity: (name: string) => string | undefined,
): ParticipantAnchor[] =>
  [...scene.querySelectorAll<SVGGElement>("g.participant[data-participant]")]
    .map((group) => {
      const box = group.querySelector(".participant-box");
      const label = group.querySelector(".participant-label");
      const name = group.dataset.participant!;
      return {
        id: identity(name) ?? name,
        name,
        box: box ? outerEdge(measure(box), box) : measure(group),
        label: label ? measure(label) : undefined,
        text: label
          ? () =>
              scene.querySelector(
                `g.participant[data-participant="${CSS.escape(name)}"] .participant-label`,
              )
          : undefined,
        color: label ? getComputedStyle(label).fill : undefined,
      };
    })
    // A created participant is drawn after the others; keep source order.
    .filter(
      (anchor, i, all) => all.findIndex((a) => a.name === anchor.name) === i,
    );

export type FragmentAnchor = {
  key: string;
  kind: string;
  box: Box;
  /** The drawn header bar, where the collapse control sits. */
  header?: Box;
  conditions: { condition: any; box: Box; text: Element }[];
};

/**
 * Pairs each drawn fragment with its parse node, and each drawn condition
 * with its condition node: fragments are drawn one group each, in geometry
 * order, and their editable conditions in section order.
 */
export function fragmentAnchors(
  scene: SVGGElement,
  result: RenderResult,
  statements: Map<string, StatNode>,
  measure: (element: Element) => Box,
): FragmentAnchor[] {
  const groups = scene.querySelectorAll("g.fragment");
  return (result.geometry?.fragments ?? []).flatMap((fragment, index) => {
    const key = sourceKeyOf(fragment);
    const stat = key ? statements.get(key) : undefined;
    const view = stat ? fragmentOf(stat) : null;
    const group = groups[index];
    if (!key || !view || !group) return [];
    const drawn = group.querySelectorAll(".fragment-condition");
    const conditions = view.sections
      .map((section) => section.conditionContext)
      .filter((context) => context && context.getFormattedText())
      .flatMap((condition, i) =>
        drawn[i] ? [{ condition, box: measure(drawn[i]), text: drawn[i] }] : [],
      );
    const border = group.querySelector(":scope > .fragment-border");
    const header = group.querySelector(":scope > .fragment-header");
    const box = measure(border ?? group);
    const tab = header ? measure(header) : undefined;
    return [
      {
        key,
        kind: view.kind,
        box,
        // The collapse control stays at the frame's right edge.
        header: tab && { ...tab, width: box.left + box.width - 0.5 - tab.left },
        conditions,
      },
    ];
  });
}

export type OccurrenceAnchor = {
  /** The statement key of the message. */
  key: string;
  participant: string;
  /** The sync message whose block the bar draws. */
  message: any;
  box: Box;
};

/**
 * Pairs each drawn activation bar of a sync message with that message: the
 * bars are drawn one rect each, in geometry order.
 */
export function occurrenceAnchors(
  scene: SVGGElement,
  result: RenderResult,
  statements: Map<string, StatNode>,
  measure: (element: Element) => Box,
): OccurrenceAnchor[] {
  const bars = scene.querySelectorAll("rect.occurrence");
  return (result.geometry?.occurrences ?? []).flatMap((occurrence, index) => {
    const key = sourceKeyOf(occurrence);
    const stat = key ? statements.get(key) : undefined;
    const scene = stat ? statementScene(stat) : undefined;
    if (!key || scene?.kind !== "sync" || !bars[index]) return [];
    return [
      {
        key,
        participant: occurrence.participantName,
        message: scene.context,
        box: measure(bars[index]),
      },
    ];
  });
}
