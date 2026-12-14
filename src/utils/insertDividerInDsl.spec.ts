import { expect, test } from "vitest";
import { insertDividerInDsl } from "./insertDividerInDsl";

test.each([
  ["", [], 0, "==Step=="],
  ["A\n", [], 0, "A\n==Step=="],
  ["A", [], 0, "A\n==Step=="],
  ["A\nA.first()", [[2, 10]], 0, "A\n==Step==\nA.first()"],
  ["A.first()", [[0, 8]], 1, "A.first()\n==Step=="],
  ["A.first()\n}", [[0, 8]], 1, "A.first()\n==Step==\n}"],
  ["A.first()\n\n}", [[0, 8]], 1, "A.first()\n==Step==\n}"],
] as const)(
  "inserts a divider in %j",
  (code, ranges, insertIndex, expected) => {
    const result = insertDividerInDsl({
      code,
      blockContext: {
        stat: () =>
          ranges.map(([start, stop]) => ({ start: { start }, stop: { stop } })),
      },
      insertIndex,
      label: "Step",
    });
    expect(result.code).toBe(expected);
    const [start, end] = result.labelPosition;
    expect(code.indexOf("Step")).toBe(-1);
    expect(result.code.slice(start, end + 1)).toBe("Step");
  },
);
