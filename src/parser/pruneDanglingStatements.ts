// The grammar accepts a few half-typed forms on purpose, so the editor keeps a
// parse tree while the user types: `A->`, `r =` and `@return`. They have no
// target, no call and no message, so no message is drawn for them. Removing
// them from the block keeps the HTML and SVG renderers and numbering in step.
// A dangling arrow keeps its source participant. The tokens stay in the token stream, so
// source ranges and comments are not affected.

import type { StatNode } from "./AntlrTypes";
import { isContext, type RuleContext, type TerminalNode } from "./semantics";

function isDanglingStat(stat: StatNode): boolean {
  const async = stat.asyncMessage?.();
  if (async) {
    // `A->` and `A -` (the second alternative of asyncMessage with no `to`).
    const to = async.to?.();
    if (!to) return true;
    // `A->""` and `A->"":` name no target and carry no label: the same
    // dangling arrow. `A->"": x` has a label, so it stays a message.
    const emptyName = !(
      to.name?.()?.getFormattedText() || to.getFormattedText()
    );
    return emptyName && !async.content?.()?.getFormattedText();
  }

  const ret = stat.ret?.();
  if (ret) {
    // A bare `@return`: the parser recovers with an empty asyncMessage. A
    // `@return A->` keeps its `from`, which `@return A->B.m` relies on.
    const inner = ret.asyncMessage?.();
    return (
      !!ret.ANNOTATION_RET?.() && !!inner && !inner.from?.() && !inner.to?.()
    );
  }

  const message = stat.message?.();
  if (message) {
    // `r =` with no call after it.
    const body = message.messageBody?.();
    return (
      !!body?.assignment?.() &&
      !body.fromTo?.() &&
      !body.func?.() &&
      !message.braceBlock?.()
    );
  }

  return false;
}

export function pruneDanglingStatements(root: RuleContext): void {
  const visit = (node: RuleContext): void => {
    const children = node.children;
    if (!children) return;
    // Class identity, not `constructor.name`: a minified bundle renames classes.
    if (isContext(node, "BlockContext")) {
      let changed = false;
      const kept: (RuleContext | TerminalNode)[] = [];
      for (const child of children) {
        if (!isContext(child, "StatContext") || !isDanglingStat(child)) {
          kept.push(child);
          continue;
        }
        changed = true;
        // `A->` still names a participant: keep its `from` node in the block
        // (not as a statement) so participant collection sees it, and draw
        // no message.
        const from = child.asyncMessage()?.from();
        if (from) {
          from.parentCtx = node;
          kept.push(from);
        }
      }
      if (changed) node.children = kept;
    }
    for (const child of node.children!) {
      // A token has no children to visit.
      if ((child as RuleContext).children) visit(child as RuleContext);
    }
  };
  visit(root);
}
