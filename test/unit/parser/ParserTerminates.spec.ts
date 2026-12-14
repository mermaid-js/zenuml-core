/**
 * The public parser returns for every document, with diagnostics for the
 * malformed ones. Each document runs in a child process under a time limit and
 * a memory limit, so a document that never returns fails the test instead of
 * hanging or exhausting the test runner.
 */
import { describe, expect, it } from "bun:test";
import {
  brokenHeadDocuments,
  grammarDocuments,
  shortDocuments,
} from "./robustness/documents";
import { parseUnderLimits } from "./robustness/harness";

const limits = { msPerDocument: 5000, maxRssMb: 512 };

// Found by random testing of short strings; each used to allocate until the
// process ran out of memory.
const TYPED_BY_ACCIDENT = [
  "<<.m{).n",
  "<< A{newnew",
  "}->-->g<<B{>>Aif",
  "B<< x{ x@Actor",
  "= <<x{ B\n A ] -->",
];

describe("the parser returns for malformed documents", () => {
  it("returns diagnostics for documents that a user can type by accident", async () => {
    const { results, failure } = await parseUnderLimits(
      TYPED_BY_ACCIDENT,
      limits,
    );
    expect(failure).toBeUndefined();
    expect(results.map((r) => r.errors > 0)).toEqual(
      TYPED_BY_ACCIDENT.map(() => true),
    );
  }, 60_000);

  it("returns for seeded short, grammar-shaped and broken-head documents", async () => {
    const documents = [
      ...shortDocuments(1, 1500),
      ...grammarDocuments(2, 1000),
      ...brokenHeadDocuments(3, 300),
    ];
    const { results, failure, peakRssMb } = await parseUnderLimits(
      documents,
      limits,
    );
    expect(failure).toBeUndefined();
    expect(results).toHaveLength(documents.length);
    const slowest = results.reduce((a, b) => (b.ms > a.ms ? b : a));
    const largest = results.reduce((a, b) =>
      b.heapGrowthKb > a.heapGrowthKb ? b : a,
    );
    console.log(
      `${documents.length} documents; slowest ${slowest.ms} ms ${JSON.stringify(documents[slowest.index])};` +
        ` largest heap growth ${largest.heapGrowthKb} KB ${JSON.stringify(documents[largest.index])}; peak RSS ${peakRssMb} MB`,
    );
  }, 120_000);
});
