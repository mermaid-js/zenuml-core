const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const { serve } = require("./browser-server.cjs");
const { url, save } = require("./entries.cjs");

const extras = {
  bareElse: "A B\nif(x){A->B:m\n}\nelse",
  bareFinally: "A B\ntry {A->B:m\n} catch(e) { B->A:n\n} finally",
  emptyFragments: "if(x) {}\nopt {}\npar {}\ntry {} catch(e) {}",
  emptyRefs: "ref(example)\nnew A(){ref(example)\n}\nref(example,A)",
  nestedSections: "A B C D\nA->B.m(){if (ready) { C->D.other() } else { D->C.other() }}",
  assignmentRtl: "A B C\nA->C.first(){ a = A.open() { new B() } }",
  nestedCreation: "A\nA.outer(){A.inner(){b=new B(){ b->A: hi\n}}}",
};
const themes = ["theme-default", "theme-dark", "theme-clean-light"];

async function capture(browser, port, arm, cases) {
  const page = await browser.newPage();
  try {
    await page.goto("http://127.0.0.1:" + port);
    return await page.evaluate(async ({ bundle, cases, themes }) => {
      const { renderToSvg, ensureDiagramFontsLoaded, ensureDiagramIconsLoaded } = await import(bundle);
      await ensureDiagramFontsLoaded();
      const results = {};
      for (const [name, code] of Object.entries(cases)) {
        await ensureDiagramIconsLoaded(code);
        for (const theme of themes) {
          try {
            const { svg, width, height } = renderToSvg(code, { theme });
            results[name + "/" + theme] = { svg, width, height };
          } catch (e) {
            results[name + "/" + theme] = { error: String(e) };
          }
        }
      }
      return results;
    }, { bundle: url(arm, "main"), cases, themes });
  } finally { await page.close(); }
}

(async () => {
  const cases = { ...(await import("./svg-cases.mjs")).CASES, ...extras };
  assert.equal(Object.keys(cases).length, 158);
  const browser = await chromium.launch();
  const server = await serve();
  try {
    const baseline = await capture(browser, server.port, "baseline", cases);
    const candidate = await capture(browser, server.port, "candidate", cases);
    const differences = [];
    const output = {};
    for (const [key, value] of Object.entries(baseline)) {
      if (JSON.stringify(value) !== JSON.stringify(candidate[key])) {
        differences.push({ key, baseline: value, candidate: candidate[key] });
      }
      if (value.svg === undefined) output[key] = value;
      else output[key] = { width: value.width, height: value.height, bytes: Buffer.byteLength(value.svg),
        sha256: createHash("sha256").update(value.svg).digest("hex") };
    }
    save("svg", { cases: Object.keys(cases).length, themes, output, differences });
    assert.equal(differences.length, 0, "Published native SVG differs");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
