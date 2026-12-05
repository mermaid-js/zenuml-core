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

test("recovers an unclosed argument list without a repeated full-context walk", () => {
  const code = "A->B.m(" + "x,".repeat(200) + "x";
  const start = performance.now();
  const result = parse(code);
  const elapsed = performance.now() - start;

  expect(result.errorDetails).toEqual([
    { line: 1, column: 7, msg: "missing ')' for the '(' of this call" },
  ]);
  expect(elapsed).toBeLessThan(600);
});

test("a stray closing brace does not force full prediction for each preceding statement", () => {
  const lines = Array.from(
    { length: 250 },
    (_, i) =>
      `P${i % 50}->P${(i + 1) % 50}.m${i}(a, b) {\n  P${(i + 1) % 50}->P${i % 50}: r${i}\n}`,
  );
  const start = performance.now();
  const result = parse(lines.join("\n") + "\n}");
  const elapsed = performance.now() - start;

  expect(result.errorDetails).toEqual([
    { line: 751, column: 0, msg: "mismatched input '}' expecting <EOF>" },
  ]);
  expect(result.rootContext.block()?.stat()).toHaveLength(250);
  expect(elapsed).toBeLessThan(600);
});
