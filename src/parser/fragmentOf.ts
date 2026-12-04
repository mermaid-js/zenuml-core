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

export type FragmentKind = SingleBlockFragmentKind | "alt" | "tcf" | "ref";

export interface FragmentSection {
  /** if / else if / else / try / catch / finally; for `loop`, the `while` keyword when written. */
  guardKeyword?: string;
  /** Editable guard text: the condition of if / else if / single-block kinds, the exception of catch. */
  condition?: string;
  /** The ANTLR condition node behind `condition` (if / else if / single-block kinds), for editable labels. */
  conditionContext?: any;
  /** The section's ANTLR node (`ifBlock`, `catchBlock`, the fragment itself for single-block kinds...). */
  context: any;
  /** False for sections that follow the first one (else if, else, catch, finally). */
  isLeading: boolean;
  block: BlockNode | undefined;
}

export interface FragmentView {
  kind: FragmentKind;
  /** The fragment's ANTLR context (`stat.loop()`, `stat.alt()`, ...). */
  context: any;
  /** Section blocks in source order. Empty for `ref`. */
  sections: FragmentSection[];
  heading?: string;
  /** Raw reference text or the leading condition used in the SVG labels. */
  label: string;
}

const guard = (context: any) => context?.parExpr?.()?.condition?.();
const exception = (context: any) => context.invocation?.()?.parameters?.();

function section(
  context: any,
  isLeading: boolean,
  guardKeyword?: string,
  readGuard?: typeof guard,
): FragmentSection {
  const node = readGuard?.(context);
  return {
    context,
    isLeading,
    guardKeyword,
    ...(readGuard && { condition: node?.getFormattedText?.() || "" }),
    ...(readGuard === guard && { conditionContext: node }),
    block: context?.braceBlock?.()?.block?.(),
  };
}

const MULTI_SECTION = {
  alt: [
    ["ifBlock", "if", guard],
    ["elseIfBlock", "else if", guard],
    ["elseBlock", "else"],
  ],
  tcf: [
    ["tryBlock", "try"],
    ["catchBlock", "catch", exception],
    ["finallyBlock", "finally"],
  ],
} as const;

function readFragment(stat: StatNode): FragmentView | null {
  for (const kind of SINGLE_BLOCK_FRAGMENT_KINDS) {
    const context: any = stat[kind]?.();
    if (!context) continue;
    const keyword =
      kind === "loop" ? context.WHILE?.()?.getText?.() : undefined;
    const main = section(context, true, keyword, guard);
    return {
      kind,
      context,
      label: main.condition ?? "",
      sections: [main],
      heading: context.atom?.()?.getFormattedText?.(),
    };
  }

  for (const kind of ["alt", "tcf"] as const) {
    const context: any = stat[kind]?.();
    if (!context) continue;
    const sections = MULTI_SECTION[kind].flatMap(
      ([rule, keyword, reader], index) => {
        const child = context[rule]?.();
        return child
          ? (Array.isArray(child) ? child : [child]).map((node) =>
              section(node, index === 0, keyword, reader),
            )
          : [];
      },
    );
    const first = sections[0];
    return {
      kind,
      context,
      sections,
      label: first?.guardKeyword === "if" ? (first.condition ?? "") : "",
    };
  }

  const context = stat.ref?.();
  return context
    ? {
        kind: "ref",
        context,
        sections: [],
        label: context.getFormattedText?.() ?? "",
      }
    : null;
}

const fragments = new WeakMap<StatNode, FragmentView | null>();

export function fragmentOf(stat: StatNode): FragmentView | null {
  if (!fragments.has(stat)) fragments.set(stat, readFragment(stat));
  return fragments.get(stat) ?? null;
}
