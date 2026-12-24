/**
 * Source keys of the drawn statements, kept beside the geometry.
 *
 * A key is the statement's source range (`createStatementKey`), so it does
 * not depend on numbering. The table is a WeakMap: the geometry objects, the
 * SVG string and the published API stay as they are.
 */
import type { DiagramGeometry } from "./buildGeometry";

const keys = new WeakMap<object, string>();

/**
 * Only an SVG view that edits labels needs the keys; the library and CLI
 * render path leaves them off and records nothing.
 */
let tracking = false;
export const trackSourceKeys = (on: boolean) => {
  tracking = on;
};

/** Records the statement key of a geometry object and returns the object. */
export function tagSource<T extends object>(item: T, key: string): T {
  if (tracking && key) keys.set(item, key);
  return item;
}

/**
 * Statement key of a message, self-call, creation message, return, fragment
 * or occurrence.
 */
export const sourceKeyOf = (item: object) => keys.get(item);

export interface LabelTarget {
  /** The drawn group: `.message`, `.self-call`, `.creation` or `.return`. */
  element: SVGGElement;
  key: string;
  /** `assignment` is the return an assignment draws for its statement. */
  kind: "message" | "self-call" | "creation" | "return" | "assignment";
}

/**
 * Pairs the label groups of a rendered scene with their statement keys.
 * Each renderer draws one group per geometry item, in list order.
 */
export function labelTargets(
  scene: ParentNode,
  geometry: DiagramGeometry,
): LabelTarget[] {
  const pair = (
    selector: string,
    items: object[],
    kind: (item: object) => LabelTarget["kind"],
  ) => {
    const elements = scene.querySelectorAll<SVGGElement>(selector);
    return items.flatMap((item, index) => {
      const key = keys.get(item);
      const element = elements[index];
      return key && element ? [{ element, key, kind: kind(item) }] : [];
    });
  };
  const assignments = new WeakSet<object>(
    geometry.returns.filter((r) => assignmentReturns.has(r)),
  );
  return [
    ...pair("g.message:not(.self-call)", geometry.messages, () => "message"),
    ...pair("g.message.self-call", geometry.selfCalls, () => "self-call"),
    ...pair(
      "g.creation",
      geometry.creations.map((c) => c.message),
      () => "creation",
    ),
    ...pair("g.return", geometry.returns, (r) =>
      assignments.has(r) ? "assignment" : "return",
    ),
  ];
}

const assignmentReturns = new WeakSet<object>();

/** Marks the return an assignment draws, keyed by its statement. */
export function tagAssignment<T extends object>(item: T, key: string): T {
  if (tracking) assignmentReturns.add(item);
  return tagSource(item, key);
}

/** Copies the key and assignment mark of `from` to its replacement. */
export function retag<T extends object>(item: T, from: object): T {
  if (!tracking) return item;
  if (assignmentReturns.has(from)) assignmentReturns.add(item);
  const key = keys.get(from);
  return key ? tagSource(item, key) : item;
}
