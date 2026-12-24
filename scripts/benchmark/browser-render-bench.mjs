#!/usr/bin/env node
// Rendering benchmark in a real browser, against a built library.
// NOT part of CI. Build first, then run:
//
//   bun run build:lib
//   node scripts/benchmark/browser-render-bench.mjs --dist dist
//
// It loads dist/zenuml.js (the UMD bundle, production React) into Chromium
// and measures, per document:
//   cold     new ZenUml(el) + await render(code) as the first render of a new
//            page: what a page load pays (font load and cold code included)
//   mount    the same on a page that has rendered before
//   update   await render(code') on a mounted diagram, as the library itself
//            times it (the debounce before the render is not counted)
//   svg      renderToSvg(code)
// Each cold, mount and update sample ends with a forced layout, so style and
// layout of the new DOM are inside the number.
//
// Every document's DOM and SVG output is also hashed. Run it on two builds
// with --json and compare with --compare to prove the output is unchanged:
//
//   node scripts/benchmark/browser-render-bench.mjs --dist /tmp/base --json base.json
//   node scripts/benchmark/browser-render-bench.mjs --dist dist --json new.json --compare base.json
//
// Options:
//   --dist <dir>       directory holding zenuml.js (default dist)
//   --iterations <n>   timed samples per document and metric (default 15)
//   --json <file>      write samples, medians and output hashes
//   --compare <file>   compare against an earlier --json: speed-up and hashes;
//                      exits 1 when any output hash differs
//   --dump <dir>       write each document's DOM and SVG output there

import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { CASES } from "../../e2e/data/compare-cases.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function parseArgs(argv) {
  const a = { dist: "dist", iterations: 15, json: null, compare: null, dump: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === "--dist") a.dist = v();
    else if (k === "--iterations") a.iterations = Number(v());
    else if (k === "--json") a.json = v();
    else if (k === "--compare") a.compare = v();
    else if (k === "--dump") a.dump = v();
    else throw new Error(`unknown option ${k}`);
  }
  return a;
}

/** The large document of render-benchmark.spec.tsx: 8 participants, 20 nested calls. */
function genCode(seed) {
  const lines = [
    `title Benchmark run ${seed}`,
    "@Actor Customer",
    "@Boundary WebApp",
    "@EC2 OrderService",
    "@Database OrderDb",
    "participant PaymentService",
    "participant InventoryService",
    "participant ShippingService",
    "participant NotificationService",
  ];
  for (let i = 0; i < 10; i++) {
    lines.push(`// browse round ${i} (${seed})
Customer->WebApp.browseProducts${i}_${seed}() {
  WebApp->OrderService.search("query ${i}") {
    OrderService->OrderDb.query("products ${i}")
    OrderDb->OrderService: rows ${i}
    if (cached${i}) {
      OrderService->OrderService.readCache()
    } else {
      OrderService->OrderDb.refreshCache${i}()
      while (stale) {
        OrderService->OrderDb.retry${i}()
        OrderDb->OrderService: page
      }
    }
    return results${i}
  }
}`);
    lines.push(`Customer->WebApp.checkout${i}_${seed}() {
  WebApp->OrderService.placeOrder(order${i}) {
    par {
      OrderService->InventoryService.reserve${i}()
      OrderService->PaymentService.charge${i}() {
        try {
          PaymentService->PaymentService.validateCard()
          return receipt${i}
        } catch {
          return declined${i}
        }
      }
    }
    opt {
      OrderService->ShippingService.schedule${i}()
      ShippingService->NotificationService: notify shipment ${i}
    }
  }
  WebApp->Customer: confirmation ${i}
}`);
  }
  return lines.join("\n");
}

const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2", ".html": "text/html" };
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head>
<body><div id="mount"></div><script src="/zenuml.js"></script></body></html>`;

function serve(dist) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/") {
      res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
      return;
    }
    try {
      const body = readFileSync(join(dist, path));
      res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/**
 * Runs in the page: mounts `codes` one after the other, each on a new
 * instance, and returns the time of each mount.
 */
async function mountInPage({ codes }) {
  const ZenUml = window.zenuml.default || window.zenuml;
  const mount = document.getElementById("mount");
  const times = [];
  for (const code of codes) {
    const el = document.createElement("div");
    mount.replaceChildren(el);
    const t0 = performance.now();
    await new ZenUml(el).render(code, { theme: "theme-default" });
    el.getBoundingClientRect();
    times.push(performance.now() - t0);
  }
  return times;
}

/** Runs in the page: update and SVG samples for one document. */
async function updateInPage({ variants, iterations, warmup }) {
  const ZenUml = window.zenuml.default || window.zenuml;
  const renderToSvg = window.zenuml.renderToSvg;
  const config = { theme: "theme-default" };
  // A task that is not a timer. Without it every render() would be called
  // from the previous render's timer, and Chromium holds timers nested five
  // deep to 4 ms, which no caller typing in an editor ever pays.
  const nextTask = () =>
    new Promise((done) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => done();
      channel.port2.postMessage(0);
    });
  const el = document.createElement("div");
  document.getElementById("mount").replaceChildren(el);
  const z = new ZenUml(el);
  await z.render(variants[0], config);
  const r = { update: [], svg: [] };
  for (let i = 0; i < warmup + iterations; i++) {
    await nextTask();
    await z.render(variants[(i + 1) % variants.length], config);
    el.getBoundingClientRect();
    if (i >= warmup) r.update.push(z._lastRenderingCostMilliseconds);
  }
  for (let i = 0; i < warmup + iterations; i++) {
    const code = variants[i % variants.length];
    const t0 = performance.now();
    renderToSvg(code, config);
    const dt = performance.now() - t0;
    if (i >= warmup) r.svg.push(dt);
  }
  return r;
}

/** Runs in the page: the DOM and SVG output of every corpus document. */
async function outputsInPage({ corpus }) {
  const ZenUml = window.zenuml.default || window.zenuml;
  const mount = document.getElementById("mount");
  const config = { theme: "theme-default" };
  const outputs = {};
  for (const [name, code] of Object.entries(corpus)) {
    const el = document.createElement("div");
    mount.replaceChildren(el);
    await new ZenUml(el).render(code, config);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    outputs[name] = { dom: el.innerHTML, svg: window.zenuml.renderToSvg(code, config).svg };
  }
  return outputs;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dist = resolve(ROOT, args.dist);
  const warmup = 5;
  const n = warmup + args.iterations + 1;
  // Each sample renders a distinct text, so no string-level memo can skip work.
  const timed = {
    "large (8 participants, 20 nested calls)": Array.from({ length: n }, (_, i) => genCode(i)),
    "medium (nested-fragment)": Array.from({ length: n }, (_, i) => `${CASES["nested-fragment"] ?? CASES["simple-messages"]}\nA.tail${i}()`),
    "small (simple-messages)": Array.from({ length: n }, (_, i) => `${CASES["simple-messages"]}\nA->B: m${i}`),
  };

  const server = await serve(dist);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb"] });
  const results = {};
  let outputs;
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    // A new page per call: a ZenUml instance cannot be destroyed, so on a
    // reused page every earlier diagram would stay mounted and be measured too.
    const inFreshPage = async (fn, arg) => {
      const page = await context.newPage();
      page.on("pageerror", (e) => console.error("pageerror", e.message));
      try {
        await page.goto(url);
        await page.waitForFunction(() => !!window.zenuml);
        return await page.evaluate(fn, arg);
      } finally {
        await page.close();
      }
    };
    for (const [name, variants] of Object.entries(timed)) {
      const r = { cold: [], mount: [] };
      for (let i = 0; i < args.iterations; i++) {
        // cold: the first render a page ever makes (fonts, cold code).
        r.cold.push((await inFreshPage(mountInPage, { codes: [variants[i]] }))[0]);
      }
      // mount: a new diagram on a page that has rendered before.
      while (r.mount.length < args.iterations) {
        const codes = [0, 1, 2, 3, 4].map((k) => variants[(r.mount.length + k) % variants.length]);
        r.mount.push(...(await inFreshPage(mountInPage, { codes })).slice(2));
      }
      r.mount.length = args.iterations;
      Object.assign(r, await inFreshPage(updateInPage, { variants, iterations: args.iterations, warmup }));
      results[name] = r;
    }
    outputs = await inFreshPage(outputsInPage, { corpus: { ...CASES, "bench-large": genCode(0) } });
  } finally {
    await browser.close();
    server.close();
  }
  const out = { results, outputs };

  const report = { dist: args.dist, iterations: args.iterations, medians: {}, samples: out.results, hashes: {} };
  for (const [name, r] of Object.entries(out.results)) {
    report.medians[name] = { cold: median(r.cold), mount: median(r.mount), update: median(r.update), svg: median(r.svg) };
  }
  for (const [name, o] of Object.entries(out.outputs)) {
    report.hashes[name] = { dom: sha(o.dom), svg: sha(o.svg) };
    if (args.dump) {
      mkdirSync(resolve(args.dump), { recursive: true });
      writeFileSync(resolve(args.dump, `${name}.dom.html`), o.dom);
      writeFileSync(resolve(args.dump, `${name}.svg`), o.svg);
    }
  }
  if (args.json) writeFileSync(resolve(args.json), JSON.stringify(report, null, 2));

  const base = args.compare ? JSON.parse(readFileSync(resolve(args.compare), "utf8")) : null;
  const cell = (now, was) => (was == null ? `${now.toFixed(1)} ms` : `${was.toFixed(1)} -> ${now.toFixed(1)} ms (${(((now - was) / was) * 100).toFixed(0)}%)`);
  for (const [name, m] of Object.entries(report.medians)) {
    const b = base?.medians[name];
    console.log(`${name}\n  cold   ${cell(m.cold, b?.cold)}\n  mount  ${cell(m.mount, b?.mount)}\n  update ${cell(m.update, b?.update)}\n  svg    ${cell(m.svg, b?.svg)}`);
  }
  if (base) {
    const differing = [];
    for (const [name, h] of Object.entries(report.hashes)) {
      const b = base.hashes[name];
      if (!b) continue;
      if (b.dom !== h.dom) differing.push(`${name} (dom)`);
      if (b.svg !== h.svg) differing.push(`${name} (svg)`);
    }
    const total = Object.keys(report.hashes).length;
    if (differing.length) {
      console.log(`output differs in ${differing.length} of ${total * 2}: ${differing.join(", ")}`);
      process.exit(1);
    }
    console.log(`output identical: ${total} documents, DOM and SVG`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
