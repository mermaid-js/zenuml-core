import { describe, expect, it } from "bun:test";
import { RootContext } from "@/parser";
import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import { renderToSvg } from "./renderToSvg";
import { labelTargets, sourceKeyOf, trackSourceKeys } from "./sourceKeys";
import { CASES } from "../../scripts/oracle/svg-cases.mjs";

const scene = (innerSvg: string) => {
  const host = document.createElement("div");
  // happy-dom cannot parse the embedded font style; browsers can.
  host.innerHTML = `<svg>${innerSvg.replace(/<defs>[\s\S]*?<\/defs>/, "")}</svg>`;
  return host.querySelector("svg")!;
};

/** Every statement key in a document, mapped to its source text. */
function statements(code: string) {
  const out = new Map<string, string>();
  const walk = (node: any) => {
    if (typeof node?.message === "function" && node.start && node.stop)
      out.set(
        createStatementKey(node),
        code.slice(node.start.start, node.stop.stop + 1),
      );
    node?.children?.forEach(walk);
  };
  walk(RootContext(code));
  return out;
}

describe("SVG source keys off", () => {
  // The library and CLI render path records nothing.
  it("records no keys unless an SVG view asks for them", () => {
    trackSourceKeys(false);
    const { geometry } = renderToSvg("A B\nA->B: m\nB->A: r");
    expect(sourceKeyOf(geometry!.messages[0])).toBeUndefined();
  });
});

/** Each test turns tracking on itself: hook order differs across bun versions. */
const tracked = (name: string, body: () => void) =>
  it(name, () => {
    trackSourceKeys(true);
    try {
      body();
    } finally {
      trackSourceKeys(false);
    }
  });

describe("SVG source keys", () => {
  const code =
    "A B C\nA->B.m() {\n  B->C: hi\n  B.self()\n  r = new D()\n  return done\n}\nx = A->C.q()";

  tracked("pairs each drawn label with the statement it came from", () => {
    const result = renderToSvg(code);
    const sources = statements(code);
    const targets = labelTargets(scene(result.innerSvg), result.geometry!);
    expect(
      targets.map((t) => [
        t.kind,
        t.element.querySelector(".message-label,.return-label")?.textContent,
        sources.get(t.key)?.split("\n")[0],
      ]),
    ).toEqual([
      ["message", "m()", "A->B.m() {"],
      ["message", "hi", "B->C: hi"],
      ["message", "q()", "x = A->C.q()"],
      ["self-call", "self()", "B.self()"],
      ["creation", "«create»", "r = new D()"],
      ["assignment", "r", "r = new D()"],
      ["return", "done", "return done"],
      ["assignment", "x", "x = A->C.q()"],
    ]);
  });

  tracked("keeps the keys when numbering is off", () => {
    const keys = (enableNumbering: boolean) => {
      const result = renderToSvg(code, { enableNumbering });
      return labelTargets(scene(result.innerSvg), result.geometry!).map(
        (t) => t.key,
      );
    };
    expect(keys(false)).toEqual(keys(true));
  });

  tracked(
    "gives every label in the oracle cases a statement key, outside the geometry",
    () => {
      for (const [name, source] of Object.entries(
        CASES as Record<string, string>,
      )) {
        const result = renderToSvg(source);
        const g = result.geometry!;
        const sources = statements(source);
        for (const item of [
          ...g.messages,
          ...g.selfCalls,
          ...g.creations.map((c) => c.message),
          ...g.returns,
        ]) {
          const key = sourceKeyOf(item);
          expect({ name, key: key && sources.has(key) }).toEqual({
            name,
            key: true,
          });
        }
        expect(JSON.stringify(g)).not.toContain("sourceKey");
      }
    },
  );
});
