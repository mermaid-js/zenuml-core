import type { BlockNode } from "./AntlrTypes";
import type { ContextOf } from "./semantics";
import type { Assignment } from "./Messages/Assignment";

interface InvocationLayout {
  block?: BlockNode;
  assignment?: Assignment;
}

const invocations = new WeakMap<object, InvocationLayout>();

/** The immutable ANTLR invocation inputs for occurrence layout and editable returns. */
export function invocationLayoutOf(
  context: ContextOf<"MessageContext" | "CreationContext">,
): InvocationLayout {
  let layout = invocations.get(context);
  if (!layout) {
    layout = {
      block: context.braceBlock()?.block(),
      assignment: context.Assignment(),
    };
    invocations.set(context, layout);
  }
  return layout;
}
