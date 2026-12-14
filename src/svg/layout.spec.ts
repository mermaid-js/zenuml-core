import { describe, it, expect } from "bun:test";
import { layoutOf } from "@/svg/walkStatements";
import { RootContext } from "@/parser/index";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";

describe("layoutOf vertical layout", () => {
  it.each(["if", "loop", "opt"])(
    "reserves the 28px padded guard row in %s fragments",
    (kind) => {
      const root = RootContext(`${kind}(check) {\n A->B:work\n}`)!;
      const stat = root.block().stat()[0];
      const fragment = kind === "if" ? stat.alt().ifBlock() : stat[kind]();
      const child = fragment.braceBlock().block().stat()[0];
      const positions = layoutOf(root).coordinates;
      const outer = positions.get(createStatementKey(stat)!);
      const inner = positions.get(createStatementKey(child)!);
      // Border1 + title25 + guard28 + statement margin16.
      expect(inner!.top - outer!.top).toBe(70);
    },
  );
  it("should not throw on sync message with nested block", () => {
    const rootContext = RootContext("A.a(){B.b()}");
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  it("should not throw on creation with nested block", () => {
    const rootContext = RootContext("A=new A(){ B.c() }");
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  it("should not throw on simple sync message", () => {
    const rootContext = RootContext("A.method()");
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  it("should not throw on fragment (alt)", () => {
    const rootContext = RootContext("if(x) { A.a() } else { B.b() }");
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  it("should not throw on try-catch-finally", () => {
    const rootContext = RootContext(
      "try { A.a() } catch(e) { B.b() } finally { C.c() }",
    );
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  it("should not throw on creation with assignment", () => {
    const rootContext = RootContext("A=new A()");
    expect(() => layoutOf(rootContext)).not.toThrow();
  });

  describe("public API", () => {
    it("totalHeight is a positive number", () => {
      const rootContext = RootContext("A.method()");
      const layout = layoutOf(rootContext);
      expect(layout.totalHeight).toBeGreaterThan(0);
    });

    it("coordinates has nothing for unknown key", () => {
      const rootContext = RootContext("A.method()");
      const layout = layoutOf(rootContext);
      expect(layout.coordinates.get("nonexistent")).toBeUndefined();
    });
  });
});
