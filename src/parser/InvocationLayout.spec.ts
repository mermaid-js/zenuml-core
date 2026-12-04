import { describe, expect, it } from "bun:test";
import { RootContext } from "@/parser";
import { invocationLayoutOf } from "./InvocationLayout";

describe("invocation layout inputs", () => {
  it("shares the nested block and editable assignment range", () => {
    const code = "A B\nresult = B.fetch() { A.finish() }";
    const context = RootContext(code).block().stat()[0].message();
    const layout = invocationLayoutOf(context);
    expect(layout).toBe(invocationLayoutOf(context));
    expect(layout.block).toBe(context.braceBlock().block());
    const [start, stop] = layout.assignment!.assigneePosition;
    expect(code.slice(start, stop + 1)).toBe("result");
  });
});
