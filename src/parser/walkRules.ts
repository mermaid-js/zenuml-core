import antlr4 from "antlr4";

const TerminalNode = (antlr4 as any).tree.TerminalNode;

/**
 * `ParseTreeWalker.DEFAULT.walk` for a listener that only handles rules: one
 * that leaves `visitTerminal`, `visitErrorNode`, `enterEveryRule` and
 * `exitEveryRule` as the empty methods of `sequenceParserListener`.
 *
 * It calls the same `enterX` and `exitX` methods in the same order. ANTLR's
 * walker also makes four empty calls and two `instanceof` tests for every
 * node, tokens included, and the layout walks each nested statement once per
 * enclosing statement; here a token costs one test and nothing else.
 *
 * An error node is a terminal node (`ErrorNodeImpl` extends
 * `TerminalNodeImpl`), so one test covers both.
 */
export function walkRules(listener: unknown, node: any): void {
  if (node instanceof TerminalNode) return;
  node.enterRule(listener);
  const children = node.children;
  if (children) {
    // Read the length each time, as ANTLR's walker does.
    for (let i = 0; i < children.length; i++) walkRules(listener, children[i]);
  }
  node.exitRule(listener);
}
