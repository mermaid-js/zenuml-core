// Render seeded generated documents through the published main ESM on the
// baseline and the candidate, and compare the SVG and serialized geometry.
// ORACLE_SVG_GENERATED sets the number of documents (default 1,000).
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { serve } = require("./browser-server.cjs");
const { url, save } = require("./entries.cjs");

async function capture(browser, port, arm, documents) {
  const page = await browser.newPage();
  try {
    await page.goto("http://127.0.0.1:" + port);
    return await page.evaluate(
      async ({ bundle, documents }) => {
        const api = await import(bundle);
        await api.ensureDiagramFontsLoaded();
        // FNV-1a keeps the transfer small; any differing document is reported.
        const hash = (text) => {
          let h = 0x811c9dc5;
          for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
          return (h >>> 0).toString(16);
        };
        const out = [];
        for (const code of documents) {
          try {
            await api.ensureDiagramIconsLoaded(code);
            const r = api.renderToSvg(code, { theme: "theme-default" });
            out.push([hash(r.svg), hash(JSON.stringify(r.geometry)), r.width, r.height].join("|"));
          } catch (e) {
            out.push("error " + e);
          }
        }
        return out;
      },
      { bundle: url(arm, "main"), documents },
    );
  } finally {
    await page.close();
  }
}

(async () => {
  const { generatedDocuments } = await import("./generated-documents.mjs");
  const count = Number(process.env.ORACLE_SVG_GENERATED || 1000);
  const documents = generatedDocuments(753, count);
  const browser = await chromium.launch();
  const server = await serve();
  try {
    const started = Date.now();
    const baseline = await capture(browser, server.port, "baseline", documents);
    const candidate = await capture(browser, server.port, "candidate", documents);
    const differences = documents
      .map((code, i) => ({ code, baseline: baseline[i], candidate: candidate[i] }))
      .filter((d) => d.baseline !== d.candidate);
    save("svg-generated", {
      seed: 753,
      documents: count,
      errors: baseline.filter((r) => r.startsWith("error")).length,
      seconds: (Date.now() - started) / 1000,
      differences,
    });
    console.log(`${count} generated documents; ${differences.length} differences`);
    assert.equal(differences.length, 0, "Generated document SVG differs");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
