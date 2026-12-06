interface AstNode {
  type: string;
  ruleName?: string;
  text?: string;
  children?: AstNode[];
}

/** Convert an ANTLR parse tree to the JSON AST used by the CLI. */
export function serializeParseTree(node: any): AstNode {
  if (!node) return { type: "null" };
  if (node.symbol !== undefined)
    return { type: "terminal", text: node.getText() };

  const result: AstNode = { type: "rule" };
  const ruleName = node.parser?.ruleNames?.[node.ruleIndex];
  if (ruleName) result.ruleName = ruleName;
  if (node.children?.length)
    result.children = node.children.map(serializeParseTree);
  return result;
}
