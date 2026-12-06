const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { serve } = require("./browser-server.cjs");
const { url, save } = require("./entries.cjs");

async function capture(browser, port, arm, cases) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 },
  });
  try {
    await page.goto("http://127.0.0.1:" + port);
    return await page.evaluate(
      async ({ bundle, cases }) => {
        const { default: ZenUml, ensureDiagramFontsLoaded } = await import(
          bundle
        );
        await ensureDiagramFontsLoaded();
        const result = [];
        for (const { id, naked, steps } of cases) {
          document.body.replaceChildren();
          const host = document.body.appendChild(document.createElement("div"));
          const diagram = new ZenUml(host, !!naked);
          for (const { code, config } of steps)
            await diagram.render(code, config);
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          // React generates instance IDs. Keep emitted attribute, class and child ordering.
          const html = host.innerHTML.replace(
            /(_r_|«r)[0-9a-z]+»?/g,
            "REACT_ID",
          );
          result.push({ id, html });
        }
        return result;
      },
      { bundle: url(arm, "main"), cases },
    );
  } finally {
    await page.close();
  }
}

(async () => {
  const { CASES } = await import("./svg-cases.mjs");
  const creation = "A\nB\nA->B.first()\nb = new B()\nA->B.last()";
  const cases = process.env.ORACLE_DOM_CASES
    ? JSON.parse(readFileSync(process.env.ORACLE_DOM_CASES, "utf8"))
    : [
        ...Object.entries(CASES).map(([id, code]) => ({
          id,
          steps: [{ code }],
        })),
        { id: "creation-at-rest", steps: [{ code: creation }] },
        {
          id: "static-creation-at-rest",
          steps: [{ code: creation, config: { mode: "static" } }],
        },
      ];
  const browser = await chromium.launch();
  const server = await serve();
  try {
    const before = await capture(browser, server.port, "baseline", cases);
    const after = await capture(browser, server.port, "candidate", cases);
    const differences = before.flatMap(({ id, html }, i) =>
      html === after[i].html
        ? []
        : [{ id, baseline: html, candidate: after[i].html }],
    );
    save("dom-serialization", { cases: cases.length, differences });
    assert.equal(differences.length, 0, "Serialized published HTML changed");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
