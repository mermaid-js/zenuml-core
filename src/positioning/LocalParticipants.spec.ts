import { describe, expect, it } from "bun:test";
import { RootContext } from "@/parser";
import { _STARTER_ } from "@/parser/OrderedParticipants";
import { getLocalParticipantNames } from "./LocalParticipants";

describe("getLocalParticipantNames", () => {
  const root = RootContext("A B C.method { D->E.method }");
  const outer = root.block().stat()[0];
  const inner = outer.message().braceBlock().block().stat()[0];

  it("lists the origin, then the participants of the subtree", () => {
    expect(getLocalParticipantNames(outer)).toEqual([_STARTER_, "C", "D", "E"]);
    expect(getLocalParticipantNames(inner)).toEqual(["C", "D", "E"]);
  });

  it("is empty without a context", () => {
    expect(getLocalParticipantNames(null)).toEqual([]);
    expect(getLocalParticipantNames(undefined)).toEqual([]);
  });

  it("collects a context once and shares a read-only list", () => {
    const names = getLocalParticipantNames(outer);
    expect(getLocalParticipantNames(outer)).toBe(names);
    expect(Object.isFrozen(names)).toBe(true);
  });

  it("keeps a list per context", () => {
    expect(getLocalParticipantNames(inner)).not.toBe(
      getLocalParticipantNames(outer),
    );
  });
});
