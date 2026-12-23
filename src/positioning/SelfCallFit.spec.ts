import { Coordinates } from "./Coordinates";
import { stubWidthProvider } from "@/../test/unit/parser/fixture/Fixture";
import { RootContext } from "@/parser";
import { statementInfosOf } from "@/svg/walkStatements";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import { contextFrame } from "./ContextFrame";
import { selfCallLabelWidth } from "./wrapSelfCallLabel";
import { fitDiagram, fitFragment } from "./SelfCallFit";

const layout = (code: string) => {
  const root = RootContext(code)!;
  const coordinates = new Coordinates(root, stubWidthProvider);
  const infos = statementInfosOf(root);
  const fragments = infos
    .filter((info) => info.kind === "fragment")
    .map((info) => ({
      plain: TotalWidth(info.statNode, coordinates),
      left: contextFrame(info.statNode, coordinates).x,
      ...fitFragment(info, infos, coordinates, false, 0),
    }));
  return { coordinates, infos, fragments };
};
const LABEL = "recordLedgerEntry()";
/** The label's right edge: it starts after `bars` activation bars. */
const inkRight = (coordinates: Coordinates, bars: number) =>
  coordinates.getPosition("B") + bars * 7 + 6 + selfCallLabelWidth([LABEL]);

describe("self-call labels of the rightmost participant", () => {
  test.each([1, 2, 3])(
    "the diagram contains a label after %i activation bars",
    (bars) => {
      const open = Array.from({ length: bars - 1 }, () => "f() {\n").join("");
      const { coordinates, infos } = layout(
        `A B\nA->B.run() {\n${open}${LABEL}\n${"}\n".repeat(bars)}`,
      );
      const right = inkRight(coordinates, bars);
      const needed = right + 4;
      // Not even the padding holds it: the diagram grows, by what it needs.
      expect(fitDiagram(infos, coordinates, false, right - 11)).toBe(needed);
      // It fits, if only in the padding: nothing moves.
      expect(fitDiagram(infos, coordinates, false, right - 10)).toBe(
        right - 10,
      );
      expect(fitDiagram(infos, coordinates, false, 900)).toBe(900);
    },
  );

  test("a fragment grows for its label, and the one around it follows", () => {
    const { fragments, coordinates } = layout(
      `A B\nA->B.run() {\nopt {\nloop(x) {\n${LABEL}\n}\n}\n}`,
    );
    const [outer, inner] = fragments;
    const right = inkRight(coordinates, 1);
    expect(inner.left + inner.plain).toBeLessThan(right);
    expect(inner.right).toBe(right + 4);
    expect(outer.right).toBe(right + 14);
  });

  test("a label that fits leaves the fragments alone", () => {
    const { fragments } = layout(`A B\nA->B.run() {\nopt {\nx()\n}\n}`);
    expect(fragments[0].right).toBeUndefined();
    expect(fragments[0].width).toBe(0);
  });
});
