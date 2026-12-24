import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { file, save } from "./entries.cjs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const root = new URL(".", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("corpus-with-id.json", root)));
const fragments = ["if(a ==", "try", "else", "ref(", "opt(x)", "while(item in", "critical([lock", "return B->A: note", "@return"];
const calls = ["A->B.go(", "ret = A.copy(x,", "B.next().", "A.[", 'A.work("雪",', "A.in(", "P.read(in)", "Z.p: text"];
for (const [i, f] of fragments.entries()) for (const [j, c] of calls.entries()) {
  for (const [suffix, sep] of [["lf", "\n"], ["crlf", "\r\n"]]) {
    const code = ["A", "B", "A.outer() {", f, c, "}", "B->A: after"].join(sep);
    cases.push({id:`mixed-recovery-${i}-${j}-${suffix}`, code});
  }
}
assert.equal(cases.length, 372);
const shape = node => node?.symbol
  ? [node.symbol.type, node.getText(), node.symbol.start, node.symbol.stop]
  : node && [node.ruleIndex, node.start?.start, node.stop?.stop, (node.children ?? []).map(shape)];
const result = {};
for (const arm of ["baseline", "candidate"]) {
  const esm = await import(pathToFileURL(file(arm, "parser")));
  const cjs = createRequire(import.meta.url)(file(arm, "parserCjs"));
  for (const api of [esm, cjs]) assert.deepEqual(Object.keys(api).sort(), ["parse", "validate"]);
  const capture = api => cases.map(({ id, code }) => {
    const parsed = api.parse(code);
    return { id, pass: parsed.pass, errors: parsed.errorDetails, tree: shape(parsed.rootContext), validation: api.validate(code) };
  });
  result[arm] = { esm: capture(esm), cjs: capture(cjs) };
}
const diff = [];
for (const [label, before, after] of [
  ["ESM", result.baseline.esm, result.candidate.esm],
  ["CJS", result.baseline.cjs, result.candidate.cjs],
  ["baseline ESM/CJS", result.baseline.esm, result.baseline.cjs],
  ["candidate ESM/CJS", result.candidate.esm, result.candidate.cjs],
]) for (const [i, row] of before.entries()) {
  const next = after[i];
  const fields = ["pass", "errors", "tree", "validation"].filter(key => JSON.stringify(row[key]) !== JSON.stringify(next[key]));
  if (fields.length) diff.push({ label, id: row.id, fields, before: row, after: next });
}
save("parser", { cases: cases.length, differences: diff });
assert.equal(diff.length, 0, "Published parser differs");
