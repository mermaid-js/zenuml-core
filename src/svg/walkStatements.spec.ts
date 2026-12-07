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
    const open = layoutOf(root, { firstGapClearance: 12 });
    expect(open.infos.map((i) => i.top)).toEqual(
      plain.infos.map((i) => i.top + 12),
    );
    expect(open.totalHeight).toBe(plain.totalHeight + 12);
    expect(layoutOf(root)).toBe(plain);
  });

  it("opens no clearance in a document without statements", () => {
    const root = RootContext("A") as any;
    expect(layoutOf(root, { firstGapClearance: 12 }).totalHeight).toBe(
      layoutOf(root).totalHeight,
    );
  });

  it("keeps only the header of a collapsed fragment (HTML: 1 + 25 + 10 + 1)", () => {
    const root = RootContext("if(x) {\n  A->B: in\n}\nA->B: after") as any;
    const plain = layoutOf(root);
    const [alt, , after] = plain.infos;
    const folded = layoutOf(root, { collapsed: new Set([alt.key]) });
    const [shut, next] = folded.infos;
    expect(shut).toMatchObject({ key: alt.key, collapsed: true, height: 37 });
    expect(next.key).toBe(after.key);
    expect(plain.infos[2].top - next.top).toBe(alt.height - 37);
    expect(layoutOf(root, { collapsed: new Set([alt.key]) })).toBe(folded);
  });

  it("keeps the margins and returns of a collapsed call's statements", () => {
    const root = RootContext(
      "A->B.m() {\n  B->C: one\n  B->C: two\n  return r\n}\nA->B: after",
    ) as any;
    const plain = layoutOf(root);
    const call = plain.infos[0];
    const folded = layoutOf(root, { collapsed: new Set([call.key]) });
    // The two messages keep their 16 px margins at height 0; the return stays.
    expect(folded.infos.map((i) => i.kind)).toEqual([
      "sync",
      "return",
      "async",
    ]);
    expect(folded.infos[0]).toMatchObject({ collapsed: true });
    const one = plain.infos[1];
    const two = plain.infos[2];
    expect(plain.totalHeight - folded.totalHeight).toBe(
      one.height + two.height,
    );
  });

  it("starts hidden creations where the expanded layout does, visible ones with their arrow", () => {
    const root = RootContext(
      "A->B.start() {\n  new C\n}\nif(x) {\n  new D\n}\nnew E\nA->B: after",
    ) as any;
    const plain = layoutOf(root, { firstGapClearance: 8 });
    const [call, , alt] = plain.infos;
    const folded = layoutOf(root, {
      firstGapClearance: 8,
      collapsed: new Set([call.key, alt.key]),
    });
    // C and D are hidden: the HTML view starts their lifelines where the
    // expanded layout does.
    expect(plain.creationTops.get("C")).toBeGreaterThan(0);
    expect(plain.creationTops.get("D")).toBeGreaterThan(0);
    expect(folded.creationTops.get("C")).toBe(plain.creationTops.get("C"));
    expect(folded.creationTops.get("D")).toBe(plain.creationTops.get("D"));
    // E is drawn: its box moves up with its «create» arrow.
    const e = (layout: typeof plain) =>
      layout.infos.find((i) => i.kind === "creation" && i.to === "E")!;
    const moved = e(plain).top - e(folded).top;
    expect(moved).toBeGreaterThan(0);
    expect(folded.creationTops.get("E")).toBe(
      plain.creationTops.get("E")! - moved,
    );
  });

  it("has no statements for an empty document", () => {
    expect(statementInfosOf(null)).toEqual([]);
    expect(statementInfosOf(undefined)).toEqual([]);
  });
});
