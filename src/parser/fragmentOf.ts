/**
 * The one place that answers "which fragment is this statement, and what are
 * its section blocks?" for an ANTLR `stat` node.
 *
 * The grammar gives a `stat` a single alternative, so at most one fragment
 * accessor returns a context and the probe order is not observable.
 */
import { SINGLE_BLOCK_FRAGMENT_KINDS } from "@/positioning/vertical/StatementTypes";
import type { SingleBlockFragmentKind } from "@/positioning/vertical/StatementTypes";
import type { BlockNode, StatNode } from "./AntlrTypes";
import type { Context, ContextOf } from "./semantics";

type SingleBlockFragment = ContextOf<
  | "LoopContext"
  | "OptContext"
  | "ParContext"
  | "CriticalContext"
  | "SectionContext"
>;
type SectionContext =
  | SingleBlockFragment
  | ContextOf<
      | "IfBlockContext"
      | "ElseIfBlockContext"
      | "ElseBlockContext"
      | "TryBlockContext"
      | "CatchBlockContext"
      | "FinallyBlockContext"
    >;

export type FragmentKind = SingleBlockFragmentKind | "alt" | "tcf" | "ref";

export interface FragmentSection {
  /** if / else if / else / try / catch / finally; for `loop`, the `while` keyword when written. */
  guardKeyword?: string;
  /** Editable guard text: the condition of if / else if / single-block kinds, the exception of catch. */
  condition?: string;
  /** The ANTLR condition node behind `condition` (if / else if / single-block kinds), for editable labels. */
  conditionContext?: Context<"ConditionContext">;
  /** The section's ANTLR node (`ifBlock`, `catchBlock`, the fragment itself for single-block kinds...). */
  context: SectionContext;
  /** False for sections that follow the first one (else if, else, catch, finally). */
  isLeading: boolean;
  block: BlockNode | undefined;
}

export interface FragmentView {
  kind: FragmentKind;
  /** The fragment's ANTLR context (`stat.loop()`, `stat.alt()`, ...). */
  context:
    | SingleBlockFragment
    | ContextOf<"AltContext" | "TcfContext" | "RefContext">;
  /** Section blocks in source order. Empty for `ref`. */
  sections: FragmentSection[];
  heading?: string;
  /** Raw reference text or the leading condition used in the SVG labels. */
  label: string;
}

const guard = (context: SectionContext) =>
  "parExpr" in context ? context.parExpr()?.condition() : undefined;
const exception = (context: SectionContext) =>
  "invocation" in context ? context.invocation()?.parameters() : undefined;

function section(
  context: SectionContext,
  isLeading: boolean,
  guardKeyword?: string,
  readGuard?: typeof guard | typeof exception,
): FragmentSection {
  const node = readGuard?.(context);
  return {
    context,
    isLeading,
    guardKeyword,
    ...(readGuard && { condition: node?.getFormattedText() || "" }),
    ...(readGuard === guard && {
      conditionContext: node as Context<"ConditionContext"> | undefined,
    }),
    block: context?.braceBlock()?.block(),
  };
}

type Row = [
  sections: SectionContext | SectionContext[] | null,
  keyword: string,
  reader?: typeof guard | typeof exception,
];

function sectionsOf(rows: Row[]): FragmentSection[] {
  return rows.flatMap(([child, keyword, reader], index) =>
    child
      ? (Array.isArray(child) ? child : [child]).map((node) =>
          section(node, index === 0, keyword, reader),
        )
      : [],
  );
}

function readFragment(stat: StatNode): FragmentView | null {
  for (const kind of SINGLE_BLOCK_FRAGMENT_KINDS) {
    const context = stat[kind]();
    if (!context) continue;
    const keyword = "WHILE" in context ? context.WHILE()?.getText() : undefined;
    const main = section(context, true, keyword, guard);
    return {
      kind,
      context,
      label: main.condition ?? "",
      sections: [main],
      heading:
        "atom" in context ? context.atom()?.getFormattedText() : undefined,
    };
  }

  const alt = stat.alt();
  const tcf = stat.tcf();
  const multi =
    (alt && {
      kind: "alt" as const,
      context: alt,
      sections: sectionsOf([
        [alt.ifBlock(), "if", guard],
        [alt.elseIfBlock(), "else if", guard],
        [alt.elseBlock(), "else"],
      ]),
    }) ||
    (tcf && {
      kind: "tcf" as const,
      context: tcf,
      sections: sectionsOf([
        [tcf.tryBlock(), "try"],
        [tcf.catchBlock(), "catch", exception],
        [tcf.finallyBlock(), "finally"],
      ]),
    });
  if (multi) {
    const first = multi.sections[0];
    return {
      ...multi,
      label: first?.guardKeyword === "if" ? (first.condition ?? "") : "",
    };
  }

  const context = stat.ref();
  return context
    ? {
        kind: "ref",
        context,
        sections: [],
        label: context.getFormattedText() ?? "",
      }
    : null;
}

const fragments = new WeakMap<StatNode, FragmentView | null>();

export function fragmentOf(stat: StatNode): FragmentView | null {
  if (!fragments.has(stat)) fragments.set(stat, readFragment(stat));
  return fragments.get(stat) ?? null;
}
