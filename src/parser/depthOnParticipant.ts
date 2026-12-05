import { _STARTER_ } from "@/parser/OrderedParticipants";
import { isContext, type RuleContext } from "@/parser/semantics";

export const matchesImplicitStarterSelf = (ctx: unknown, participant: string) =>
  participant === _STARTER_ &&
  isContext(ctx, "MessageContext") &&
  ctx.Owner() === undefined &&
  ctx.From() === undefined;

/**
 * Occurrence-bar nesting depth: the number of sync-message / creation
 * ancestors of `context` that are owned by `participant`.
 */
export const depthOnParticipant = (
  context: unknown,
  participant: string,
): number =>
  // Callers pass a statement's first child, which is a rule context or nothing.
  (context as RuleContext | null | undefined)?.getAncestors(
    (ctx) =>
      (isContext(ctx, "MessageContext") && ctx.Owner() === participant) ||
      (isContext(ctx, "CreationContext") && ctx.Owner() === participant) ||
      matchesImplicitStarterSelf(ctx, participant),
  ).length as number;
