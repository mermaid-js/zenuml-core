import { expect, test } from "bun:test";
import { parse } from "@/parser/public";

test("a 200-argument call does not repeatedly predict across the whole argument list", () => {
  parse("A->B.m(x)");
  const code = "A->B.m(" + Array(200).fill("x").join(",") + ")";
  const start = performance.now();
  const result = parse(code);
  const elapsed = performance.now() - start;

  expect(result.errorDetails).toEqual([]);
  // Leave substantial CI headroom. The old full-context prediction took seconds.
  expect(elapsed).toBeLessThan(300);
});
