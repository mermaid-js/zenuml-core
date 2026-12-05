const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const { serve } = require("./browser-server.cjs");
const { file, url, save } = require("./entries.cjs");
const { pathToFileURL } = require("node:url");
const { isDeepStrictEqual } = require("node:util");
require("./no-dom.cjs");

const extras = {
  bareElse: "A B\nif(x){A->B:m\n}\nelse",
  bareFinally: "A B\ntry {A->B:m\n} catch(e) { B->A:n\n} finally",
  emptyFragments: "if(x) {}\nopt {}\npar {}\ntry {} catch(e) {}",
  emptyRefs: "ref(example)\nnew A(){ref(example)\n}\nref(example,A)",
  nestedSections:
    "A B C D\nA->B.m(){if (ready) { C->D.other() } else { D->C.other() }}",
  assignmentRtl: "A B C\nA->C.first(){ a = A.open() { new B() } }",
  nestedCreation: "A\nA.outer(){A.inner(){b=new B(){ b->A: hi\n}}}",
  dividerComment: "A\n// c\n== div ==",
};
const serializedGeometry = (result) => JSON.stringify(result?.geometry);
const themes = ["theme-default", "theme-dark", "theme-clean-light"];

async function capture(browser, port, arm, cases) {
  const page = await browser.newPage();
  try {
    await page.goto("http://127.0.0.1:" + port);
    return await page.evaluate(
      async ({ bundle, cases, themes }) => {
        const {
          renderToSvg,
          ensureDiagramFontsLoaded,
          ensureDiagramIconsLoaded,
        } = await import(bundle);
        await ensureDiagramFontsLoaded();
        const results = {};
        for (const [name, code] of Object.entries(cases)) {
          await ensureDiagramIconsLoaded(code);
          for (const theme of themes) {
            try {
              results[name + "/" + theme] = renderToSvg(code, { theme });
            } catch (e) {
              results[name + "/" + theme] = { error: String(e) };
            }
          }
        }
        return results;
      },
      { bundle: url(arm, "main"), cases, themes },
    );
  } finally {
    await page.close();
  }
}

async function captureNoDom() {
  const cases = {
    empty: "",
    ordinary: "A\nB\n// note\nA->B: hi",
    creation: "A\nAPI\nA->API.load() {\n  new DB()\n}",
    recovered: extras.bareFinally,
  };
  const differences = [];
  const exports = {};
  for (const format of ["main", "legacy"]) {
    const armApi = async (arm) =>
      format === "main"
        ? import(pathToFileURL(file(arm, format)))
        : require(file(arm, format));
    const baseline = await armApi("baseline");
    const candidate = await armApi("candidate");
    for (const [name, code] of Object.entries(cases)) {
      const a = baseline.renderToSvg(code);
      const b = candidate.renderToSvg(code);
      if (!isDeepStrictEqual(a, b) || serializedGeometry(a) !== serializedGeometry(b))
        differences.push({ format, name, baseline: a, candidate: b });
      if (name === "creation") {
        exports[format] = {
          keys: Object.keys(a),
          participants: a.geometry.participants.map(({ name, showBottom }) => ({
            name,
            showBottom,
          })),
          lifelines: a.geometry.lifelines.map(({ dashed }) => ({ dashed })),
          messages: a.geometry.messages.map(({ isSelf }) => ({ isSelf })),
          creations: a.geometry.creations.map(({ message }) => message.isSelf),
        };
      }
    }
  }
  return {
    cases: Object.keys(cases),
    formats: ["main", "legacy"],
    exports,
    differences,
  };
}

(async () => {
  const cases = { ...(await import("./svg-cases.mjs")).CASES, ...extras };
  assert.equal(Object.keys(cases).length, 159);
  const browser = await chromium.launch();
  const server = await serve();
  try {
    const baseline = await capture(browser, server.port, "baseline", cases);
    const candidate = await capture(browser, server.port, "candidate", cases);
    const differences = [];
    const output = {};
    for (const [key, value] of Object.entries(baseline)) {
      const other = candidate[key];
      const geometryOrder = serializedGeometry(value) !== serializedGeometry(other);
      if (!isDeepStrictEqual(value, other) || geometryOrder) {
        differences.push({
          key,
          geometryOrder,
          fields: [
            ...new Set([...Object.keys(value), ...Object.keys(other ?? {})]),
          ].filter(
            (name) =>
              !isDeepStrictEqual(
                Object.hasOwn(value, name) ? [value[name]] : [],
                other && Object.hasOwn(other, name) ? [other[name]] : [],
              ),
          ),
          baseline: value.geometry,
          candidate: other?.geometry,
        });
      }
      if (value.svg === undefined) output[key] = value;
      else
        output[key] = {
          width: value.width,
          height: value.height,
          bytes: Buffer.byteLength(value.svg),
          sha256: createHash("sha256").update(value.svg).digest("hex"),
        };
    }
    const noDom = await captureNoDom();
    save("svg", {
      cases: Object.keys(cases).length,
      themes,
      output,
      differences,
      noDom,
    });
    assert.equal(
      noDom.differences.length,
      0,
      "Published no-DOM SVG result differs",
    );
    assert.equal(differences.length, 0, "Published native SVG differs");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
