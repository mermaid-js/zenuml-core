/** The harness reports a child that fails, and only that. */
import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import { parseUnderLimits } from "./harness";

const child = join(__dirname, "faulty-child.ts");
const run = (documents: string[], limits = {}) =>
  parseUnderLimits(documents, { child, msPerDocument: 10_000, ...limits });

describe("parseUnderLimits", () => {
  it("reads results that arrive after the child exits", async () => {
    const { failure, results } = await run(["ok", "late output"]);
    expect(failure).toBeUndefined();
    expect(results.map((r) => r.index)).toEqual([0, 1]);
  }, 20_000);

  it("stops a child that does not return within the time limit", async () => {
    const { failure, results } = await run(["ok", "hang", "ok"], {
      msPerDocument: 500,
    });
    expect(failure).toEqual({
      index: 1,
      document: "hang",
      reason: "no result within 500 ms",
    });
    expect(results).toHaveLength(1);
  }, 20_000);

  it("stops a child that passes the memory limit", async () => {
    const { failure, peakRssMb } = await run(["ok", "allocate", "ok"], {
      maxRssMb: 300,
    });
    expect(failure).toMatchObject({ index: 1, document: "allocate" });
    expect(failure!.reason).toStartWith("memory above 300 MB");
    expect(peakRssMb).toBeGreaterThan(300);
  }, 20_000);

  it.each([
    ["crash", "child exited with 3"],
    ["killed", "child exited with SIGKILL"],
    ["stop early", "child exited with 0"],
  ])(
    "reports a child that ends without a result: %s",
    async (document, reason) => {
      const { failure, results } = await run(["ok", document, "ok"]);
      expect(failure).toEqual({ index: 1, document, reason });
      expect(results).toHaveLength(1);
    },
    20_000,
  );

  it("reports a child that crashes after its last result", async () => {
    const document = "crash after the result";
    const { failure } = await run(["ok", document]);
    expect(failure).toEqual({
      index: 1,
      document,
      reason: "child exited with 3",
    });
  }, 20_000);
});
