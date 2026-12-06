/**
 * Seeded documents for the parser robustness check: short random strings, and
 * grammar-shaped documents with tokens dropped, repeated or swapped in, the way
 * a user leaves a diagram half-typed.
 */

/** A small deterministic generator (mulberry32), so a failure can be replayed. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Short documents are built from single characters and a few whole words.
const CHARACTERS = [..."<>{}()[].,:;=-@\"' \nABxmn1#"];
const WORDS = [
  "<<",
  ">>",
  "{",
  "new",
  "if",
  "else",
  "group",
  "return",
  "@Actor",
  "@return",
  "as",
];

const PIECES = [
  "<<",
  ">>",
  "<",
  ">",
  "{",
  "}",
  "(",
  ")",
  "[",
  "]",
  ".",
  ",",
  ":",
  ";",
  "=",
  "->",
  "-",
  "@",
  '"',
  "\n",
  "\r\n",
  " ",
  "A",
  "B",
  "x",
  "m",
  "n",
  "1",
  "new",
  "if",
  "else",
  "while",
  "try",
  "catch",
  "finally",
  "opt",
  "par",
  "ref",
  "return",
  "@Actor",
  "@return",
  "@Starter",
  "group",
  "title",
  "as",
  "in",
  "// c",
  "==",
  "#FFF",
  "<<S>>",
  ":rocket:",
];

const STATEMENTS = [
  "A B C",
  "@Actor A",
  "<<Service>> B as Bee #FFBC00",
  "group G { A B }",
  "@Starter(A)",
  "title Checkout",
  "A->B: hello",
  "A->B.call(x, y) {",
  "r = B.load(a.b(c)) {",
  "new C(1, 2)",
  "c = new C() {",
  "if(ok) {",
  "} else if(x > 1) {",
  "} else {",
  "while(items) {",
  "try {",
  "} catch(e) {",
  "} finally {",
  "opt(maybe) {",
  "par {",
  "ref(A, B)",
  "return done",
  "@return B->A: back",
  "// comment",
  "== divider ==",
  "}",
];

/** `count` documents of at most `maxLength` characters or words each. */
export function shortDocuments(seed: number, count: number, maxLength = 12) {
  const next = random(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)];
  return Array.from({ length: count }, () =>
    Array.from({ length: 1 + Math.floor(next() * maxLength) }, () =>
      next() < 0.8 ? pick(CHARACTERS) : pick(WORDS),
    ).join(""),
  );
}

/** `count` statement sequences, each edited by a few random token changes. */
export function grammarDocuments(seed: number, count: number) {
  const next = random(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)];
  return Array.from({ length: count }, () => {
    const lines = Array.from({ length: 1 + Math.floor(next() * 8) }, () =>
      pick(STATEMENTS),
    );
    const tokens = lines
      .join("\n")
      .split(/(?=[\s(){}.,:;=<>@"-])|(?<=[\s(){}.,:;=<>@"-])/);
    for (let edits = Math.floor(next() * 4); edits > 0; edits--) {
      const at = Math.floor(next() * tokens.length);
      const change = next();
      if (change < 0.4) tokens.splice(at, 1);
      else if (change < 0.7) tokens.splice(at, 0, pick(PIECES));
      else tokens.splice(at, 0, tokens[at] ?? "");
    }
    return tokens.join("");
  });
}

/**
 * A declaration head broken by an open stereotype and then a block: the shape
 * of the documents that once kept the parser reporting the end of input forever.
 */
export function brokenHeadDocuments(seed: number, count: number) {
  const next = random(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)];
  const tails = shortDocuments(seed + 1, count, 6);
  return tails.map(
    (tail) =>
      `${pick(["", "A", "= ", "}->", "#", ".(>\n"])}${pick(["<<", "<< ", "<<."])}${pick(["", "A", "x", "m", "if1)"])}{${tail}`,
  );
}
