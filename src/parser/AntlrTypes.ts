/**
 * Types for the ANTLR parse tree as the renderer reads it. The generated
 * contexts carry no types for their rule accessors, and the methods in
 * `semantics.ts` are installed on their prototypes at runtime, where the
 * compiler cannot see them. Cast a context to one of these at the point of use.
 */

/** Any parse tree node. */
export interface AntlrNode {
  getText?(): string;
  getFormattedText?(): string;
  getComment?(): string;
}

/** Any rule context, with the methods `semantics.ts` installs on all of them. */
export interface AugmentedContext {
  getText(): string;
  getFormattedText(): string;
  getComment(): string | undefined;
  parentCtx: AugmentedContext | null;
  ClosestAncestorStat(): AugmentedContext | undefined;
  Origin(): string | undefined;
}

/** A message, creation or return context: it has a sender and a receiver. */
export type OwnedContext = AugmentedContext & {
  Owner(): string | undefined;
  From(): string | undefined;
};

/** A block containing statements: `{ stat1; stat2; }` */
export interface BlockNode extends AntlrNode {
  stat?(): StatNode[];
}

/** The root context returned by Parser.RootContext() */
export interface RootContextNode extends AntlrNode {
  block?(): BlockNode;
  /** Participant declarations and `group` blocks before the first statement. */
  head?(): HeadNode | null;
}

/** The diagram head: its children are participant and group contexts. */
export interface HeadNode extends AntlrNode {
  children?: unknown[] | null;
}

/**
 * A statement: one of message, asyncMessage, creation, ret, divider, alt, tcf,
 * loop, opt, par, critical, section or ref, each read as `stat.alt?.()`.
 */
export interface StatNode extends AntlrNode {
  [rule: string]: ((...args: unknown[]) => any) | undefined;
}
