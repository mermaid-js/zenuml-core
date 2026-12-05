const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { availableParallelism, loadavg } = require("node:os");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { serve } = require("./browser-server.cjs");
const { file, save, url } = require("./entries.cjs");
require("./no-dom.cjs");

const arms = ["baseline", "candidate"];
const pairs = Number(process.env.ORACLE_RENDER_PAIRS ?? 30);
const kinds = ["valid", "recovered"];

function diagram(seed, recovered) {
  const steps = Array.from(
    { length: 8 },
    (_, i) => `Web->API.fetch${i}() {
  API->DB.read(${i})
  if(ready) {
    API->Store.cache${i}()
  } else {
    Store->API: waiting
  }
  return response${i}
}`,
  );
  return [`title Request ${seed}`, "Web", "API", "DB", "Store", ...steps]
    .join("\n")
    .slice(0, recovered ? -1 : undefined);
}

function native(render, code) {
  const start = performance.now();
  const { svg, width, height } = render(code);
  const ms = performance.now() - start;
  assert(
    width > 0 && height > 0 && svg.includes('class="message"'),
    "Native render produced no diagram",
  );
  return {
    ms,
    output: [width, height, createHash("sha256").update(svg).digest("hex")],
  };
}

const main = async (arm) => import(pathToFileURL(file(arm, "main")));

async function open(browser, port, arm) {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 800 },
    reducedMotion: "reduce",
  });
  await page.goto("http://127.0.0.1:" + port);
  await page.evaluate(
    async (bundle) => {
      const { default: ZenUml } = await import(bundle);
      const root = document.body.appendChild(document.createElement("main"));
      window.bench = { root, renderer: new ZenUml(root) };
    },
    url(arm, "main"),
  );
  return page;
}

async function dom(page, code, timeout = 15_000) {
  const result = await page.evaluate(
    async ({ code, timeout }) => {
      const { renderer, root } = window.bench;
      const start = performance.now();
      let timer;
      try {
        await Promise.race([
          renderer.render(code, { enableWritingAnimation: false }),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("DOM render did not commit")),
              timeout,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
      const diagram = root.querySelector(".sequence-diagram");
      if (!diagram) throw new Error("DOM render produced no diagram");
      const { width, height } = diagram.getBoundingClientRect();
      if (!(width > 0 && height > 0))
        throw new Error("DOM render produced an empty box");
      const messages = [...diagram.querySelectorAll(".message")].map(
        (node) => node.textContent,
      );
      return {
        ms: performance.now() - start,
        output: [width, height, messages],
      };
    },
    { code, timeout },
  );
  assert(result.output[2].length > 0, "DOM render produced no messages");
  return result;
}

const p95 = (values) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
const order = (i) => (i % 2 ? [...arms].reverse() : arms);

async function measure() {
  assert(
    pairs >= 20 && Number.isInteger(pairs),
    "Use at least twenty paired samples",
  );
  const loadBefore = loadavg();
  const samples = [];
  const timing = [];
  const failures = [];
  const validate = {};
  const apis = {};
  for (const arm of arms) {
    const parser = await import(pathToFileURL(file(arm, "parser")));
    apis[arm] = await main(arm);
    validate[arm] = Object.fromEntries(
      kinds.map((kind) => [
        kind,
        parser.validate(diagram(0, kind === "recovered")),
      ]),
    );
    assert.equal(
      validate[arm].valid.pass,
      true,
      "The valid workload does not parse",
    );
    assert.equal(
      validate[arm].recovered.pass,
      false,
      "The recovered workload has no error",
    );
  }
  assert.deepEqual(validate.candidate, validate.baseline);
  const record = (surface, phase, kind, index, batch) => {
    if (
      JSON.stringify(batch.baseline.output) !==
      JSON.stringify(batch.candidate.output)
    )
      failures.push({
        surface,
        phase,
        kind,
        index,
        baseline: batch.baseline.output,
        candidate: batch.candidate.output,
      });
    samples.push({
      surface,
      phase,
      kind,
      index,
      baseline: batch.baseline.ms,
      candidate: batch.candidate.ms,
    });
  };

  for (const kind of kinds) {
    const recovered = kind === "recovered";
    for (let i = 0; i < pairs; i++) {
      const batch = {};
      for (const arm of order(i)) {
        batch[arm] = JSON.parse(
          execFileSync(
            process.execPath,
            [__filename, "--native-cold", arm, kind, String(i)],
            { encoding: "utf8" },
          ),
        );
      }
      record("native-svg", "cold", kind, i, batch);
    }
    for (let i = 0; i < 12; i++) {
      for (const arm of order(i))
        native(apis[arm].renderToSvg, diagram(-i, recovered));
    }
    for (let i = 0; i < pairs; i++) {
      const batch = {};
      for (const arm of order(i))
        batch[arm] = native(apis[arm].renderToSvg, diagram(i, recovered));
      record("native-svg", "warm", kind, i, batch);
    }
  }

  const server = await serve();
  let browser;
  try {
    browser = await chromium.launch();
    for (const kind of kinds) {
      const recovered = kind === "recovered";
      for (let i = 0; i < pairs; i++) {
        const batch = {};
        for (const arm of order(i)) {
          const page = await open(browser, server.port, arm);
          try {
            batch[arm] = await dom(page, diagram(i, recovered));
          } finally {
            await page.close();
          }
        }
        record("browser-dom", "cold", kind, i, batch);
      }
      const pages = {};
      try {
        for (const arm of arms)
          pages[arm] = await open(browser, server.port, arm);
        for (let i = 0; i < 5; i++) {
          for (const arm of order(i))
            await dom(pages[arm], diagram(-i, recovered));
        }
        for (let i = 0; i < pairs; i++) {
          const batch = {};
          for (const arm of order(i))
            batch[arm] = await dom(pages[arm], diagram(i, recovered));
          record("browser-dom", "warm", kind, i, batch);
        }
      } finally {
        for (const page of Object.values(pages)) await page.close();
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }

  for (const surface of ["native-svg", "browser-dom"]) {
    for (const phase of ["cold", "warm"]) {
      for (const kind of kinds) {
        const rows = samples.filter(
          (r) => r.surface === surface && r.phase === phase && r.kind === kind,
        );
        const baselineP95 = p95(rows.map((r) => r.baseline));
        const candidateP95 = p95(rows.map((r) => r.candidate));
        const deltaPercent = (candidateP95 / baselineP95 - 1) * 100;
        timing.push({
          surface,
          phase,
          kind,
          baselineP95,
          candidateP95,
          deltaPercent,
        });
      }
    }
  }
  save("render-speed", {
    pairs,
    logicalCores: availableParallelism(),
    loadBefore,
    loadAfter: loadavg(),
    validate,
    timing,
    failures,
    samples,
  });
  console.table(timing);
  assert.equal(
    failures.length,
    0,
    "Published render results changed in timing workloads",
  );
  assert(
    timing.every((row) => row.deltaPercent <= 10),
    "Render p95 exceeded the 10% gate",
  );
}

(async () => {
  if (process.argv[2] === "--native-cold") {
    const [, , , arm, kind, seed] = process.argv;
    const api = await main(arm);
    console.log(
      JSON.stringify(
        native(api.renderToSvg, diagram(seed, kind === "recovered")),
      ),
    );
  } else {
    await measure();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
