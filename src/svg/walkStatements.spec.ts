import { describe, it, expect } from "bun:test";
import { RootContext } from "@/parser";
import { layoutOf, statementInfosOf } from "./walkStatements";

function spuriousLoops(dsl: string): number {
  const root = RootContext(dsl) as any;
  return statementInfosOf(root).filter(
    (s) =>
      s.kind === "fragment" && s.fragment?.kind === "loop" && s.label === "",
  ).length;
}

describe("walkStatements — stray icon tokens do not create spurious Loop fragments (#367)", () => {
  it("icon-only if-condition: if([check]) { A.m() }", () => {
    expect(spuriousLoops("if([check]) {\n  A.m()\n}")).toBe(0);
  });

  it("icon + participant in if-condition with icon body: if([check] a) { [rocket] }", () => {
    expect(spuriousLoops("if([check] a) {\n  [rocket]\n}")).toBe(0);
  });

  it("icon participant with icon method: [rocket]A.[]method() {}", () => {
    expect(spuriousLoops("[rocket]A.[]method() {}")).toBe(0);
  });

  it("still emits a real Loop fragment for a genuine while/loop", () => {
    const root = RootContext("while(x) {\n  A.m()\n}") as any;
    const loops = statementInfosOf(root).filter(
      (s) => s.kind === "fragment" && s.fragment?.kind === "loop",
    );
    expect(loops.length).toBe(1);
    expect(loops[0].label).toBe("x");
  });
});

describe("walkStatements — fragment sections carry structured guards", () => {
  const guardsOf = (dsl: string) =>
    statementInfosOf(RootContext(dsl) as any)
      .find((s) => s.kind === "fragment")
      ?.fragment?.sections.map((s) => [s.guardKeyword, s.condition]);

  it("alt keeps the two-word else-if keyword apart from its condition", () => {
    expect(
      guardsOf("if(a) { A.m }\nelse if(b c) { B.m }\nelse { C.m }"),
    ).toEqual([
      ["if", "a"],
      ["else if", "b c"],
      ["else", undefined],
    ]);
  });

  it("try/catch/finally keeps the exception apart from the keyword", () => {
    expect(
      guardsOf("try { A.m } catch(IO ex) { B.m } finally { C.m }"),
    ).toEqual([
      ["try", undefined],
      ["catch", "IO ex"],
      ["finally", undefined],
    ]);
  });
});

describe("statementInfosOf", () => {
  const code = `A.m() {
  if(x) { B.n() } else { C.o() }
  return r
}
B->C: async`;

  it("retains the statement order and sequence numbers for a nested fragment", () => {
    const root = RootContext(code) as any;
    expect(
      statementInfosOf(root).map(({ kind, label, number }) => [
        kind,
        label,
        number,
      ]),
    ).toEqual([
      ["sync", "m()", "1"],
      ["fragment", "x", "1.1"],
      ["sync", "n()", "1.1.1"],
      ["sync", "o()", "1.1.2"],
      ["return", "r", "1.2"],
      ["async", "async", "2"],
    ]);
  });

  it("walks a parse tree once", () => {
    const root = RootContext(code) as any;
    expect(statementInfosOf(root)).toBe(statementInfosOf(root));
  });

  it("walks another parse tree again", () => {
    const one = statementInfosOf(RootContext("A.m()") as any);
    const other = statementInfosOf(RootContext("A.m()\nB.n()") as any);
    expect(one.length).toBe(1);
    expect(other.length).toBe(2);
  });

  it("opens the first-gap clearance above the first root statement only", () => {
    const root = RootContext("A.m()\nif(x) {\n  B.n()\n}") as any;
    const plain = layoutOf(root);
    const open = layoutOf(root, 12);
    expect(open.infos.map((i) => i.top)).toEqual(
      plain.infos.map((i) => i.top + 12),
    );
    expect(open.totalHeight).toBe(plain.totalHeight + 12);
    expect(layoutOf(root)).toBe(plain);
  });

  it("opens no clearance in a document without statements", () => {
    const root = RootContext("A") as any;
    expect(layoutOf(root, 12).totalHeight).toBe(layoutOf(root).totalHeight);
  });

  it("has no statements for an empty document", () => {
    expect(statementInfosOf(null)).toEqual([]);
    expect(statementInfosOf(undefined)).toEqual([]);
  });
});
