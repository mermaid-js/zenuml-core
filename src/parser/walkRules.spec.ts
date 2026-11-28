import antlr4 from "antlr4";
import { describe, expect, test } from "bun:test";
import sequenceParserListener from "../generated-parser/sequenceParserListener";
import { RootContext } from "./index";
import { walkRules } from "./walkRules";
import { CASES } from "../../e2e/data/compare-cases.js";

// A listener that records every rule callback it receives, in order.
function recorder() {
  const calls: Array<[string, unknown]> = [];
  const listener = new Proxy(new sequenceParserListener(), {
    get(target, name, receiver) {
      const own = Reflect.get(target, name, receiver);
      if (typeof name !== "string" || !/^(enter|exit)[A-Z]/.test(name)) {
        return own;
      }
      if (name === "enterEveryRule" || name === "exitEveryRule") return own;
      return (ctx: unknown) => {
        calls.push([name, ctx]);
      };
    },
  });
  return { listener, calls };
}

describe("walkRules", () => {
  const documents: Record<string, string> = {
    ...CASES,
    "syntax-error": "A.m( {\n  B->C: x\n}}\nif(",
    "error-node": "A->B: hi\n) ) )\nC.d()",
  };

  test("calls the rule callbacks ANTLR's walker calls, in the same order", () => {
    let callbacks = 0;
    for (const [name, code] of Object.entries(documents)) {
      const root = RootContext(code);
      if (!root) continue;
      const antlr = recorder();
      antlr4.tree.ParseTreeWalker.DEFAULT.walk(antlr.listener as any, root);
      const lean = recorder();
      walkRules(lean.listener, root);

      expect(lean.calls.length, name).toBe(antlr.calls.length);
      for (let i = 0; i < antlr.calls.length; i++) {
        expect(lean.calls[i][0], name).toBe(antlr.calls[i][0]);
        // The same node object, not just a node of the same rule.
        expect(lean.calls[i][1] === antlr.calls[i][1], name).toBe(true);
      }
      callbacks += antlr.calls.length;
    }
    expect(callbacks).toBeGreaterThan(1000);
  });

  test("walks a subtree from any rule node", () => {
    const stat = RootContext("A.m() { if(x) { B.n() } }").block().stat()[0];
    const antlr = recorder();
    antlr4.tree.ParseTreeWalker.DEFAULT.walk(antlr.listener as any, stat);
    const lean = recorder();
    walkRules(lean.listener, stat);
    expect(lean.calls.map(([name]) => name)).toEqual(
      antlr.calls.map(([name]) => name),
    );
    expect(lean.calls[0]).toEqual(["enterStat", stat]);
  });
});
