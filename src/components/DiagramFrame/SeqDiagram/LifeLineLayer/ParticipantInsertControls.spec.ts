import { describe, expect, it } from "vitest";
import { insertButtons } from "./ParticipantInsertControls";
import { MARGIN } from "@/positioning/Constants";

const lefts = (edges: Record<string, { boxLeft: number; boxRight: number }>) =>
  insertButtons(Object.keys(edges), (name) => edges[name]).map(
    ({ testId, left }) => [testId, left],
  );

describe("insertButtons", () => {
  it("puts a gap button at the midpoint of two participants' DOM box edges", () => {
    // A right at 100, B left at 180 → midpoint 140
    expect(
      lefts({
        A: { boxLeft: 50, boxRight: 100 },
        B: { boxLeft: 180, boxRight: 230 },
      }),
    ).toEqual([
      ["participant-prepend-button", 50 - MARGIN / 2],
      ["participant-insert-button-0", 140],
      ["participant-append-button", 230 + MARGIN / 2],
    ]);
  });

  it("uses the same fixed edge offsets for a single participant", () => {
    expect(lefts({ A: { boxLeft: 50, boxRight: 100 } })).toEqual([
      ["participant-prepend-button", 50 - MARGIN / 2],
      ["participant-append-button", 100 + MARGIN / 2],
    ]);
  });

  it("has no buttons when there are no participants", () => {
    expect(lefts({})).toEqual([]);
  });
});
