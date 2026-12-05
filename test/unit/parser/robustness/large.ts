/**
 * A larger run of the robustness check than CI does:
 * `bun test/unit/parser/robustness/large.ts <documents per family>`.
 * Prints every document that passes a limit, and the slowest and largest one.
 */
import {
  brokenHeadDocuments,
  grammarDocuments,
  shortDocuments,
} from "./documents";
import { failuresUnderLimits } from "./harness";

const count = Number(process.argv[2] ?? 20000);
const seed = Number(process.argv[3] ?? 101);
const documents = [
  ...shortDocuments(seed, count),
  ...grammarDocuments(seed + 1, count),
  ...brokenHeadDocuments(seed + 2, Math.ceil(count / 5)),
];
const started = Date.now();
const { failures, results, peakRssMb } = await failuresUnderLimits(documents, {
  msPerDocument: 5000,
  maxRssMb: 512,
});
const slowest = results.reduce((a, b) => (b.ms > a.ms ? b : a));
const largest = results.reduce((a, b) =>
  b.heapGrowthKb > a.heapGrowthKb ? b : a,
);
console.log(
  JSON.stringify(
    {
      documents: documents.length,
      seed,
      failures,
      slowest: { ms: slowest.ms, document: documents[slowest.index] },
      largest: {
        heapGrowthKb: largest.heapGrowthKb,
        document: documents[largest.index],
      },
      peakRssMb,
      seconds: (Date.now() - started) / 1000,
    },
    null,
    2,
  ),
);
if (failures.length) process.exitCode = 1;
