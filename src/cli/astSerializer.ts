/** Converts an ANTLR parse tree to a JSON-safe plain object for `--parse`. */

interface AstNode {
  type: string;
  ruleName?: string;
  text?: string;
  children?: AstNode[];
}

/** Get rule names from the parser embedded in a context node. */
function getRuleNames(ctx: any): string[] | undefined {
  return ctx?.parser?.ruleNames;
}

export function serializeParseTree(node: any): AstNode {
  if (!node) return { type: "null" };

  // Terminal node (leaf token)
  if (node.symbol !== undefined) {
    return {
      type: "terminal",
      text: node.getText(),
    };
  }

  // ANTLR parser rule context node
  const ruleNames = getRuleNames(node);
  const ruleName =
    ruleNames && node.ruleIndex !== undefined
      ? ruleNames[node.ruleIndex]
      : undefined;

  const result: AstNode = {
    type: "rule",
  };
  if (ruleName) {
    result.ruleName = ruleName;
  }

  const children = node.children;
  if (children && children.length > 0) {
    result.children = children.map((child: any) => serializeParseTree(child));
  }

  return result;
}
