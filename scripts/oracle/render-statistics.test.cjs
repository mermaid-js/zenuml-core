const assert = require("node:assert/strict");
const test = require("node:test");
const { summarize } = require("./render-statistics.cjs");

const samples = (f) =>
  Array.from({ length: 60 }, (_, i) => ({
    baseline: { ms: i + 10 },
    candidate: { ms: f(i + 10, i) },
  }));

test("keeps paired identity across widely differing input costs", () => {
  const result = summarize(
    samples((x) => x),
    "ms",
  );
  assert.deepEqual(result.ci95, [0, 0]);
  assert.equal(result.fail, false);
});

test("a consistent regression fails while isolated wall stalls only affect p95", () => {
  const slow = summarize(
    samples((x) => 1.12 * x),
    "ms",
  );
  assert(slow.ci95[0] > 10);
  assert.equal(slow.fail, true);
  const tail = summarize(
    samples((x, i) => (i > 54 ? 10 * x : x)),
    "ms",
  );
  assert(tail.candidateP95 > tail.baselineP95);
  assert.equal(tail.pairedMedianPercent, 0);
  assert.equal(tail.fail, false);
});
