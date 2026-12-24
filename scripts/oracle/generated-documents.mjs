// Seeded ZenUML documents for comparing renders beyond the fixed cases: heads,
// messages, fragments and comments in every position (above dividers, returns
// and fragments too), and some cut off or edited the way a user leaves them.

export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generatedDocuments(seed, count) {
  const next = random(seed);
  const n = (k) => Math.floor(next() * k);
  const pick = (xs) => xs[n(xs.length)];
  const names = ["A", "B", "C", "Svc", '"Long Name"', "1d", "DB"];
  const name = () => pick(names);
  const comment = () =>
    next() < 0.3 ? pick(["// note", "// **bold** note", "// line one\n// line two", "// [red] styled"]) + "\n" : "";
  const params = () => pick(["", "x", "x, y", "id=1, name=\"n\"", "String s", "a.b(c)"]);
  const head = () =>
    Array.from({ length: n(4) }, () =>
      comment() +
      pick([
        name(),
        `@Actor ${name()}`,
        `@Database ${name()}`,
        `<<Service>> ${name()}`,
        `${name()} as Label`,
        `${name()} #FFBC00`,
        `group G { ${name()} ${name()} }`,
        `@Starter(${name()})`,
      ]),
    ).join("\n") + (next() < 0.2 ? "\ntitle Generated" : "");
  const statement = (depth) => {
    const block = () => (depth > 2 ? "" : statements(depth + 1));
    return (
      comment() +
      pick([
        () => `${name()}->${name()}: message ${n(9)}`,
        () => `${name()}.call${n(9)}(${params()})`,
        () => `${name()}->${name()}.call(${params()}) {\n${block()}\n}`,
        () => `r = ${name()}.load(${params()}) {\n${block()}\n}`,
        () => `new ${name()}(${params()})`,
        () => `c = new ${name()}() {\n${block()}\n}`,
        () => `return ${pick(["done", "", "r"])}`,
        () => `@return ${name()}->${name()}: back`,
        () => `== divider ${n(9)} ==`,
        () => `if(ok) {\n${block()}\n}${pick(["", ` else {\n${block()}\n}`, ` else if(x > 1) {\n${block()}\n}`])}`,
        () => `${pick(["loop", "while", "forEach"])}(items) {\n${block()}\n}`,
        () => `${pick(["opt", "par", "critical(lock)", "section(s)"])} {\n${block()}\n}`,
        () => `try {\n${block()}\n} catch(e) {\n${block()}\n}${pick(["", ` finally {\n${block()}\n}`])}`,
        () => `ref(${name()}, ${name()})`,
        () => `${name()}->${name()}: ${pick([":rocket:", "[x]"])} icon`,
      ])()
    );
  };
  const statements = (depth) =>
    Array.from({ length: 1 + n(4) }, () => statement(depth)).join("\n");
  return Array.from({ length: count }, () => {
    let code = [head(), statements(0)].filter(Boolean).join("\n");
    const edit = next();
    if (edit < 0.15) code = code.slice(0, n(code.length + 1)); // cut off while typing
    else if (edit < 0.25) {
      const at = n(code.length);
      code = code.slice(0, at) + code.slice(at + 1 + n(3)); // a few characters deleted
    }
    return code;
  });
}
