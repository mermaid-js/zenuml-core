import { describe, expect, it } from "vitest";
import { uniformBelow, type FillRandom } from "./uniform";

/** Hands out the given words one per draw, and counts the draws. */
const stub = (...words: number[]) => {
  let i = 0;
  const fill: FillRandom = (a) => {
    if (i >= words.length) throw new Error("stub ran out of words");
    a[0] = words[i++];
    return a;
  };
  return { fill, draws: () => i };
};

describe("uniformBelow", () => {
  it("keeps only the low bits that can hold n - 1", () => {
    // n = 3: mask 0b11, so the high bits of the word do not matter.
    expect(uniformBelow(3, stub(0xfffffffc).fill)).toBe(0);
    expect(uniformBelow(3, stub(0x80000001).fill)).toBe(1);
    expect(uniformBelow(3, stub(2).fill)).toBe(2);
  });

  it("rejects values of n or more and draws again", () => {
    // 3 and 7 both mask to 3, which is not below 3; 2 is accepted.
    const s = stub(3, 7, 2);
    expect(uniformBelow(3, s.fill)).toBe(2);
    expect(s.draws()).toBe(3);
  });

  it("maps every masked value below n to itself, so each result is equally likely", () => {
    for (const n of [1, 2, 3, 5, 6, 7, 8, 9, 100]) {
      let mask = 1;
      while (mask < n) mask *= 2;
      const hits = new Map<number, number>();
      for (let v = 0; v < mask; v++) {
        const s = stub(v, 0);
        const r = uniformBelow(n, s.fill);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThan(n);
        if (v < n) {
          expect(r).toBe(v);
          expect(s.draws()).toBe(1);
          hits.set(r, (hits.get(r) ?? 0) + 1);
        } else {
          expect(s.draws()).toBe(2); // rejected, then 0 accepted
        }
      }
      expect([...hits.values()].every((c) => c === 1)).toBe(true);
      expect(hits.size).toBe(n);
    }
  });

  it("returns 0 for n = 1 without looking at the bits", () => {
    expect(uniformBelow(1, stub(0xffffffff).fill)).toBe(0);
  });

  it("refuses an n it cannot draw from", () => {
    for (const n of [0, -1, 1.5, Number.NaN, 2 ** 31 + 1])
      expect(() => uniformBelow(n)).toThrow(RangeError);
  });

  it("stays in range with the default crypto source", () => {
    for (let i = 0; i < 1000; i++) {
      const r = uniformBelow(3);
      expect(r === 0 || r === 1 || r === 2).toBe(true);
    }
  });
});
