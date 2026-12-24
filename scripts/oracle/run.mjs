import { spawn, execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync,
  rmSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const baselineRef = "4cb158a6";
const node = process.execPath;
const sections = {
  parser: [["build:parser"], [[node, "parser-compare.mjs"]]],
  svg: [["build:lib"], [[node, "svg.cjs"]]],
  "svg-generated": [["build:lib"], [[node, "svg-generated.cjs"]]],
  cli: [["build:cli"], [["python3", "cli-package.py"], ["python3", "watch-package.py"]]],
  lsp: [["build:lsp"], [[node, "lsp.cjs"]]],
  "lsp-speed": [["build:lsp"], [[node, "lsp-speed.cjs"]]],
  browser: [["build:lib"], [[node, "editor-contract.cjs"], [node, "dom-serialization.cjs"], [node, "menu-package.cjs"], [node, "dsl-commands.cjs"], [node, "playwright-suite.mjs"]]],
  site: [["build:lib"], [[node, "site.cjs"]]],
  "render-speed": [["build:lib", "build:parser"], [[node, "render-speed.cjs"]]],
  size: [["build:lib", "build:parser", "build:lsp:worker"], [[node, "worker-bench.cjs"]]],
};

const selected = new Set();
let output;
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i];
  if (key === "--help") {
    console.log("bun run oracle [--only parser,svg,svg-generated,cli,lsp,lsp-speed,browser,site,size,render-speed] [--output /path/report.json]");
    process.exit(0);
  }
  const value = process.argv[++i];
  if (key === "--only" && value) value.split(",").forEach(s => selected.add(s));
  else if (key === "--output" && value) output = resolve(value);
  else throw new Error("Invalid argument: " + key + "; see --help");
}
if (!selected.size) Object.keys(sections).forEach(s => selected.add(s));
for (const s of selected) if (!Object.hasOwn(sections, s)) throw new Error("Unknown section: " + s);

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const baselineCommit = git("rev-parse", baselineRef);
const candidateCommit = git("rev-parse", "HEAD");
const dirty = Boolean(git("status", "--porcelain", "--untracked-files=normal"));
const bunVersion = execFileSync("bun", ["--version"], { encoding: "utf8" }).trim();
const cache = resolve(process.env.ORACLE_CACHE || join(homedir(), ".cache", "zenuml-oracle"));
const base = join(cache, [baselineCommit, process.platform, process.arch, "bun" + bunVersion, "v1"].join("-"));
mkdirSync(cache, { recursive: true });
const out = mkdtempSync(join(tmpdir(), "zenuml-oracle-"));
output ??= join(out, "report.json");
const env = { ...process.env, ORACLE_ROOT: root, ORACLE_BASE: base, ORACLE_OUT: out, RELEASE: "1" };
for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "DOCKER", "CI"]) delete env[k];

async function run(cmd, args, cwd, label, extraEnv = {}) {
  const log = join(out, label + ".log");
  const stream = createWriteStream(log);
  const child = spawn(cmd, args, { cwd, env: { ...env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pipe(stream, { end: false });
  child.stderr.pipe(stream, { end: false });
  try {
    await new Promise((done, reject) => {
      child.once("error", reject);
      child.once("close", (code, signal) =>
        code === 0 ? done() : reject(new Error(`${label}: ${signal || "exit " + code} (${log})`)));
    });
  } finally {
    await new Promise(done => stream.end(done));
  }
}

async function cacheBaseline() {
  const ready = join(base, ".oracle-ready");
  const lock = base + ".lock";
  const deadline = Date.now() + 300_000;
  while (!existsSync(ready)) {
    try { mkdirSync(lock); }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() > deadline) throw new Error("Baseline cache lock timed out: " + lock);
      await new Promise(r => setTimeout(r, 500));
      continue;
    }
    let staging;
    try {
      if (existsSync(ready)) return;
      staging = mkdtempSync(join(cache, ".baseline-"));
      await run("git", ["clone", "--shared", "--no-checkout", root, staging], root, "baseline-clone");
      await run("git", ["checkout", "--detach", baselineCommit], staging, "baseline-checkout");
      await run("bun", ["install", "--frozen-lockfile"], staging, "baseline-install");
      await run("bun", ["run", "build:release"], staging, "baseline-build");
      rmSync(join(staging, ".git"), { recursive: true, force: true });
      writeFileSync(join(staging, ".oracle-ready"), baselineCommit + "\n");
      renameSync(staging, base);
    } finally {
      if (staging) rmSync(staging, { recursive: true, force: true });
      rmSync(lock, { recursive: true, force: true });
    }
  }
}

const evidenceNames = {
  parser: ["parser"], svg: ["svg"], "svg-generated": ["svg-generated"], cli: ["cli", "watch"], lsp: ["lsp"], "lsp-speed": ["lsp-speed"],
  browser: ["editor", "dom-serialization", "menu", "dsl-commands", "playwright"], site: ["site"], size: ["size"], "render-speed": ["render-speed"],
};

function evidenceFor(section) {
  const data = {};
  for (const name of evidenceNames[section]) {
    const path = join(out, name + ".json");
    if (!existsSync(path)) continue;
    const json = JSON.parse(readFileSync(path, "utf8"));
    // Keep full captures and traces separate from the single report.
    if (name === "svg") delete json.output;
    if (name === "render-speed") delete json.samples;
    if (name === "lsp-speed") for (const item of json.result) delete item.samples;
    if (name === "editor") data[name] = { flows: json.baseline.length, images: json.images };
    else if (name === "menu" || name === "dsl-commands") data[name] = { actions: json.actions };
    else if (name === "playwright") data[name] = json.stats;
    else data[name] = json;
    data[name].file = path;
  }
  return data;
}

const report = { baselineCommit, candidateCommit, dirty, baselineCache: base, evidence: out, sections: {} };
try {
  await cacheBaseline();
  const builds = new Map();
  // The main build clears dist, and stdio clears dist/lsp. Preserve that order.
  const buildNames = new Set([...selected].flatMap(s => sections[s][0]));
  if (buildNames.has("build:lsp")) buildNames.delete("build:lsp:worker");
  for (const name of ["build:lib", "build:cli", "build:parser", "build:lsp", "build:lsp:worker"]) {
    if (!buildNames.has(name)) continue;
    try {
      await run("bun", ["run", name], root, "candidate-" + name.replaceAll(":", "-"));
      builds.set(name, null);
    } catch (e) { builds.set(name, e.message); }
  }
  for (const s of selected) {
    const errors = sections[s][0].map(name => builds.get(name) ?? null).filter(Boolean);
    if (s === "size" && builds.get("build:lsp")) errors.push(builds.get("build:lsp"));
    if (!errors.length) for (const [cmd, script] of sections[s][1]) {
      try { await run(cmd, [join(here, script)], root, basename(script)); }
      catch (e) { errors.push(e.message); }
    }
    report.sections[s] = { status: errors.length ? "FAIL" : "PASS", errors, evidence: evidenceFor(s) };
  }
} catch (e) {
  report.setupError = e.message;
  for (const s of selected) report.sections[s] = { status: "FAIL", errors: [e.message] };
}
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
console.log("| Section | Result | Details |\n| --- | --- | --- |");
const coverage = {
  parser: "372 inputs, ESM + CJS",
  svg: "159 cases × 3 themes, complete render result",
  "svg-generated": "seeded generated documents (ORACLE_SVG_GENERATED, default 1,000), SVG and serialized geometry",
  cli: "26 invocations + DSL/Markdown watch",
  lsp: "99 documents and incremental/navigation requests on both transports",
  browser: "6 editor flows, 4 menu actions, 16 DSL commands, serialized HTML + Playwright",
  site: "deployed page flows, exact CSS and declaration hashes",
  "lsp-speed": "stdio edit diagnostics and hover after an edit burst, paired bootstrap +10% gate",
  "render-speed": "paired wall and CPU median, grouped-bootstrap 95% interval above +10%, with p95 reported",
  size: "gzip-9 bytes + paired 400 kbps / 1.5 Mbps cold starts",
};
for (const [s, row] of Object.entries(report.sections)) {
  console.log(`| ${s} | ${row.status} | ${coverage[s]}${row.errors.length ? " — " + row.errors.join("; ") : ""} |`);
}
console.log("JSON: " + output);
if (Object.values(report.sections).some(row => row.status !== "PASS")) process.exitCode = 1;
