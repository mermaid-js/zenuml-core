import { _STARTER_ } from "@/parser/OrderedParticipants";
import { participantNames } from "@/parser/ToCollector";
import type { RuleContext } from "@/parser/AntlrTypes";

/**
 * Returns the names of the local participants.
 * Given the following code:
 * A B C.method { D->E.method }
 * The local participants of
 * D.method { E.method }: [_STARTER_, D, E]
 * E.method:              [D, E]
 * @param ctx
 */
export function getLocalParticipantNames(
  ctx: RuleContext | null | undefined,
): readonly string[] {
  if (!ctx) return [];
  let names = namesOf.get(ctx);
  if (!names) {
    names = Object.freeze([
      ctx.Origin() || _STARTER_,
      ...participantNames(ctx),
    ]);
    namesOf.set(ctx, names);
  }
  return names;
}

// One walk of the subtree per context. Layout asks for the same context many
// times in one render (each fragment, and again for each of its ancestors),
// and a parse tree is not changed after parsing. The list is frozen because
// every caller gets the same one.
const namesOf = new WeakMap<object, readonly string[]>();
