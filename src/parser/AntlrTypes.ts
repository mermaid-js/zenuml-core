/**
 * The parse tree types the renderer reads, derived in `semantics.ts` from the
 * generated contexts and the methods installed on them.
 */
import type { Context, RuleContext } from "./semantics";

export type { Context, ContextName, RuleContext } from "./semantics";

/** Any rule context, with the methods every context gets. */
export type AugmentedContext = RuleContext;

export type RootContextNode = Context<"ProgContext">;
export type HeadNode = Context<"HeadContext">;
export type BlockNode = Context<"BlockContext">;
export type StatNode = Context<"StatContext">;
