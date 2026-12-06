import { describe, it, expect } from "bun:test";
import {
  OCCURRENCE_BAR_SIDE_WIDTH as SIDE,
  OCCURRENCE_EMPTY_HEIGHT,
} from "@/positioning/Constants";
import { RootContext } from "@/parser";
import { Coordinates } from "@/positioning/Coordinates";
import { WidthProviderOnCanvas } from "@/positioning/WidthProviderFunc";
import { renderToSvg } from "./renderToSvg";
import { layoutOf } from "./walkStatements";
import { PARTICIPANT_VISUAL_HEIGHT } from "./svgConstants";
import { buildMessages } from "./buildStatementGeometry";
import { buildParticipants } from "./buildParticipantGeometry";
import { OrderedParticipants } from "@/parser/OrderedParticipants";
import { CASES } from "../../e2e/data/compare-cases.js";

/** The lowest point the returns of a diagram need below them. */
function returnBottom(code: string) {
  const root = RootContext(code)!;
  const coordinates = new Coordinates(root, WidthProviderOnCanvas);
  const layout = layoutOf(root);
  const participants = buildParticipants(
    OrderedParticipants(root),
    coordinates,
    layout.arrowCreationTops,
    WidthProviderOnCanvas,
  );
  return buildMessages(layout, coordinates, participants).maxReturnBottom;
}

// Pins the per-statement geometry at the renderToSvg entry.
function geometryOf(code: string) {
  const geometry = renderToSvg(code).geometry!;
  const root = RootContext(code)!;
  const coordinates = new Coordinates(root, WidthProviderOnCanvas);
  const x = (name: string) => coordinates.getPosition(name);
  const infos = layoutOf(root).infos;
  return { geometry, x, infos, coordinates };
}

describe("call geometry", () => {
  it("sync call: an arrow stopping at the new occurrence, plus the occurrence", () => {
    const { geometry, x } = geometryOf("A->B.m() {\n  B.n()\n}");
    const [message] = geometry.messages;
    expect(message).toMatchObject({
      toX: x("B") - SIDE,
      arrowStyle: "solid",
      isReverse: false,
    });
    const occurrence = geometry.occurrences.find(
      (o) => o.participantName === "B",
    )!;
    expect(occurrence.x).toBe(x("B") - SIDE);
    expect(occurrence.y).toBe(message.y - 1.5);
    expect(geometry.returns).toHaveLength(0);
  });

  it("async call: open arrow to the lifeline, no occurrence", () => {
    const { geometry, x } = geometryOf("A->B: hello");
    expect(geometry.messages[0]).toMatchObject({
      fromX: x("A"),
      toX: x("B"),
      arrowStyle: "open",
      label: "hello",
    });
    expect(geometry.occurrences).toHaveLength(0);
  });

  it("self call: a loop at the sender, no message arrow", () => {
    const { geometry } = geometryOf("A.m() {\n  A.again()\n}");
    expect(geometry.selfCalls).toHaveLength(1);
    expect(geometry.selfCalls[0]).toMatchObject({ arrowStyle: "solid" });
    expect(geometry.occurrences).toHaveLength(2);
  });

  it("async self call: open arrow, 28px wide", () => {
    const { geometry } = geometryOf("A->A: loop back");
    expect(geometry.selfCalls[0]).toMatchObject({
      arrowStyle: "open",
      width: 28,
    });
    expect(geometry.occurrences).toHaveLength(0);
  });

  it("pushes the arrow down by the inline comment height", () => {
    const plain = geometryOf("A->B: hello").geometry.messages[0];
    const commented = geometryOf("// note\nA->B: hello").geometry.messages[0];
    expect(commented.y - plain.y).toBe(20);
  });

  it("assignment return: numbered after the block children, leaving the occurrence bottom", () => {
    const { geometry, infos } = geometryOf("r = A->B.m() {\n  B.n()\n}");
    const number = infos.find((s) => s.kind === "sync")!.number;
    const ret = geometry.returns.find((r) => r.label === "r")!;
    expect(ret).toMatchObject({
      isSelf: false,
      isReverse: true,
      number: `${number}.2`,
    });
    const occ = geometry.occurrences.find((o) => o.participantName === "B")!;
    expect(ret.y).toBe(occ.y + occ.height - 2);
    expect(returnBottom("r = A->B.m() {\n  B.n()\n}")).toBe(ret.y + 46);
  });

  it("sender with an occurrence starts the arrow at its near edge", () => {
    const { geometry, x } = geometryOf("A->B.m() {\n  B->C.n()\n}");
    expect(geometry.messages[1].fromX).toBeGreaterThan(x("B"));
  });
});

describe("creation geometry", () => {
  it("centres the open arrow on the created participant box", () => {
    const { geometry, x } = geometryOf("A.m() {\n  new B\n}");
    const [creation] = geometry.creations;
    const target = geometry.participants.find((p) => p.name === "B")!;
    expect(creation.participant).toBe(target);
    expect(creation.message).toMatchObject({
      y: target.y + PARTICIPANT_VISUAL_HEIGHT / 2,
      toX: x("B"),
      arrowStyle: "open",
    });
    expect(geometry.returns).toHaveLength(0);
  });

  it("reserves an occurrence under the participant box, at least the empty height", () => {
    const { geometry, x } = geometryOf("new B");
    const target = geometry.participants.find((p) => p.name === "B")!;
    const occ = geometry.occurrences.find((o) => o.participantName === "B")!;
    expect(occ).toMatchObject({
      x: x("B") - SIDE,
      y: target.y + PARTICIPANT_VISUAL_HEIGHT - 2,
    });
    expect(occ.height).toBeGreaterThanOrEqual(OCCURRENCE_EMPTY_HEIGHT);
  });

  it("assignment return leaves the created occurrence bottom", () => {
    const { geometry } = geometryOf("A.m() {\n  b = new B()\n}");
    const occ = geometry.occurrences.find((o) => o.participantName === "b:B")!;
    expect(geometry.returns.find((r) => r.label === "b")).toMatchObject({
      y: occ.y + occ.height - 2,
      number: "1.1.1",
      isReverse: true,
    });
  });

  it("styles the arrow label from the styling comment", () => {
    const { geometry } = geometryOf("// [red]\nnew B");
    expect(geometry.creations[0].message.style).toEqual({ fill: "red" });
  });

  it("right-to-left creation points the arrow leftwards", () => {
    const { geometry } = geometryOf("B A\nA->B: x\nA.m() {\n  new B\n}");
    expect(geometry.creations[0].message.isReverse).toBe(true);
  });
});

describe("return, divider and comment geometry", () => {
  it("a final return inside a sync block runs right to left, 16.5 below its top", () => {
    const { geometry, infos } = geometryOf("A->B.m() {\n  return r\n}");
    const info = infos.find((s) => s.kind === "return")!;
    const ret = geometry.returns.find((r) => r.label === "r")!;
    expect(ret.isReverse).toBe(true);
    expect(ret.y).toBe(info.top + info.adjust + 16.5);
    expect(returnBottom("A->B.m() {\n  return r\n}")).toBe(ret.y + 45.5);
  });

  it("a divider spans the diagram at half its height", () => {
    const { geometry, infos, coordinates } = geometryOf(
      "A.m()\n==== Section ====\nB.n()",
    );
    const info = infos.find((s) => s.kind === "divider")!;
    expect(geometry.dividers[0]).toMatchObject({
      width: coordinates.getWidth(),
      label: info.label,
      y: info.top + info.adjust + info.height / 2,
    });
    expect(geometry.dividers[0].labelWidth).toBeGreaterThan(0);
  });

  it("an inline comment sits at the sender lifeline, ascent below the statement top", () => {
    const { geometry, infos, x } = geometryOf("// hello\nA->B: x");
    const info = infos.find((s) => s.kind === "async")!;
    expect(geometry.comments[0].text).toContain("hello");
    expect(geometry.comments[0].x).toBe(x("A") + 1);
    expect(geometry.comments[0].y).toBe(info.top + info.adjust + 15);
  });

  it("sorts returns by y and pushes overlapping ones 16px apart", () => {
    const { geometry } = geometryOf(CASES["return"]);
    expect(geometry.returns.map((r) => [r.label, r.y])).toEqual([
      ["ret1_annotation_ltr", 151.5],
      ["ret5_assign_ltr", 216],
      ["ret2_return_ltr", 282.5],
      ["ret0_assign_rtl", 316],
      ["ret2_return_rtl", 349.5],
      ["ret4_annotation_rtl", 382.5],
    ]);
  });

  it("nests an occurrence one side width right per containing occurrence", () => {
    const { geometry, x } = geometryOf("B.a() {\n  B.b() {\n    B.c()\n  }\n}");
    expect(
      geometry.occurrences
        .filter((o) => o.participantName === "B")
        .map((o) => o.x - (x("B") - SIDE)),
    ).toEqual([0, SIDE, 2 * SIDE]);
  });

  it("leaves another participant's occurrence inside that range alone", () => {
    const { geometry, x } = geometryOf("B.a() {\n  C.b()\n}");
    expect(geometry.occurrences.find((o) => o.participantName === "C")!.x).toBe(
      x("C") - SIDE,
    );
  });

  it("routes each statement kind to its own geometry list", () => {
    const { geometry } = geometryOf(
      "// note\nA->B.m() {\n  B->C: hi\n  B.self()\n  b = new D()\n  return r\n}\n== div ==\nif(x) {\n  A.k()\n}",
    );
    expect(geometry.messages.length).toBeGreaterThan(0);
    expect(geometry.selfCalls).toHaveLength(1);
    expect(geometry.creations).toHaveLength(1);
    expect(geometry.fragments).toHaveLength(1);
    expect(geometry.dividers).toHaveLength(1);
    expect(geometry.comments).toHaveLength(1);
    expect(geometry.returns.length).toBeGreaterThanOrEqual(2);
  });
});

describe("sync self-call height", () => {
  // Chromium measurements of the HTML view (content coordinates): a sync
  // self-call statement is 53px tall and its occurrence starts 29px below it.
  it.each([
    ["nested", "A.m() {\n method()\n B.after()\n}", 104, 133, 188.5],
    ["top level", "A->A.m()\nB.after()", 72, 101, 156.5],
  ])(
    "places a %s self-call's occurrence and the next message like the HTML view",
    (_, code, top, occurrenceY, afterY) => {
      const geometry = renderToSvg(code).geometry!;
      const occurrence = geometry.occurrences.find(
        (o) => o.participantName === "A" && o.y > top,
      )!;
      expect(occurrence.y).toBe(occurrenceY);
      expect(occurrence.height).toBe(24);
      expect(geometry.messages.find((m) => m.label === "after()")!.y).toBe(
        afterY,
      );
    },
  );

  it("keeps the HTML view's created participant top after a self-call", () => {
    // The HTML view places created participants from the walk's legacy
    // heights; a self-call must not move them.
    const code = "A->A.m()\nnew B()";
    expect(layoutOf(RootContext(code)!).creationTops.get("B")).toBe(132);
  });
});

describe("self return closing an occurrence", () => {
  // Chromium: the HTML view collapses the last return of an occurrence block
  // by 16px and moves it 1px down (MessageLayer.scss), self returns included.
  const code = "A B\nA.m() {\n  self {\n    return C\n  }\n}\nA->B.after()";

  it("collapses like the HTML view and moves the next message up", () => {
    const geometry = renderToSvg(code).geometry!;
    expect(geometry.messages.find((m) => m.label === "after()")!.y).toBe(222.5);
    const self = geometry.occurrences.find(
      (o) => o.participantName === "A" && o.y === 133,
    )!;
    expect(self.height).toBe(40);
    expect(geometry.returns[0].y).toBe(167.5);
  });

  it("keeps the HTML view's created participant top", () => {
    const tops = layoutOf(RootContext(code + "\nnew D()")!).creationTops;
    expect(tops.get("D")).toBe(268);
  });
});

describe("assigned creation with a block", () => {
  // Chromium: the HTML view's statement is 128px tall and its occurrence 90px.
  const code = "b = new B() {\n  B.inner()\n}\nA->C.after()\nnew D()";

  it("is as tall as the HTML view's", () => {
    const geometry = renderToSvg(code).geometry!;
    const occ = geometry.occurrences.find((o) => o.participantName === "b:B")!;
    expect(occ.height).toBe(90);
    expect(geometry.returns.find((r) => r.label === "b")!.y).toBe(
      occ.y + occ.height - 2,
    );
    expect(geometry.messages.find((m) => m.label === "after()")!.y).toBe(231.5);
  });

  it("keeps the HTML view's created participant top", () => {
    expect(layoutOf(RootContext(code)!).creationTops.get("D")).toBe(258);
  });
});

describe("«create» arrow position", () => {
  // Owner decision 2026-12-07: the created box is centred on the «create»
  // arrow, and the arrow sits where its statement is. The HTML view still
  // places the box at its legacy top; a separate HTML change moves it.
  const cases = [
    "B\nref(example)\nnew A()",
    "B\nref(one)\nref(two)\nref(three)\nnew A()",
    "ref(example)\nnew A(){ref(example)\n}\nref(example,A)",
    "B\n// - one\n// - two\n//\n// ```\n// x\n// ```\nB->B: s\nnew A()",
  ];

  it.each(cases)("follows the statement in %j", (code) => {
    const { geometry, infos } = geometryOf(code);
    const info = infos.find((i) => i.kind === "creation")!;
    const creation = geometry.creations[0];
    expect(creation.message.y).toBe(info.top + PARTICIPANT_VISUAL_HEIGHT / 2);
    // The created box is centred on the arrow.
    expect(creation.participant.y + PARTICIPANT_VISUAL_HEIGHT / 2).toBe(
      creation.message.y,
    );
    // Nothing drawn before the statement reaches the arrow.
    for (const f of geometry.fragments.filter((f) => f.y < info.top))
      expect(f.y + f.height).toBeLessThan(creation.message.y);
  });
});
