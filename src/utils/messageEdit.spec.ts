import { RootContext } from "@/parser";
import { describe, expect, it } from "vitest";
import { describeMessageEdit, type SourceSpan } from "./messageEdit";

const textAt = (source: string, [start, end]: SourceSpan) =>
  start === undefined || end === undefined || start < 0
    ? null
    : source.slice(start, end + 1);

describe("message source spans", () => {
  it("keeps the whole self invocation distinct from the menu's first signature", () => {
    const source = "ret = A->A.first().second()";
    const context = RootContext(source).block().stat()[0].message();
    const edit = describeMessageEdit("sync", context, "self");
    expect(textAt(source, edit.statement)).toBe(source);
    expect(textAt(source, edit.menuLabel)).toBe("first()");
    expect(textAt(source, edit.inlineLabel)).toBe("first().second()");
  });

  it("keeps a complex return selectable without making the rendered label editable", () => {
    const source = "return 1 + 2";
    const context = RootContext(source).block().stat()[0].ret().expr();
    const edit = describeMessageEdit("return", context);
    expect(textAt(source, edit.statement)).toBe("1 + 2");
    expect(textAt(source, edit.menuLabel)).toBe("1 + 2");
    expect(textAt(source, edit.inlineLabel)).toBeNull();
  });
});
