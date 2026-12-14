/**
 * Unbiased random integers for the trial's draws (ADR 0009). Reducing a
 * random word with `%` or with division and rounding favours some results;
 * rejection sampling does not.
 */

/** Fills the array with random 32-bit words; `crypto.getRandomValues` by default. */
export type FillRandom = (words: Uint32Array) => Uint32Array;

const cryptoFill: FillRandom = (words) => crypto.getRandomValues(words);

/**
 * A uniform integer in `[0, n)`. Each draw keeps the low bits of one random
 * word, enough bits to hold `n - 1`, and draws again while the value is `n`
 * or more. Fewer than half of the draws are rejected.
 */
export function uniformBelow(n: number, fill: FillRandom = cryptoFill): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 31)
    throw new RangeError(
      `uniformBelow: n must be an integer in [1, 2^31], got ${n}`,
    );
  let mask = n - 1;
  mask |= mask >>> 1;
  mask |= mask >>> 2;
  mask |= mask >>> 4;
  mask |= mask >>> 8;
  mask |= mask >>> 16;
  const word = new Uint32Array(1);
  for (;;) {
    const value = fill(word)[0] & mask;
    if (value < n) return value;
  }
}
