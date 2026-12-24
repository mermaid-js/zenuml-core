const quantile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];
const ordered = (xs) => [...xs].sort((a, b) => a - b);
function median(sorted) {
  const middle = sorted.length >>> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Keep paired orderings balanced and keep measurements from each reused
// native warm process together, since its JIT tier is shared by its samples.
function interval(differences, groupSize) {
  let seed = 520330672;
  const blocks = differences.length / groupSize;
  const draws = [];
  for (let i = 0; i < 5000; i++) {
    const resample = [];
    for (let j = 0; j < blocks; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const start = groupSize * Math.floor((seed / 2 ** 32) * blocks);
      resample.push(...differences.slice(start, start + groupSize));
    }
    draws.push(median(ordered(resample)));
  }
  draws.sort((a, b) => a - b);
  return [quantile(draws, 0.025), quantile(draws, 0.975)];
}

const threshold = 10;
const summarize = (rows, key, groupSize = 2) => {
  const baseline = rows.map((r) => r.baseline[key]);
  const candidate = rows.map((r) => r.candidate[key]);
  const deltas = rows.map((r, i) => 100 * (candidate[i] / baseline[i] - 1));
  const base = ordered(baseline);
  const current = ordered(candidate);
  const ci95 = interval(deltas, groupSize);
  return {
    baselineMedian: median(base),
    candidateMedian: median(current),
    baselineP95: quantile(base, 0.95),
    candidateP95: quantile(current, 0.95),
    pairedMedianMs: median(ordered(baseline.map((n, i) => candidate[i] - n))),
    pairedMedianPercent: median(ordered(deltas)),
    ci95,
    fail: ci95[0] > threshold,
  };
};

const gate =
  "FAIL if either wall or CPU paired median's grouped bootstrap 95% interval is wholly above +10%; p95 is descriptive.";
module.exports = { gate, summarize };
