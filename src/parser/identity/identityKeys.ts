/**
 * Identity keys for the DOM renderer (ADR 0009, gate G7).
 *
 * Every parse builds a new ANTLR tree, so a context object lives for one parse
 * only. A tracker keeps the previous parse, pairs its elements with the new
 * ones (`reconcile.ts`), and gives each new context the id of its old
 * counterpart, or a fresh id. Components use the id as their React key in
 * place of the array index.
 *
 * What gets an id:
 * - statements, reconciled per block, then recursively inside paired
 *   statements (a message's brace block, each fragment section);
 * - fragment sections, reconciled per fragment;
 * - the explicit groups and participants of the header, and the implicit
 *   participants after them, paired by name (`LifeLineLayer`), so a
 *   participant keeps its key when an edit declares it.
 *
 * Known limits (documented in the unit tests):
 * - The tracker compares with the previous parse only. A statement that
 *   disappears for one parse (parser flicker) and comes back gets a new id.
 * - A statement moved into another block gets a new id.
 *
 * `createStatementKey` (character offsets) stays the position key for
 * editing and geometry; this is not a replacement for it.
 */
import type { BlockNode, RootContextNode, StatNode } from "@/parser/AntlrTypes";
import { isContext, type Context, type RuleContext } from "@/parser/semantics";
import ToCollector from "@/parser/ToCollector";
import { fragmentOf } from "@/parser/fragmentOf";
import { reconcileByName, reconcileList, type Signed } from "./reconcile";

export interface IdNode extends Signed {
  ctx: object;
  children: IdNode[];
}

export interface IdentityKeys {
  /** The identity key of a statement, section, group or participant context. */
  get(ctx: unknown): string | undefined;
  /** The identity key of a top-level participant, explicit or implicit. */
  name(name: string): string | undefined;
}

/** The `stat` alternatives, probed in grammar order. */
const STAT_KINDS = [
  "alt",
  "par",
  "opt",
  "critical",
  "section",
  "ref",
  "loop",
  "creation",
  "message",
  "asyncMessage",
  "ret",
  "divider",
  "tcf",
] as const;

const statKind = (stat: StatNode) =>
  STAT_KINDS.find((kind) => stat[kind]()) ?? "stat";

const firstBraceBlock = (
  ctx: RuleContext | null | undefined,
): Context<"BraceBlockContext"> | undefined => {
  for (const child of ctx?.children ?? []) {
    if (isContext(child, "BraceBlockContext")) return child;
    // A token has no children to search.
    const nested = firstBraceBlock(child as RuleContext);
    if (nested) return nested;
  }
  return undefined;
};

/**
 * The statement's source text up to its first brace block, with whitespace
 * collapsed. Nested statements stay out of the label, so an edit inside an
 * `alt` leaves the `alt` itself unchanged.
 */
export const headerLabel = (ctx: RuleContext | null | undefined): string => {
  const start = ctx?.start;
  const stop = ctx?.stop;
  if (!start || !stop) return "";
  const brace = firstBraceBlock(ctx);
  const end = brace?.start ? brace.start.start - 1 : stop.stop;
  if (end < start.start) return "";
  const text: string = start.getInputStream?.()?.getText?.(start.start, end);
  return (text ?? "").replace(/\s+/g, " ").trim();
};

const statNodes = (block: BlockNode | null | undefined): IdNode[] =>
  (block?.stat() || []).map(statNode);

const statNode = (stat: StatNode): IdNode => {
  const kind = statKind(stat);
  const fragment = fragmentOf(stat);
  let children: IdNode[];
  if (fragment) {
    children = fragment.sections
      .filter((section) => section.context)
      .map((section) => ({
        ctx: section.context,
        kind: `section:${section.guardKeyword ?? ""}`,
        label: section.condition ?? "",
        children: statNodes(section.block),
      }));
  } else {
    const inner = kind === "stat" ? undefined : stat[kind]();
    children = statNodes(
      inner && "braceBlock" in inner ? inner.braceBlock()?.block() : undefined,
    );
  }
  return { ctx: stat, kind, label: headerLabel(stat), children };
};

const headNodes = (root: RootContextNode) => {
  const groups: IdNode[] = [];
  const participants: IdNode[] = [];
  const participant = (ctx: object, label: string) =>
    participants.push({ ctx, kind: "participant", label, children: [] });
  for (const child of root.head()?.children ?? []) {
    if (isContext(child, "GroupContext")) {
      groups.push({
        ctx: child,
        kind: "group",
        label: child.name()?.getText() ?? "",
        children: [],
      });
    } else if (isContext(child, "ParticipantContext")) {
      participant(
        child,
        ToCollector.getParticipants(child).First()?.name ?? "",
      );
    }
  }
  for (const { name } of ToCollector.getParticipants(root).ImplicitArray())
    participant({}, name);
  return { groups, participants };
};

/** The statement tree of a parse: kind, header label and nested statements. */
export const statementTree = (
  root: RootContextNode | null | undefined,
): IdNode[] => (root ? statNodes(root.block()) : []);

interface Snapshot {
  root: object;
  statements: IdNode[];
  groups: IdNode[];
  participants: IdNode[];
  ids: WeakMap<object, string>;
  keys: IdentityKeys;
}

const EMPTY: IdentityKeys = { get: () => undefined, name: () => undefined };

/**
 * One tracker per diagram instance (per Jotai store): two diagrams on one
 * page must not reconcile against each other.
 */
export function createIdentityTracker() {
  let previous: Snapshot | null = null;
  let seq = 0;
  const fresh = () => `k${++seq}`;

  const update = (root: RootContextNode | null | undefined): IdentityKeys => {
    if (!root) {
      previous = null;
      return EMPTY;
    }
    if (previous && previous.root === root) return previous.keys;

    const statements = statNodes(root.block());
    const { groups, participants } = headNodes(root);
    const ids = new WeakMap<object, string>();
    const oldIds = previous?.ids;

    const assignBorn = (node: IdNode) => {
      ids.set(node.ctx, fresh());
      node.children.forEach(assignBorn);
    };
    const assignList = (
      olds: IdNode[],
      news: IdNode[],
      match: typeof reconcileList,
    ) => {
      const { pairs, born } = match(olds, news);
      for (const [o, n] of pairs) {
        ids.set(n.ctx, oldIds?.get(o.ctx) ?? fresh());
        assignList(o.children, n.children, reconcileList);
      }
      born.forEach(assignBorn);
    };

    assignList(previous?.statements ?? [], statements, reconcileList);
    assignList(previous?.groups ?? [], groups, reconcileList);
    assignList(previous?.participants ?? [], participants, reconcileByName);

    const byName = new Map(participants.map((p) => [p.label, ids.get(p.ctx)]));
    const keys: IdentityKeys = {
      get: (ctx) => (ctx && typeof ctx === "object" ? ids.get(ctx) : undefined),
      name: (name) => byName.get(name),
    };
    previous = { root, statements, groups, participants, ids, keys };
    return keys;
  };

  return { update };
}
