const assert = require("node:assert/strict");
const { execFileSync, fork } = require("node:child_process");
const { createHash } = require("node:crypto");
const { availableParallelism, loadavg } = require("node:os");
const { pathToFileURL } = require("node:url");
const { serve } = require("./browser-server.cjs");
const { file, save, url } = require("./entries.cjs");
const { gate, summarize } = require("./render-statistics.cjs");
require("./no-dom.cjs");

const arms = ["baseline", "candidate"];
const kinds = ["valid", "recovered"];
const pairCounts = {
  cold: Number(process.env.ORACLE_RENDER_COLD_PAIRS ?? 60),
  warm: Number(process.env.ORACLE_RENDER_WARM_PAIRS ?? 300),
};
const nativeWarmGroup = 30;
const order = (i) => (i % 2 ? [...arms].reverse() : arms);
const main = (arm) => import(pathToFileURL(file(arm, "main")));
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
  const cpuStart = process.cpuUsage();
  const start = performance.now();
  const { svg, width, height } = render(code);
  const ms = performance.now() - start;
  const { user, system } = process.cpuUsage(cpuStart);
  assert(
    width > 0 && height > 0 && svg.includes('class="message"'),
    "Native render produced no diagram",
  );
  return {
    ms,
    cpuMs: (user + system) / 1000,
    output: [width, height, createHash("sha256").update(svg).digest("hex")],
  };
}

function nativeSession(arm) {
  // Isolate V8 feedback and GC between arms, including when both artifacts match.
  const child = fork(__filename, ["--native-warm", arm]);
  return {
    render(seed, kind) {
      return new Promise((resolve, reject) => {
        const exit = (code, signal) => {
          cleanup();
          reject(new Error(`Native timing child exited: ${code ?? signal}`));
        };
        const message = (value) => {
          cleanup();
          resolve(value);
        };
        const cleanup = () => {
          child.off("exit", exit);
          child.off("message", message);
        };
        child.once("exit", exit);
        child.once("message", message);
        child.send({ seed, kind }, (error) => {
          if (!error) return;
          cleanup();
          reject(error);
        });
      });
    },
    close() {
      if (child.connected) child.disconnect();
    },
  };
}

async function open(browser, port, arm) {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 800 },
    reducedMotion: "reduce",
  });
  try {
    await page.goto("http://127.0.0.1:" + port);
    await page.evaluate(
      async (bundle) => {
        const { default: ZenUml } = await import(bundle);
        const root = document.body.appendChild(document.createElement("main"));
        window.bench = { root, renderer: new ZenUml(root) };
      },
      url(arm, "main"),
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
    return { page, cdp };
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function taskTime(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const task = metrics.find(({ name }) => name === "TaskDuration");
  assert(task, "CDP reports no TaskDuration");
  return task.value * 1000;
}

async function dom({ page, cdp }, code, timeout = 15_000) {
  const cpuStart = await taskTime(cdp);
  const ms = await page.evaluate(
    async ({ code, timeout }) => {
      const { renderer } = window.bench;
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
        const { duration } = performance.measure("oracle-render", {
          start,
          end: performance.now(),
        });
        performance.clearMeasures("oracle-render");
        return duration;
      } finally {
        clearTimeout(timer);
      }
    },
    { code, timeout },
  );
  const cpuMs = (await taskTime(cdp)) - cpuStart;
  const output = await page.evaluate(() => {
    const diagram = window.bench.root.querySelector(".sequence-diagram");
    if (!diagram) throw new Error("DOM render produced no diagram");
    const { width, height } = diagram.getBoundingClientRect();
    if (!(width > 0 && height > 0))
      throw new Error("DOM render produced an empty box");
    return [
      width,
      height,
      [...diagram.querySelectorAll(".message")].map((node) => node.textContent),
    ];
  });
  assert(output[2].length > 0, "DOM render produced no messages");
  return { ms, cpuMs, output };
}

async function measure() {
  for (const [phase, min] of [
    ["cold", 60],
    ["warm", 300],
  ]) {
    const n = pairCounts[phase];
    assert(
      Number.isSafeInteger(n) && n >= min && n % 2 === 0,
      `Use at least ${min} ${phase} pairs and complete ABBA blocks`,
    );
  }
  assert(
    pairCounts.warm % nativeWarmGroup === 0,
    "Warm pairs must fill groups of 30 for independent native processes",
  );
  const loadBefore = loadavg();
  const samples = [];
  const timing = [];
  const failures = [];
  const validate = {};
  for (const arm of arms) {
    const parser = await import(pathToFileURL(file(arm, "parser")));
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

  async function paired(surface, phase, kind, render, setupGroup) {
    const rows = [];
    const groupSize = setupGroup ? nativeWarmGroup : 2;
    for (let index = 0; index < pairCounts[phase]; index++) {
      const bootstrapGroup = Math.floor(index / groupSize);
      if (setupGroup && index % groupSize === 0)
        await setupGroup(bootstrapGroup);
      const row = {
        surface,
        phase,
        kind,
        index,
        bootstrapGroup,
        order: order(index),
      };
      const batch = {};
      for (const arm of row.order) {
        batch[arm] = await render(arm, index);
        const { ms, cpuMs } = batch[arm];
        assert(
          [ms, cpuMs].every((v) => Number.isFinite(v) && v > 0),
          `Invalid ${surface} time at ${phase} ${kind} #${index} on ${arm}`,
        );
        row[arm] = { ms, cpuMs };
      }
      if (
        JSON.stringify(batch.baseline.output) !==
        JSON.stringify(batch.candidate.output)
      ) {
        failures.push({
          surface,
          phase,
          kind,
          index,
          baseline: batch.baseline.output,
          candidate: batch.candidate.output,
        });
      }
      rows.push(row);
      samples.push(row);
    }
    const wall = summarize(rows, "ms", groupSize);
    const cpu = summarize(rows, "cpuMs", groupSize);
    const fail = wall.fail || cpu.fail;
    timing.push({
      surface,
      phase,
      kind,
      pairs: rows.length,
      groupSize,
      wall,
      cpu,
      fail,
    });
    const description = (value) => {
      const { pairedMedianPercent, ci95, baselineP95, candidateP95 } = value;
      return `${pairedMedianPercent.toFixed(2)}% [${ci95.map((n) => n.toFixed(2)).join(", ")}], p95 ${baselineP95.toFixed(2)} → ${candidateP95.toFixed(2)} ms`;
    };
    console.log(
      `${surface} ${phase} ${kind} (${rows.length} pairs) ${fail ? "FAIL" : "PASS"} | wall ${description(wall)} | CPU ${description(cpu)}`,
    );
  }

  console.log(gate);
  for (const kind of kinds) {
    await paired("native-svg", "cold", kind, (arm, i) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [__filename, "--native-cold", arm, kind, String(i)],
          { encoding: "utf8" },
        ),
      ),
    );
    let sessions = {};
    const closeSessions = () => {
      for (const session of Object.values(sessions)) session.close();
    };
    try {
      await paired(
        "native-svg",
        "warm",
        kind,
        (arm, i) => sessions[arm].render(i, kind),
        async (group) => {
          closeSessions();
          sessions = Object.fromEntries(
            order(group).map((arm) => [arm, nativeSession(arm)]),
          );
          const warmups = kind === "valid" ? 64 : 24;
          for (let i = 0; i < warmups; i++)
            for (const arm of order(i))
              await sessions[arm].render(-1 - group * 100 - i, kind);
        },
      );
    } finally {
      closeSessions();
    }
  }

  const { chromium } = require("playwright");
  const server = await serve();
  let browser;
  try {
    browser = await chromium.launch();
    for (const kind of kinds) {
      const code = (i) => diagram(i, kind === "recovered");
      await paired("browser-dom", "cold", kind, async (arm, i) => {
        const session = await open(browser, server.port, arm);
        try {
          return await dom(session, code(i));
        } finally {
          await session.page.close();
        }
      });
      const sessions = {};
      try {
        for (const arm of arms)
          sessions[arm] = await open(browser, server.port, arm);
        for (let i = 0; i < 24; i++)
          for (const arm of order(i)) await dom(sessions[arm], code(-1 - i));
        await paired("browser-dom", "warm", kind, (arm, i) =>
          dom(sessions[arm], code(i)),
        );
      } finally {
        for (const session of Object.values(sessions))
          await session.page.close();
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }

  save("render-speed", {
    gate,
    pairCounts,
    bootstrap: {
      nativeWarm: "independent 30-pair process cohorts",
      others: "two-pair ABBA blocks",
    },
    clocks: {
      native: {
        wall: "performance.now",
        cpu: "process.cpuUsage user + system",
      },
      browser: {
        wall: "performance.measure around render",
        cpu: "CDP TaskDuration (threadTicks)",
      },
    },
    logicalCores: availableParallelism(),
    loadBefore,
    loadAfter: loadavg(),
    validate,
    timing,
    failures,
    samples,
  });
  assert.equal(
    failures.length,
    0,
    "Published render results changed in timing workloads",
  );
  assert(
    timing.every((row) => !row.fail),
    "Render paired median exceeded the 10% gate",
  );
}

(async () => {
  const [, , mode, arm, kind, seed] = process.argv;
  if (mode === "--native-cold" || mode === "--native-warm") {
    const { renderToSvg } = await main(arm);
    const run = (seed, kind) =>
      native(renderToSvg, diagram(seed, kind === "recovered"));
    if (mode === "--native-cold") console.log(JSON.stringify(run(seed, kind)));
    else
      process.on("message", ({ seed, kind }) => process.send(run(seed, kind)));
  } else {
    await measure();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
