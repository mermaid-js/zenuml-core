import { describe, expect, it } from "bun:test";
import { renderFragment } from "./fragment";
import type { FragmentGeometry } from "../buildStatementGeometry";
import { renderToSvg } from "../renderToSvg";
import { layoutOf } from "../walkStatements";
import { RootContext } from "@/parser";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";

const fragment: FragmentGeometry = {
  kind: "loop",
  headerLabel: undefined,
  guardKeyword: undefined,
  labelWidth: undefined,
  label: "check",
  x: 100,
  y: 20,
  headerY: 21,
  width: 200,
  height: 100,
  number: "2.1.3",
  depth: 0,
  sections: [],
};

const parse = (geometry: FragmentGeometry) => {
  const container = document.createElement("div");
  container.innerHTML = `<svg>${renderFragment(geometry)}</svg>`;
  return container;
};

describe("SVG fragment header numbering", () => {
  it("draws a compact header tab with a 45-degree cut", () => {
    const header = parse(fragment).querySelector(".fragment-header-rule")!;
    const path = header.getAttribute("d")!;
    const [right, top, cutStart, cutEnd, bottom] = path
      .match(/[-\d.]+/g)!
      .map(Number);
    expect(right).toBeLessThan(fragment.x + fragment.width);
    expect(right - cutEnd).toBe(10);
    expect(bottom - cutStart).toBe(10);
    expect(cutStart).toBeGreaterThan(top);
  });
  it("keeps the number inside the header, before the icon and type", () => {
    const view = parse(fragment);
    const number = view.querySelector(".seq-number")!;
    const numberBackground = view.querySelector(".fragment-number-bg")!;
    const label = view.querySelector(".fragment-label")!;
    const numberX = Number(number.getAttribute("x"));
    const backgroundX = Number(numberBackground.getAttribute("x"));
    expect(numberX).toBeGreaterThan(fragment.x);
    expect(number.getAttribute("text-anchor")).not.toBe("end");
    expect(backgroundX).toBeLessThan(numberX);
    expect(Number(numberBackground.getAttribute("width"))).toBeGreaterThan(0);
    expect(numberBackground.getAttribute("height")).toBe("16");
    expect(numberBackground.getAttribute("rx")).toBe("2");
    expect(view.querySelector(".fragment-number-divider")).toBeNull();
    expect(Number(label.getAttribute("x"))).toBeGreaterThan(numberX);
    // The number is lifted 0.5px and the small-caps title 1.5px so both ink
    // centres sit on the header's centre line.
    expect(Number(label.getAttribute("y"))).toBe(
      Number(number.getAttribute("y")) - 1,
    );
  });

  it("does not reserve a divider or number gap when the number is absent", () => {
    const view = parse({ ...fragment, number: undefined });
    expect(view.querySelector(".seq-number")).toBeNull();
    expect(view.querySelector(".fragment-number-bg")).toBeNull();
    expect(view.querySelector(".fragment-number-divider")).toBeNull();
    expect(view.querySelector(".fragment-label")?.getAttribute("x")).toBe(
      "127",
    );
  });

  it("widens a narrow header to keep a long number and type inside its border", () => {
    const view = parse({
      ...fragment,
      width: 100,
      number: "12.12.12.12.12.12.12.12",
    });
    const rule = view.querySelector(".fragment-header-rule")!;
    const label = view.querySelector(".fragment-label")!;
    const headerRight = Number(rule.getAttribute("d")!.split(" ")[1]);
    expect(headerRight).toBeGreaterThan(Number(label.getAttribute("x")) + 28);
  });

  it("allocates long nested titles in the diagram geometry and enclosing frames", () => {
    const code = "loop(check) {\n".repeat(14) + "A->A:m\n" + "}\n".repeat(14);
    const result = renderToSvg(code);
    const fragments = result.geometry!.fragments;
    expect(fragments).toHaveLength(14);
    expect(fragments[13].width).toBeGreaterThan(160);
    for (let i = 1; i < fragments.length; i++) {
      const outer = fragments[i - 1];
      const inner = fragments[i];
      expect(outer.x + outer.width).toBeGreaterThanOrEqual(
        inner.x + inner.width + 10,
      );
    }
    expect(
      result.geometry!.width + result.geometry!.frameBorderRight,
    ).toBeGreaterThanOrEqual(Math.max(...fragments.map((f) => f.x + f.width)));
  });
});

describe("SVG fragment section labels follow the guard keyword", () => {
  const section = (guardKeyword: string, y: number, condition?: string) => ({
    guardKeyword,
    condition,
    y,
    height: 0,
  });

  it("renders catch as keyword plus exception, and finally as keyword only", () => {
    const view = parse({
      ...fragment,
      kind: "tcf",
      label: "",
      sections: [
        section("try", 20),
        section("catch", 60, "IO error"),
        section("finally", 90),
      ],
    });
    const texts = [...view.querySelectorAll(".fragment-section-dim")].map((g) =>
      [...g.querySelectorAll("text")].map((t) => t.textContent),
    );
    expect(texts).toEqual([["catch", "IO error"], ["finally"]]);
  });

  it("renders an alt else-if as one guard row with a two-word keyword", () => {
    const view = parse({
      ...fragment,
      kind: "alt",
      label: "a",
      sections: [section("if", 20, "a"), section("else if", 60, "b c")],
    });
    const rows = view.querySelectorAll(".guard-row");
    const last = rows[rows.length - 1];
    expect(last.querySelector(".guard-keyword")?.textContent).toBe("else if");
    expect(last.querySelector(".fragment-condition")?.textContent).toBe("b c");
  });
});

describe("SVG ref box", () => {
  // Chromium measurements of the HTML view for the same source: the ref box is
  // 74px tall, its pentagon label holds the number and "Ref", and only the
  // reference content is written, centred to the right of the label column.
  const code = "A B\nA->B: before\nref(Login, A, B)\nB->A: after";

  it("writes only the reference content as a centred body", () => {
    const { svg, geometry } = renderToSvg(code);
    expect(svg).not.toContain("ref(");
    const ref = parse(geometry!.fragments[0]).querySelector(".fragment-ref")!;
    expect(ref.textContent).not.toContain("ref(");
    const body = ref.querySelector(".ref-body")!;
    expect(body.textContent).toBe("Login");
    expect(body.getAttribute("text-anchor")).toBe("middle");
    expect(ref.querySelector(".fragment-label")?.textContent).toBe("Ref");
    expect(ref.querySelector(".fragment-icon")).not.toBeNull();
    expect(ref.querySelector(".fragment-header-rule")).not.toBeNull();
    expect(ref.querySelector(".guard-row")).toBeNull();
  });

  it("is as tall as the HTML ref box and moves the next message down", () => {
    const { geometry } = renderToSvg(code);
    const [fragment] = geometry!.fragments;
    expect(fragment.height).toBe(74);
    const after = geometry!.messages.find((m) => m.label === "after")!;
    // The HTML view starts the "after" statement 90px below the ref box's top;
    // a message stroke sits 15.5px into its statement.
    expect(after.y - fragment.y).toBe(105.5);
  });

  it("keeps a comment above the box, as the HTML view does", () => {
    // Chromium: the HTML view draws the comment absolutely, 16px above the
    // box, so the comment adds no height (frame 281px with or without it).
    const plain = renderToSvg("A B\nref(A, B, Login)\nA->B: y");
    const noted = renderToSvg("A B\n// note on ref\nref(A, B, Login)\nA->B: y");
    const [box] = noted.geometry!.fragments;
    expect(noted.height).toBe(plain.height);
    expect(box.y).toBe(plain.geometry!.fragments[0].y);
    expect(box.height).toBe(74);
    const comment = noted.geometry!.comments[0];
    // Chromium: its baseline sits 2px above the box.
    expect(comment.y).toBeLessThanOrEqual(box.y);
    expect(comment.y).toBeGreaterThan(box.y - 16);
  });

  it("puts a created participant after a commented ref on its «create» arrow", () => {
    const code = "A B\n// note on ref\nref(A, B, Login)\nA->B: y\nnew D()";
    expect(layoutOf(RootContext(code)!).creationTops.get("D")).toBe(186);
  });

  it("widens the fragment and the canvas for long reference text", () => {
    // Chromium: the HTML view's frame is 515px wide for this source.
    const title =
      "AVeryLongReferenceTitleThatIsMuchWiderThanTheParticipantsSpan";
    const { width, geometry } = renderToSvg(
      `A B\nA->B: x\nref(${title}, A, B)`,
    );
    expect(width).toBeGreaterThanOrEqual(515);
    const [fragment] = geometry!.fragments;
    const bodyWidth = measureTextWithFont(title, "14px");
    expect(fragment.width).toBeGreaterThanOrEqual(
      fragment.bodyLeft! + bodyWidth,
    );
  });
});

describe("SVG sections of recovered fragments", () => {
  it("places a section without statements below the previous section", () => {
    // `else if([warning] rate limited)` recovers as a guard with no block.
    const { geometry } = renderToSvg(
      "if([check] authorized) {\n  A.proceed()\n} else if([warning] rate limited) {\n  A.wait()\n} else {\n  A.deny()\n}",
    );
    const alt = geometry!.fragments.find((f) => f.kind === "alt")!;
    const proceed = geometry!.messages.find((m) => m.label === "proceed()")!;
    const elseIf = alt.sections.find((s) => s.guardKeyword === "else if")!;
    // The HTML view draws the else-if separator 8px below the previous
    // section's end: 16px under the proceed() occurrence.
    expect(elseIf.y).toBeGreaterThan(proceed.y);
    expect(elseIf.y + elseIf.height).toBe(alt.y + alt.height);
  });

  it.each([
    ["else", "A B\nif(x){A->B:m\n}\nelse"],
    ["finally", "A B\ntry {A->B:m\n} catch(e) { B->A:n\n} finally"],
  ])("does not draw a %s keyword that has no block", (keyword, code) => {
    // The HTML view hides an else or finally section without a block.
    const { svg } = renderToSvg(code);
    expect(svg.includes(`>${keyword}</text>`)).toBe(false);
  });
});
